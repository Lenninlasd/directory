# Design: Add product photos

## Context

- **Catalogs** enter `dev` with `import-catalog`, are reviewed and published through the admin routes, and reach `prod` with `promote-catalog`, which compares both environments by a content fingerprint. Publishing deletes the business's rows of `products` and inserts new ones with new ids, so nothing can hang from a product id.
- **The file check is strict.** `checkCatalogFile` refuses any field it does not know, and lists problems without values.
- **Hosting.** The site is on Cloudflare Pages by direct upload (`infra/deploy.sh`), with no custom domain and no code running there. Wrangler 4.151.1 runs through `pnpm dlx`, with dependency build scripts skipped.
- **Admin mode** exists for opening hours: `?admin`, one key per environment in SSM, checked by Express on each route, and kept by the browser for the tab. No screen edits catalogs, and corrections made to a draft live only in the database, so importing a file again loses them.
- **R2 is not enabled** in the Cloudflare account (Wrangler answered code 10042 on 2026-12-16). `wrangler login` already works.
- **Reference design.** The owner tried the photos, the dialog, and the photo picker in the playground: `playground/src/app/features/store/ProductItem.tsx`, `ProductDialog.tsx`, `QuantityControl.tsx`, `PhotoPicker.tsx`, and `preparePhoto.ts`, with the camera icon in `features/businesses/icons.tsx` and the texts in `strings.ts`. What is seen there is the reference: classes, sizes, hover, and press effects. Where it differs from the specs, the specs win. The product code does not import from it.

## Goals / Non-Goals

**Goals:**

- A photo travels with its product through every step the catalog already has: the draft, publishing, a new import, and promotion.
- Adding a photo to a published product takes one choice of a file, with nothing to import, publish, or prepare.
- The storage can change later without touching the data.
- No new npm package.

**Non-Goals:**

- Image processing on a server or in the commands. Only the browser of the admin reduces photos.
- A general file storage. The buckets hold catalog photos only.

## Decisions

