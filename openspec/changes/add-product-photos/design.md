# Design: Add product photos

## Context

- **Catalogs** enter `dev` with `import-catalog`, are reviewed and published through the admin routes, and reach `prod` with `promote-catalog`, which compares both environments by a content fingerprint. Publishing deletes the business's rows of `products` and inserts new ones with new ids, so nothing can hang from a product id.
- **The file check is strict.** `checkCatalogFile` refuses any field it does not know, and lists problems without values.
- **Hosting.** The site is on Cloudflare Pages by direct upload (`infra/deploy.sh`), with no custom domain and no code running there. Wrangler 4.151.1 runs through `pnpm dlx`, with dependency build scripts skipped.
- **R2 is not enabled** in the Cloudflare account (Wrangler answered code 10042 on 2026-12-16). `wrangler login` already works.
- **Reference design.** The owner tried the photos and the dialog in the playground: `playground/src/app/features/store/ProductItem.tsx`, `ProductDialog.tsx`, and `QuantityControl.tsx`. The classes and sizes there are the reference. The product code does not import from it.

## Goals / Non-Goals

**Goals:**

- A photo travels with its product through every step the catalog already has, with no new route and no new secret.
- The storage can change later without touching the data.
- No new npm package.

**Non-Goals:**

- Image processing of any kind.
- A general file storage. The buckets hold catalog photos only.

## Decisions

