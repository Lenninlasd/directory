# Proposal: Add product photos

## Why

The store page sells food with text only, and a photo is what makes a person choose a dessert. Photos of products are excluded today because there is nowhere to store the files ("Deliberate exclusions" of the business-catalog spec). This change adds that storage, brings photos in with the catalog file or from the store page in admin mode, and shows them on the store page, following the design the owner tried in the playground.

## What Changes

- **Photos can come with the catalog file.** Each product of the JSON can have a `photo`: the path of an image, relative to the JSON. The folder with the JSON and its photos is loaded with the same command as today, `import-catalog`. `photo` is optional, so files without photos stay valid.
- **The command checks and uploads the photos.** It accepts JPEG and WebP up to 150 KB, and refuses the whole file if one photo is missing or breaks a rule. With `--apply` it uploads the photos first and opens the draft after, so no product ever points to a photo that is not there.
- **Photos can be added or replaced from the store page.** In admin mode (`?admin`), in `dev`, the square of a product without a photo picks an image from the computer or the phone, and a camera button over a photo, in the list and in the dialog, replaces it. The browser cuts it to a square and reduces it to 800 × 800 px, so nothing has to be prepared. The photo is live in `dev` at once: nothing is imported or published again, and the corrections made to the catalog stay.
- **A new menu keeps the photos.** When a file without photos is imported, each product keeps the photo that the published product with the same category and name has.
- **Photos are stored in Cloudflare R2**, in one private bucket per environment, named by the SHA-256 of their content. The database keeps only that name.
- **The site serves them at `/photos/{name}`**, on its own address, with a small Cloudflare Pages Function that reads the bucket and uses Cloudflare's cache. A second function, `POST /photos`, stores the photos sent in admin mode. No custom domain is needed.
- **The catalog carries the photo all the way to `prod`.** The draft, the published products, the public catalog, the content fingerprint, and the promotion include it. `promote-catalog` copies the photo files to the `prod` bucket.
- **The store page shows the photo at the left of each product**, 80 px on phones and 112 px on wider screens. The sizes of a product share one photo. In a catalog with photos, a product without one shows a square with its initial, so names stay aligned. A catalog with no photos looks exactly as it does today.
- **A click on a photo opens a dialog** with the photo in large, the product's name, its whole description, and each size with its price and a button to add it to the order: "Agregar", which becomes "−", the units, and "+". It is a sheet on phones and centered, with the photo at the left, on wider screens.

This change removes "Photos of products" from the "Deliberate exclusions" of the business-catalog spec.

## Out of scope

- **A custom domain.** Set aside by the owner on 2026-12-16. Design D-4 says what would change with one.
- Uploading photos by the owners of the businesses, and in `prod`: photos are added in `dev` and promoted.
- Choosing several photos at once, choosing how a photo is cropped, and a button to remove one. The API can remove it, for a business that asks for it.
- Resizing, converting, or cropping photos in the command, and a separate small version for the list (Owner decision C).
- Several photos per product, zooming inside the dialog, and moving from one product to the next inside it.
- A web address for a product or its dialog.
- Photos in the order panel, the WhatsApp message, the directory's tiles, and the assistant's answers. Logos and cover photos of businesses.
- Finding or taking the photos, and changing `catalog-lab` to export the field.

## Owner decisions

| # | Question | Decision |
|---|---|---|
| A | Where are the photos stored? | Cloudflare R2, to use Cloudflare's network (2026-12-16). Discarded: Amazon S3, which works in the account but has no CDN there, since AWS declined CloudFront for it. |
| B | How do photos get in? | Two ways (2026-12-16): a JSON with the catalog and the relative path of each image, loaded together with the images, or one by one from the store page in admin mode. The second one was added after the first version of this proposal, for catalogs that already exist. Discarded for those: a command that exports the catalog to a file. |
| C | One file per photo, or a small and a large one? | One file, used in the list and in the dialog (2026-12-16). It needs no image library, and photos load only as the visitor scrolls. The accepted cost is mobile data: a visitor who scrolls through 84 products with photos of 100 KB downloads about 8 MB. Discarded: two versions, which would cut that to about 2 MB but need a new package (`sharp`) in the import command. |
| D | Which photos are allowed? | Only the business's own, used with its permission, as the spec already said. The stock photos of the playground never reach the site. |

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `business-catalog`: new requirements "Product photo files", "Photo upload", "Photos kept by an import", and "Product photo update"; changes in "Catalog file", "Catalog import command", "Reading the draft", "Saving a draft product", "Content fingerprint", "Catalog promotion", "Public catalog", and "Deliberate exclusions".
- `business-editing`: new requirement "Product photo control"; changes in "Admin mode" and "Editing interface text".
- `directory`: new requirements "Store page product photos" and "Store page product dialog"; changes in "Store page text" and "Deliberate exclusions".
- `infrastructure`: new requirements "Photo storage" and "Photo upload route"; changes in "Frontend hosting" (the `/photos` paths), "Catalog storage" (the photo column), "Backend deployment" (one route), and "Least privilege and secrets" (the copy of the admin key).

## Dependencies

- **R2 is not enabled in the Cloudflare account yet.** On 2026-12-16 Wrangler answered "Please enable R2 through the Cloudflare Dashboard" (code 10042). Only the owner can do it, and Cloudflare may ask for a payment method even for free use. Task 1.1 starts there.
- **Promotion needs `prod`.** As with the catalog itself, the first real copy of photos to `prod` comes after `finish-mvp-rollout` creates that environment. Until then, tests cover it.
- **Photos of a real business need its permission.** The check in `dev` can use an invented catalog and photos of the team's own.

## Impact

- **Backend:** migrations `015` and `016`, the catalog file check, a new check for photo files, the fingerprint, the catalog and promotion repositories, the catalog service, and both catalog scripts. One new route, `PUT /businesses/{id}/catalog/photo`, and no new permission for the Lambda.
- **Frontend:** `ProductItem`, `QuantityControl`, a new `ProductDialog`, a new `PhotoPicker`, the catalog view, `strings.ts`, the API module, and the development proxy. A new folder, `frontend/functions/`, holds the two Pages Functions.
- **Infrastructure:** two R2 buckets and one binding per Pages project, created by hand and documented, as the Pages projects are. The `dev` Pages project gets a copy of the admin key of `dev`, as an encrypted secret. `infra/deploy.sh` deploys the functions with the site.
- **New service:** Cloudflare R2 and Pages Functions, recorded in `docs/dependencies.md`. **No new npm package.**
- **Cost:** US$0 at the expected traffic. R2 includes 10 GB and 10 million reads a month, with free downloads. Pages Functions include 100,000 requests a day, which is about 1,200 visits a day that load every photo of a store with 84 of them.