| # | Decision | Alternatives discarded, and why |
|---|---|---|
| D-1 | **One private R2 bucket per environment**, `alameda-dev-photos` and `alameda-prod-photos`, created once by hand with Wrangler, like the Pages projects. | (a) S3: no CDN, since AWS declined CloudFront for the account. (b) One bucket for both: breaks "Separate resources", and a mistake in `dev` could reach `prod`. (c) Files in the frontend build: each photo would need a deploy, and real photos would enter a public repository. |
| D-2 | **A photo is stored as `<sha256>.jpg` or `<sha256>.webp`.** The same image is stored once, a new image has a new address, and a cached copy is never wrong. Anyone can check a file against its name. | Names by business and product: renaming a product breaks them, and a changed photo would keep an old cached copy. |
| D-3 | **Removed on 2026-12-17.** Photos no longer come in the catalog file, so the file keeps its fields and no command reads photo files (proposal, Owner decision B). | — |
| D-4 | **Photos are served by a Pages Function at `/photos/{name}` on the site's own address.** It works on `pages.dev`, where Cloudflare's Cache API works too, and "Fonts" of "Store page look" stays true: the page requests nothing outside the site and the API. | (a) A custom domain on the bucket: no function and no daily limit, but the owner set the domain aside. If one is bought, the bucket is connected to it, `photoUrl` (D-11) changes, and the function is deleted; no data moves. (b) The `r2.dev` address: rate limited, without cache, and not for production according to Cloudflare. (c) A separate Worker: another address, another deploy, and CORS to think about. (d) The Lambda: slow, and it would need a key of R2. |
| D-5 | **The function** is `frontend/functions/photos/[[path]].ts`, exporting `onRequestGet`. The catch-all also receives `/photos`, `/photos/`, and paths of several segments, as a list, so none of them gets the app's page. It answers `404` unless the list has exactly one segment that matches `^[0-9a-f]{64}\.(jpg\|webp)$`, looks in `caches.default`, then reads the bucket binding `PHOTOS`, and stores the answer in the cache with `waitUntil`. It sets its own headers, since `_headers` does not apply to functions. Its few Cloudflare types are declared in the file. | (a) `@cloudflare/workers-types`: a package only for types, against hard boundary 5 of AGENTS.md. (b) `[name].ts`, matching one segment: `/photos`, `/photos/`, and `/photos/a/b` reached no function and got the app's page with `200`, against "No such photo" and "Frontend hosting" (checked with `wrangler pages dev` on 2026-12-17). |
| D-6 | **Photos are cached for 7 days**, not for a year as `/assets/*`. A business can ask to withdraw its photo, and 7 days bounds how long a copy survives after it is deleted. | One year: saves some requests, but a withdrawn photo could be served for a year. |
| D-7 | **The deploy runs Wrangler from `frontend/`** (`pages deploy dist`), since Wrangler looks for `functions/` in the folder it runs from. The binding `PHOTOS` is set once per project in the Cloudflare dashboard, and documented. | A Wrangler configuration file: it holds one project name and knows only `production` and `preview`, while this project uses two Pages projects. It would also become the only source of the project's settings. |
| D-8 | **`promote-catalog` copies photos with Wrangler**, as a child process (`execFile`, no shell): `r2 object get` and `r2 object put <bucket>/<name> --file … --content-type … --remote`. It uses the login the deploy already needs. A small module, `backend/scripts/photoStorage.ts`, holds `downloadPhoto` and `uploadPhoto`, injected in the script so tests never call it. Copies run one after another, and each prints only its count ("Photo 3 of 84"). | (a) `@aws-sdk/client-s3` with R2 keys: faster, but a new package and a key to keep. (b) Cloudflare's REST API: a token to keep. |
| D-9 | **A photo is stored before any product names it.** The page stores it with `POST /photos` before the `PUT` that gives it to the products (D-21), and promotion copies it before its transaction (D-13). A failure in between leaves a stored photo nobody uses, never a product with a missing photo. Nothing deletes photos automatically. | Storing the photo and the product in one step: the storage is reached only from Cloudflare and the database only from AWS, so no transaction covers both. |
| D-10 | **Two nullable columns**, `catalog_import_items.photo` (migration `015`) and `products.photo` (`016`), holding the stored name, with a `CHECK` of its form. One statement per file, as the runner requires. Publishing copies the column with the others. `PUT …/items/{position}` does not name it in its `UPDATE`, so it is kept, like `price_text`. | A `photos` table: a join and a lifecycle for a value that belongs to one product. |
| D-11 | **The API returns the name, not an address**: `"photo": "<name>"` or `null`. `photoUrl(name)` in the frontend gives `/photos/<name>`. It is the only place that knows where photos live. | Full addresses in the API or the database: changing the storage would mean rewriting data. |
| D-12 | **The fingerprint adds the photo at the end of a product's list, only when it has one.** Without it, changing only a photo would look "up to date" and never reach `prod`. Catalogs without photos keep the fingerprint they were published with; otherwise `promote-catalog`, which recomputes it, would roll back every catalog published before this change. | Always adding the field, with `null`: changes every stored fingerprint. |
| D-13 | **Promotion copies the photo files before the transaction**: for each name `prod` does not use, it downloads from the `dev` bucket to a temporary folder, checks the SHA-256 against the name, and uploads to the `prod` bucket. The folder is always deleted. | Uploading again from the original folder: `prod` could get something other than what was reviewed. |
| D-14 | **One file of at most 150 KB per photo**, used at 80 to 112 px in the list and up to about 390 px on phones and 384 px in the centered dialog. The browser prepares it at 800 × 800 px (D-26), so nothing is prepared by hand. The list uses `loading="lazy"`. | Two versions: two names, two columns, and two uploads per product (proposal, Owner decision C). Cloudflare's image transformations: to be studied with a domain. |
| D-15 | **`buildCatalogView` gives each item its `photo`**, the first one among its rows, and `StorePage` computes once whether the catalog has any. `ProductItem` has the square and the layout of the playground only in that case, or in admin mode where photos can be added (D-24, D-27), so for visitors a catalog without photos renders the markup it has today. | Squares in every catalog: a page of initials for businesses without photos. |
| D-16 | **`ProductDialog` is a native `<dialog>`, rendered only while open**, by the photo button that opened it, which also takes the focus back. Like the other dialogs: `showModal()`, `overflow-hidden` on `html`, and closing from the backdrop. `Price` and the row's control move to their own file, so the row and the dialog share them without importing each other. | One dialog per product, always in the page: more than 100 in a real catalog. One dialog held by `StorePage`: more props through three components, with no gain. |
| D-17 | **The dialog repeats the status message of the order** in its own `role="status"`, since a modal dialog makes the rest of the page inert and the one in `StorePage` is not read. `Ordering` carries the text. | Announcing from each quantity control: two voices (add-store-page design D-22). |
| D-18 | **`QuantityControl` gets `showsAddText`**: while the product is not in the order, its "+" is a button that reads "Agregar". It is the same element in both states, so the focus stays, as today. | A new button component: would repeat the closed state and the focus rules. |
| D-19 | **A photo that fails to load becomes the square with the initial** (`onError`, kept in the component). The row loses nothing, since it already shows every text and control. | The browser's broken image icon. |
| D-20 | **Local development** reads `DEV_PHOTOS_URL` from `.env.development.local`, as the other proxies, and sends `/photos` to the `dev` site. | Photos missing while developing. |
| D-21 | **The picker sends the photo in two steps**, as Shopify does: `POST /photos` to the site, which stores the bytes and returns the name, and then `PUT /businesses/{id}/catalog/photo` to the API, which gives that name to the products. The storage is reached only from Cloudflare and the database only from AWS. A failure between the two leaves an unused photo, as in D-9. | (a) Sending the bytes to the Lambda: it would need a key of R2 and more memory. (b) A temporary upload address signed by the Lambda: also a key of R2, a signing library, and CORS on the bucket. (c) The function calling the API: the browser already can, with the same key. |
| D-22 | **`frontend/functions/photos/index.ts`** exports `onRequestPost`. It compares the key with the secret `ADMIN_KEY` of the Pages project in constant time, refuses by `Content-Length` and again by the bytes read, checks the first bytes, and stores with the content type. Without the secret it answers `404`: that is how `prod` refuses. It is the only check of the bytes, since photos come in only through it. | (a) Asking the API whether the key is valid: one more route only for that. (b) A separate key for photos: the admin would type two. |
| D-23 | **`PUT /businesses/{id}/catalog/photo`** takes the ids of the rows shown as one product. The service reads the published products and their import, computes the new fingerprint, and writes `products`, `catalog_imports.content_sha256`, and the open draft's items of the same category and name in one statement. It writes only if the stored fingerprint is still the one it read and the products still belong to that import. Otherwise it reads again, up to three times. | (a) Changing only the draft: there is none for a published catalog, and opening one to change a photo would need a review. (b) Leaving the fingerprint: `promote-catalog` compares it with the products it copies and would roll back. (c) Matching by name in the request: the page already has the ids. |
| D-24 | **A promoted catalog refuses the route** (`promoted_from` is not null), so `prod` stays equal to what was reviewed. The frontend hides the control there: `deploy.sh` sets `VITE_PHOTO_UPLOADS=on` only for `dev`. | Reading the environment's name in the Lambda: one more variable for a rule the data already holds. |
| D-25 | **An import keeps photos by exact category and name.** The command reads the published photos before it opens the draft, and gives each product of the file the photo of the published product with the same category and name, the first by position that has one. The file has no say: a photo changes or is removed only with `PUT …/catalog/photo`. | (a) Losing them: every new menu would mean uploading them again. (b) Matching similar names: a wrong photo on a product is worse than none. (c) A `photo` field in the file that decides: a second way in (proposal, Owner decision B). |
| D-26 | **The browser prepares the photo** in `frontend/src/features/store/preparePhoto.ts`: `createImageBitmap`, which applies the rotation of the phone, a centered square, a canvas of at most 800 px, and JPEG at lower qualities until it fits in 150 KB. Drawing it again drops the location and the other data a phone writes in the file. JPEG, since a browser that cannot write WebP returns a PNG. | A cropping screen: more work per photo, and the center is right for most food photos. `sharp` on a server: a package for what the browser does. |
| D-27 | **In admin mode the photo still opens the dialog, and a camera button over it changes the photo**, in the square and in the dialog. They are sibling buttons in a `relative` box, since a button cannot hold another. With no photo, the same button fills the square, so it stays one element and keeps the focus when the first photo arrives. One hook per product holds the progress and the error of the upload, shared by the row and the dialog. The camera is drawn at 32 px inside a 44 px button. The catalog returned by the `PUT` goes straight to the query cache, so ids do not change and the order is kept. The key dialog is the one of the opening hours, held by `StorePage`. | (a) Dark hover effects on the square and the camera: tried in the playground and discarded by the owner, who wants them soft. (b) The whole square picks a photo: the admin loses the dialog; tried in the playground and discarded by the owner. (c) The button only in the dialog: a product without a photo has no dialog. |
| D-28 | **Effects of the photo buttons**, as in the playground. Press: the button shrinks to 92% at once and comes back in 300 ms, for visitors and in admin mode, since phones have no hover and the window to choose a file takes a moment to open. Hover: an empty square gets a slightly darker background and border, the camera grows a little and stays light, and the photo zooms slightly. Sizes change only with `motion-safe`. | A transition also on the way in: a quick tap ends before it is seen. |