| # | Decision | Alternatives discarded, and why |
|---|---|---|
| D-1 | **One private R2 bucket per environment**, `alameda-dev-photos` and `alameda-prod-photos`, created once by hand with Wrangler, like the Pages projects. | (a) S3: no CDN, since AWS declined CloudFront for the account. (b) One bucket for both: breaks "Separate resources", and a mistake in `dev` could reach `prod`. (c) Files in the frontend build: each photo would need a deploy, and real photos would enter a public repository. |
| D-2 | **A photo is stored as `<sha256>.jpg` or `<sha256>.webp`.** The same image is stored once, a new image has a new address, and a cached copy is never wrong. Anyone can check a file against its name. | Names by business and product: renaming a product breaks them, and a changed photo would keep an old cached copy. |
| D-3 | **The file says `"photo": "photos/napoleon.jpg"`**, optional, relative to the JSON. `checkCatalogFile` stays pure: it checks that the value is a relative path and returns it by position. A second pure module, `backend/src/import/photoFiles.ts`, takes the bytes and checks size and format by their first bytes (JPEG `FF D8 FF`; WebP `RIFF….WEBP`). The script resolves the path with `realpath` and refuses one outside the folder before reading it. All problems of both checks are listed together. | (a) A separate file that maps products to photos: two files to keep in agreement. (b) Matching photos to products by file name: silent mistakes. (c) Trusting the extension: a renamed PNG or HEIC would be stored with a wrong type. |
| D-4 | **Photos are served by a Pages Function at `/photos/{name}` on the site's own address.** It works on `pages.dev`, where Cloudflare's Cache API works too, and "Fonts" of "Store page look" stays true: the page requests nothing outside the site and the API. | (a) A custom domain on the bucket: no function and no daily limit, but the owner set the domain aside. If one is bought, the bucket is connected to it, `photoUrl` (D-11) changes, and the function is deleted; no data moves. (b) The `r2.dev` address: rate limited, without cache, and not for production according to Cloudflare. (c) A separate Worker: another address, another deploy, and CORS to think about. (d) The Lambda: slow, and it would need a key of R2. |
| D-5 | **The function** is `frontend/functions/photos/[name].ts`, exporting `onRequestGet`. It answers `404` unless the name matches `^[0-9a-f]{64}\.(jpg\|webp)$`, looks in `caches.default`, then reads the bucket binding `PHOTOS`, and stores the answer in the cache with `waitUntil`. It sets its own headers, since `_headers` does not apply to functions. Its few Cloudflare types are declared in the file. | `@cloudflare/workers-types`: a package only for types, against hard boundary 5 of AGENTS.md. |
| D-6 | **Photos are cached for 7 days**, not for a year as `/assets/*`. A business can ask to withdraw its photo, and 7 days bounds how long a copy survives after it is deleted. | One year: saves some requests, but a withdrawn photo could be served for a year. |
| D-7 | **The deploy runs Wrangler from `frontend/`** (`pages deploy dist`), since Wrangler looks for `functions/` in the folder it runs from. The binding `PHOTOS` is set once per project in the Cloudflare dashboard, and documented. | A Wrangler configuration file: it holds one project name and knows only `production` and `preview`, while this project uses two Pages projects. It would also become the only source of the project's settings. |
| D-8 | **The commands upload with Wrangler**, as a child process (`execFile`, no shell): `r2 object put <bucket>/<name> --file … --content-type … --remote`. It uses the login the deploy already needs. A small module, `backend/scripts/photoStorage.ts`, holds `uploadPhoto` and `downloadPhoto`, injected in both scripts so tests never call it. Uploads run one after another, and each prints only its count ("Photo 3 of 84"). | (a) `@aws-sdk/client-s3` with R2 keys: faster, but a new package and a key to keep. (b) Cloudflare's REST API: a token to keep. |
| D-9 | **Uploads come first, then the transaction.** A failure in between leaves a stored photo nobody uses, never a product with a missing photo. It also means that a name found in `catalog_import_items` or `products` was uploaded before, so the script asks the database which names it knows and uploads only the others. Nothing deletes photos automatically. | Asking R2 for each photo: one slow call per photo. Uploading all every time: minutes for each corrected price. |
| D-10 | **Two nullable columns**, `catalog_import_items.photo` (migration `015`) and `products.photo` (`016`), holding the stored name, with a `CHECK` of its form. One statement per file, as the runner requires. Publishing copies the column with the others. `PUT …/items/{position}` does not name it in its `UPDATE`, so it is kept, like `price_text`. | A `photos` table: a join and a lifecycle for a value that belongs to one product. |
| D-11 | **The API returns the name, not an address**: `"photo": "<name>"` or `null`. `photoUrl(name)` in the frontend gives `/photos/<name>`. It is the only place that knows where photos live. | Full addresses in the API or the database: changing the storage would mean rewriting data. |
| D-12 | **The fingerprint adds the photo at the end of a product's list, only when it has one.** Without it, changing only a photo would look "up to date" and never reach `prod`. Catalogs without photos keep the fingerprint they were published with; otherwise `promote-catalog`, which recomputes it, would roll back every catalog published before this change. | Always adding the field, with `null`: changes every stored fingerprint. |
| D-13 | **Promotion copies the photo files before the transaction**: for each name `prod` does not use, it downloads from the `dev` bucket to a temporary folder, checks the SHA-256 against the name, and uploads to the `prod` bucket. The folder is always deleted. | Uploading again from the original folder: `prod` could get something other than what was reviewed. |
| D-14 | **One file of at most 150 KB per photo**, used at 80 to 112 px in the list and up to about 390 px on phones and 384 px in the centered dialog. The documentation recommends 800 × 800 px, with the macOS `sips` command that produces it. The list uses `loading="lazy"`. | Two versions: needs `sharp` (proposal, Owner decision C). Cloudflare's image transformations: to be studied with a domain. |
| D-15 | **`buildCatalogView` gives each item its `photo`**, the first one among its rows, and `StorePage` computes once whether the catalog has any. `ProductItem` has the square and the layout of the playground only in that case, so a catalog without photos renders the markup it has today. | Squares in every catalog: a page of initials for businesses without photos. |
| D-16 | **`ProductDialog` is a native `<dialog>`, rendered only while open**, by the photo button that opened it, which also takes the focus back. Like the other dialogs: `showModal()`, `overflow-hidden` on `html`, and closing from the backdrop. `Price` and the row's control move to their own file, so the row and the dialog share them without importing each other. | One dialog per product, always in the page: more than 100 in a real catalog. One dialog held by `StorePage`: more props through three components, with no gain. |
| D-17 | **The dialog repeats the status message of the order** in its own `role="status"`, since a modal dialog makes the rest of the page inert and the one in `StorePage` is not read. `Ordering` carries the text. | Announcing from each quantity control: two voices (add-store-page design D-22). |
| D-18 | **`QuantityControl` gets `showsAddText`**: while the product is not in the order, its "+" is a button that reads "Agregar". It is the same element in both states, so the focus stays, as today. | A new button component: would repeat the closed state and the focus rules. |
| D-19 | **A photo that fails to load becomes the square with the initial** (`onError`, kept in the component). The row loses nothing, since it already shows every text and control. | The browser's broken image icon. |
| D-20 | **Local development** reads `DEV_PHOTOS_URL` from `.env.development.local`, as the other proxies, and sends `/photos` to the `dev` site. | Photos missing while developing. |

### Differences from the playground