### Differences from the playground

- The playground picks stock photos by product name, has a "Fotos" switch, and always shows squares. Here photos come from the API, there is no switch, and D-15 applies.
- The playground does not announce the order inside the dialog (D-17), and does not handle a failed photo (D-19).
- In the playground a picked photo stays in the browser tab, no key is asked for, and nothing is announced when it is saved.

## Documentation checked on 2026-12-16

| Subject | What it says |
|---|---|
| [R2 pricing](https://developers.cloudflare.com/r2/pricing/) | Free each month: 10 GB, 1 million writes, 10 million reads. Downloads are free. |
| [R2 public buckets](https://developers.cloudflare.com/r2/buckets/public-buckets/) | `r2.dev` is rate limited and for development only. Caching on the bucket needs a custom domain in the same account. |
| [R2 create buckets](https://developers.cloudflare.com/r2/buckets/create-buckets/) | `wrangler r2 bucket create <name>`. Buckets are not public by default. |
| [R2 Workers API](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/) | `get(key)` gives the object with `body`, or `null`. |
| [Functions routing](https://developers.cloudflare.com/pages/functions/routing/) | `[name].ts` matches one segment; `[[path]].ts` matches any number, also none, and gives them as a list (checked with `wrangler pages dev` 4.151.1 on 2026-12-17). Wrangler generates `_routes.json` when there is a `functions` folder. With the free limit used up, "fail open" serves static files instead. |
| [Functions API](https://developers.cloudflare.com/pages/functions/api-reference/) | `onRequestGet(context)` with `request`, `env`, `params`, and `waitUntil`. |
| [Functions bindings](https://developers.cloudflare.com/pages/functions/bindings/) | Settings → Bindings → Add → R2 bucket, then deploy again. |
| [Functions secrets](https://developers.cloudflare.com/pages/functions/bindings/) | Settings → Variables and Secrets → Add → Encrypt, before the deployment that uses them. A function reads them on `context.env`. |
| [R2 `put`](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/) | `put(key, value, options)` takes an `ArrayBuffer`, with the content type in `options.httpMetadata`. |
| [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) | Free plan: 10 ms of CPU per request, and bodies up to 100 MB. |
| [createImageBitmap](https://developer.mozilla.org/en-US/docs/Web/API/Window/createImageBitmap) | Applies the EXIF orientation by default. |
| [canvas.toBlob](https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/toBlob) | Gives a PNG when the browser does not support the type asked for. |
| [Functions configuration](https://developers.cloudflare.com/pages/functions/wrangler-configuration/) | The dashboard or a file. With a file, the dashboard can no longer edit those settings. |
| [Functions pricing](https://developers.cloudflare.com/pages/functions/pricing/) | 100,000 requests a day, shared with Workers. Static files are free and unlimited. |
| [Cache API](https://developers.cloudflare.com/workers/runtime-apis/cache/) | Works in Pages Functions on `pages.dev`. Each data center has its own copy. |
| [Pages headers](https://developers.cloudflare.com/pages/configuration/headers/) | `_headers` does not apply to functions. |
| [Wrangler R2 commands](https://developers.cloudflare.com/workers/wrangler/commands/r2/) | `r2 object put` takes `--file`, `--content-type`, and `--remote`. The page documents no bulk upload. |

## Risks / Trade-offs

- **[Wrangler may not bundle the function through `pnpm dlx`]** → `deploy.sh` skips dependency build scripts, which was safe for static files only, and bundling needs esbuild. Task 1.2 deploys the function to `dev` before anything else is built on it.
- **[The daily limit of 100,000 requests]** → About 1,200 visits a day that load 84 photos each, and an answer from Cloudflare's cache counts too ("Check in dev"). Browsers keep photos for 7 days. Past the limit, photos become initials (D-19) and the site, the catalog, and the orders keep working. The way out is a custom domain (D-4).
- **[Mobile data]** → One file per photo costs up to 150 KB for a small square. Lazy loading limits it to what the visitor scrolls past (proposal, Owner decision C).
- **[Catalog routes between the stack update and the migrations]** → `deploy.sh` updates the backend first, so for some seconds it would read a column that does not exist, and the catalog would fail. The new columns are safe with the previous backend, so the migration plan applies them first.
- **[Photos of discarded drafts stay stored]** → They are reachable only by someone who knows their 64-character name. The space is negligible. A photo that must go is deleted by hand ("Withdrawing a photo").
- **[The admin key of `dev` is in two places]** → Rotating it means replacing both, and until then one of the two steps answers `401`. The rotation steps say so. `prod` has no copy.
- **[HEIC photos of iPhones]** → Not every browser can read them, and the documentation does not say which. The page then shows "No pudimos leer esta imagen." and nothing is stored. Task 5.1 tries it on a real iPhone and on a computer.
- **[One by one]** → A catalog like the one in `dev` has about 110 products, so adding every photo takes a while. Choosing several files at once can be added later.
- **[Permission of the business]** → Code cannot check it. The documentation asks for it before uploading.
- **[The first real promotion is slow]** → Two Wrangler processes per photo, one to download and one to upload. Its first real run in `prod` measures it. Later promotions copy only the photos `prod` does not use yet (D-13).

## Migration Plan

1. The owner enables R2, creates `alameda-dev-photos`, connects it to `alameda-dev` as `PHOTOS`, and stores the admin key of `dev` there as the secret `ADMIN_KEY` (task 1.1).
2. Apply the migrations before the new backend: `node backend/scripts/migrate.ts dev`, then `infra/deploy.sh dev`. The files add nullable columns, so the previous backend is not affected.
3. Catalogs already published have no photos and look the same. A catalog gets photos only from its store page in admin mode, and a new import keeps them (D-25).
4. `prod`: when `finish-mvp-rollout` creates it, its bucket and binding are created the same way, without the secret, before the first promotion of a catalog with photos.
5. **Rollback:** deploy the previous commit. The columns and the buckets stay, unused. The previous `promote-catalog` would roll back a catalog published with photos, since it computes another fingerprint; import it again without them if it must be promoted then.

## Check in dev

Task 5.1. Counts only: no product, price, or photo name.

**Checked by the agent on 2026-12-18**, in `dev` after the deployment of section 4, with headless Chrome on a computer. The store page used is an invented catalog of three products, two of them sizes of one product, with two stored photos added by the owner from the store page.

| Check | Result |
|---|---|
| A catalog without photos, as a visitor | No image, no initial, and no photo button: the markup of a catalog without photos |
| The same file imported and published again | The 3 products keep their photo, under new ids |
| Embeddings recomputed after publishing | 61 businesses and 433 products |
| First visit, mobile profile (150 ms latency, 1.6 Mbps, CPU 4 times slower) | First paint at about 1.1 s, catalog shown at about 1.7 s |
| Data downloaded by a full scroll, first visit | 484 KB in 10 requests, of which 196 KB are the 2 photos (about 98 KB each) |
| Second visit | 2 KB downloaded: both photos come from the browser's cache (`public, max-age=604800, immutable`), and the catalog is shown at about 0.9 s |
| Cloudflare's cache for the photos | `HIT` on every photo request |
| Product dialog on a short screen (390 × 560 and 1280 × 500 px) | It fits the screen and "Cerrar" stays in view; at 390 × 560 its text scrolls inside it |
| Escape in the product dialog | Closes it, gives the focus back to the photo, and the page scrolls again |
| A HEIC file in Chrome on a computer | "No pudimos leer esta imagen. Prueba con otra." and no request sent |

**Checked by the owner on 2026-12-18**, on the devices named:

| Check | Result |
|---|---|
| Photos, initials, and the dialog on an iPhone with Safari and on Android with Chrome, closing with the back gesture where it exists | Passed |
| Adding and replacing photos from each device: one taken at that moment, one of the gallery, an upright one, and a HEIC file | Passed |
| The whole order sent through WhatsApp to a test number | Passed |
| Requests counted by Cloudflare (Workers & Pages → `alameda-dev` → Functions Metrics) | 50 requests for one photo, all answered `HIT`, were counted as 50: a cached answer counts. A full scroll on a first visit asks for each photo once, so it counts 2 for this catalog, and a second visit within 7 days counts none |