- The playground picks stock photos by product name, has a "Fotos" switch, and always shows squares. Here photos come from the API, there is no switch, and D-15 applies.
- The playground does not announce the order inside the dialog (D-17), and does not handle a failed photo (D-19).

## Documentation checked on 2026-12-16

| Subject | What it says |
|---|---|
| [R2 pricing](https://developers.cloudflare.com/r2/pricing/) | Free each month: 10 GB, 1 million writes, 10 million reads. Downloads are free. |
| [R2 public buckets](https://developers.cloudflare.com/r2/buckets/public-buckets/) | `r2.dev` is rate limited and for development only. Caching on the bucket needs a custom domain in the same account. |
| [R2 create buckets](https://developers.cloudflare.com/r2/buckets/create-buckets/) | `wrangler r2 bucket create <name>`. Buckets are not public by default. |
| [R2 Workers API](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/) | `get(key)` gives the object with `body`, or `null`. |
| [Functions routing](https://developers.cloudflare.com/pages/functions/routing/) | `[name].ts` matches one segment. Wrangler generates `_routes.json` when there is a `functions` folder. With the free limit used up, "fail open" serves static files instead. |
| [Functions API](https://developers.cloudflare.com/pages/functions/api-reference/) | `onRequestGet(context)` with `request`, `env`, `params`, and `waitUntil`. |
| [Functions bindings](https://developers.cloudflare.com/pages/functions/bindings/) | Settings → Bindings → Add → R2 bucket, then deploy again. |
| [Functions configuration](https://developers.cloudflare.com/pages/functions/wrangler-configuration/) | The dashboard or a file. With a file, the dashboard can no longer edit those settings. |
| [Functions pricing](https://developers.cloudflare.com/pages/functions/pricing/) | 100,000 requests a day, shared with Workers. Static files are free and unlimited. |
| [Cache API](https://developers.cloudflare.com/workers/runtime-apis/cache/) | Works in Pages Functions on `pages.dev`. Each data center has its own copy. |
| [Pages headers](https://developers.cloudflare.com/pages/configuration/headers/) | `_headers` does not apply to functions. |
| [Wrangler R2 commands](https://developers.cloudflare.com/workers/wrangler/commands/r2/) | `r2 object put` takes `--file`, `--content-type`, and `--remote`. The page documents no bulk upload. |

## Risks / Trade-offs

- **[Wrangler may not bundle the function through `pnpm dlx`]** → `deploy.sh` skips dependency build scripts, which was safe for static files only, and bundling needs esbuild. Task 1.2 deploys the function to `dev` before anything else is built on it.
- **[The daily limit of 100,000 requests]** → About 1,200 visits a day that load 84 photos each, and it is not confirmed whether a cached answer counts, so assume it does. Browsers keep photos for 7 days. Past the limit, photos become initials (D-19) and the site, the catalog, and the orders keep working. The way out is a custom domain (D-4).
- **[Mobile data]** → One file per photo costs up to 150 KB for a small square. Lazy loading limits it to what the visitor scrolls past (proposal, Owner decision C).
- **[Catalog routes between the stack update and the migrations]** → `deploy.sh` updates the backend first, so for some seconds it would read a column that does not exist, and the catalog would fail. The new columns are safe with the previous backend, so the migration plan applies them first.
- **[Photos of discarded drafts stay stored]** → They are reachable only by someone who knows their 64-character name. The space is negligible. A photo that must go is deleted by hand ("Withdrawing a photo").
- **[Permission of the business]** → Code cannot check it. The documentation asks for it before importing.
- **[The first real import is slow]** → One Wrangler process per photo. Task 3.2 measures it with the real number of photos. Later imports upload only new ones (D-9).

## Migration Plan

1. The owner enables R2, creates `alameda-dev-photos`, and connects it to `alameda-dev` as `PHOTOS` (task 1.1).
2. Apply the migrations before the new backend: `node backend/scripts/migrate.ts dev`, then `infra/deploy.sh dev`. The files add nullable columns, so the previous backend is not affected.
3. Catalogs already published have no photos and look the same. A catalog gets photos when its file is imported again with them and published.
4. `prod`: when `finish-mvp-rollout` creates it, its bucket and binding are created the same way before the first promotion of a catalog with photos.
5. **Rollback:** deploy the previous commit. The columns and the buckets stay, unused. The previous `promote-catalog` would roll back a catalog published with photos, since it computes another fingerprint; import it again without them if it must be promoted then.
