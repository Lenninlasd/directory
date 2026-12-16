# Tasks: Add product photos

These tasks start only after the owner approves the whole change in chat and the approval is recorded in `.openspec.yaml`. They build on `main`, with the playground commit that holds the reference design.

**How to work each task:**

- Write the tests first, and confirm they fail for the right reason before writing the code.
- A task that adds or changes behavior ends with `pnpm -r lint`, `pnpm -r typecheck`, `pnpm -r test`, and `pnpm spec:validate` passing. Then the agent stops and reports, and the human commits.
- No test calls Cloudflare, AWS, the real API, or a real database, or starts Wrangler. Photos in tests are a few invented bytes with the right first bytes. No real photo or menu enters the repository.

## 1. Storage and serving

- [ ] 1.1 **With the owner:** enable R2 in the Cloudflare dashboard, then create the `dev` bucket with `wrangler r2 bucket create alameda-dev-photos` connect it to the `alameda-dev` Pages project as `PHOTOS`, and store the admin key of `dev` there as the encrypted secret `ADMIN_KEY` (infrastructure spec, "Photo storage" and "Least privilege and secrets"; design D-1, D-7, D-22). The owner types the key; it never passes through the chat or a file.
  - Document the steps for both environments in `infra/README.md`, next to the Pages projects, with the steps of "Withdrawing a photo", and add the second copy to the steps of rotating the admin key. Add Cloudflare R2 and Pages Functions to `docs/dependencies.md` with the approval date.
  - Verify: `wrangler r2 bucket list` shows the bucket, its public access is off, and the binding and the secret's name are listed in the project's settings. No test: nothing runs yet.

- [ ] 1.2 Add the Pages Function `frontend/functions/photos/[name].ts`, include `functions` in `frontend/tsconfig.json`, and run the upload of `infra/deploy.sh` from `frontend/` (infrastructure spec, "Photo storage" and "Frontend hosting"; design D-4 to D-7).
  - Tests first, in `frontend/test/functions/photos.test.ts`, in Vitest's `node` environment with a fake bucket and cache: a stored `.jpg` and a `.webp` answer `200` with the bytes and the exact headers; an unknown name, uppercase, another extension, and a name with a path answer `404` with `no-store` and never read the bucket when the form is wrong; a cached photo does not read the bucket; a photo read from the bucket is put in the cache, and a `404` is not.
  - Verify: the tests pass. After the commit, the owner deploys to `dev` and uploads one invented image by hand; `curl -i` shows the photo with its headers, a `404` for an unknown name, and the app's page for `/store/x` and `/`. Record the results in `infra/README.md`. If Wrangler cannot bundle the function, stop and report before going on.

- [ ] 1.3 Add `POST /photos` in `frontend/functions/photos/index.ts` (infrastructure spec, "Photo upload route"; design D-21, D-22).
  - Tests first, in `frontend/test/functions/photoUpload.test.ts`, in the `node` environment with a fake bucket: a JPEG and a WebP answer `201` with the SHA-256 name and are stored with their type; the same bytes twice give one name; no key and a wrong key answer `401` without reading the body; an empty body, 153,601 bytes, and a PNG answer `400`, and 153,600 bytes are stored; a failed `put` answers `500`; without the secret the answer is `404`; nothing is logged.
  - Verify: the tests pass. After the commit and the deploy, the owner sends one invented photo with `curl` and opens its address.

## 2. The photo in the catalog

- [ ] 2.1 Add the name of a photo in `backend/src/domain/photoName.ts` (its form, and the name for some bytes and a format), and migrations `015_add_catalog_import_item_photo.sql` and `016_add_product_photo.sql` (infrastructure spec, "Catalog storage"; business-catalog spec, "Photo upload"; design D-2, D-10).
  - Before writing the migrations, check `ALTER TABLE … ADD COLUMN … CHECK` against the Aurora PostgreSQL documentation for the cluster's version, and note it in each file.
  - Tests first, in `backend/test/domain/photoName.test.ts`: known bytes give a known name with each extension; the form accepts those names and refuses uppercase, 63 characters, `.png`, and a path. `backend/test/migrations/runMigrations.test.ts` covers one statement per file.
  - Verify: the tests pass, and each migration adds one nullable column with the same form as `photoName.ts`.

- [ ] 2.2 Include the photo in the fingerprint, only for products that have one (business-catalog spec, "Content fingerprint"; design D-12).
  - Tests first, in `backend/test/domain/catalogFingerprint.test.ts`: the new example of the spec gives its list and its SHA-256; the existing example is unchanged; a changed, added, or removed photo changes the fingerprint.
  - Verify: the tests pass, and no existing expected fingerprint was edited.

- [ ] 2.3 Carry the photo through the draft, publishing, and the public catalog: `catalogItem.ts`, `catalogRepository.ts`, and `catalogService.ts` (business-catalog spec, "Reading the draft", "Saving a draft product", and "Public catalog"; design D-10, D-11).
  - Tests first:
    - `backend/test/repositories/catalogRepository.test.ts`: the draft is inserted with its photos, publishing copies them, the saved product's `UPDATE` does not name the column, and a malformed value is refused like any other column;
    - `backend/test/services/catalogService.test.ts`: the draft view has `photo`, the published fingerprint covers it, and saving a product keeps it;
    - `backend/test/app.catalog.test.ts`: each public product has exactly the eight fields, with `photo` as a name or `null`; a saved product with a `photo` field answers `400 invalid_item`.
  - Verify: the tests pass, and `infra/template.yaml` has no change.

- [ ] 2.4 Add `PUT /businesses/{id}/catalog/photo`: its body check, service, SQL, handler, and route in `infra/template.yaml` (business-catalog spec, "Product photo update" and "Content fingerprint"; infrastructure spec, "Backend deployment"; design D-23, D-24).
  - Tests first:
    - `backend/test/services/catalogService.test.ts`: the new fingerprint covers the photo; a stored fingerprint that changed in between is read again, and fails after three times; a promoted catalog and an id that is not published change nothing; `null` removes a photo;
    - `backend/test/repositories/catalogRepository.test.ts`: the one statement names the products by id and business, the import by its id and previous fingerprint, and the open draft by category and name, adding 1 to its revision;
    - `backend/test/app.catalog.test.ts`: `200`, `400`, `401`, `404`, both `409`, and `500` with their bodies, in the order of the checks, and one log line without the body.
  - Verify: the tests pass. In `dev`, with an invented catalog, a photo set with `curl` is in the public catalog, and the stored fingerprint is the one computed from its products.

## 3. The commands

- [ ] 3.1 Accept `photo` in the catalog file, and check the photo files: `catalogFile.ts` and a new `backend/src/import/photoFiles.ts` (business-catalog spec, "Catalog file" and "Product photo files"; design D-3, D-14).
  - Tests first:
    - `backend/test/import/catalogFile.test.ts`: `photo` left out, `null`, and a relative path are valid; an empty text, 201 characters, an absolute path, one with `..`, one with a backslash, and a number are problems of the field `photo` at the product's position; other unknown fields are still refused;
    - `backend/test/import/photoFiles.test.ts`: JPEG and WebP by their first bytes whatever the name; PNG, an empty file, and 153,601 bytes refused, and 153,600 accepted; the same bytes under two paths give one name; no message holds a path.
  - Verify: the tests pass, and both modules are pure, with no file access.

- [ ] 3.2 Upload the photos in `import-catalog`, with `backend/scripts/photoStorage.ts` (business-catalog spec, "Catalog import command" and "Photo upload"; design D-3, D-8, D-9).
  - Tests first, in `backend/test/scripts/importCatalog.test.ts`, with an injected storage: a dry run uploads nothing and prints how many products have a photo and how many photos are new; applying uploads each new photo once and only then opens the transaction; names the database knows are not uploaded; a failed upload opens no transaction and exits with 1; problems of the file and of its photos are listed together; a missing file and a link outside the folder are problems; no output holds a path or a menu value. In `backend/test/scripts/photoStorage.test.ts`, with an injected process runner: the exact arguments, with `--remote` and the content type, and a failed process is an error that names no path.
  - Document the folder, the `photo` field, the 800 × 800 px recommendation with its `sips` command, and the permission of the business in `infra/README.md`.
  - Verify: the tests pass. With an invented catalog of 10 photos, the owner runs the dry run and `--apply` in `dev`, and the time per photo is recorded.

- [ ] 3.3 Keep the published photos in `import-catalog` (business-catalog spec, "Photos kept by an import"; design D-25).
  - Tests first, in a new `backend/test/domain/keptPhotos.test.ts` for the pure rule: same category and name keeps the photo for every size; another name or category does not; one size with a `photo` field, path or `null`, decides for all. In `backend/test/scripts/importCatalog.test.ts`: the draft gets the kept photos, they are not uploaded, and the summary prints how many.
  - Document in `infra/README.md` how a new menu keeps the photos, and when it does not.
  - Verify: the tests pass, and the dry run writes nothing.

- [ ] 3.4 Copy the photos in `promote-catalog` (business-catalog spec, "Catalog promotion"; design D-12, D-13).
  - Tests first:
    - `backend/test/repositories/catalogPromotionRepository.test.ts`: products are read and written with their photo;
    - `backend/test/scripts/promoteCatalog.test.ts`: the dry run prints how many photos would be copied and copies none; after `prod` is typed, the missing photos are copied before the transaction; a photo whose content does not match its name, or that cannot be read or stored, stops everything before the transaction; another answer copies nothing; the temporary folder is deleted in every case; a catalog published without photos is still promoted.
  - Document it in the promotion steps of `infra/README.md`.
  - Verify: the tests pass. `prod` does not exist yet, so its first real run is under "Workflow follow-up".

## 4. The store page

- [ ] 4.1 Read the photo in the frontend: `photo` in `CatalogProduct` and the fixtures, `photoUrl` in `frontend/src/features/store/photo.ts`, the item's photo in `catalogView.ts`, and `DEV_PHOTOS_URL` in `vite.config.ts` (directory spec, "Store page product photos"; design D-11, D-15, D-20).
  - Tests first: `frontend/test/features/store/catalogView.test.ts`: an item has the first photo among its rows, or `null`; whether a catalog has any photo. `frontend/test/features/store/photo.test.ts`: the address of a name.
  - Verify: the tests pass, and `/photos/` appears only in `photo.ts` and the proxy.

- [ ] 4.2 Show the squares in `ProductItem`, with the layout of the playground (directory spec, "Store page product photos"; design D-15, D-19).
  - Tests first, in a new `frontend/test/features/store/ProductItem.test.tsx`: a product with a photo, one without in the same catalog, and sizes that share one square; a catalog with no photos has no square and no image, and every existing store page test passes unchanged; images are lazy; a failed image becomes the initial, hidden from assistive technology.
  - Verify: the tests pass, and by hand at 320, 390, 768, and 1280 px nothing overflows with units in the order.

- [ ] 4.3 Add `ProductDialog`, the photo button, `showsAddText` in `QuantityControl`, and the new texts in `strings.ts`, following `ProductDialog.tsx` and `QuantityControl.tsx` of the playground (directory spec, "Store page product dialog" and "Store page text"; design D-16 to D-18, D-28).
  - Tests first:
    - `frontend/test/features/store/ProductDialog.test.tsx`: it opens from "Ver foto de {nombre}" with the photo, the texts, and a row per size; "Agregar" adds one unit, becomes "−", "1", "+", and keeps the focus; the order panel shows the same units; the status message is in the dialog; closing with "Cerrar", Escape, and the backdrop gives the focus back to the photo; while closed the store's add buttons are `aria-disabled` and "−" works; without WhatsApp there are no controls;
    - `frontend/test/strings.test.ts`: the new texts of the wording table.
  - Verify: the tests pass, no more than one product dialog is ever in the page, and with reduced motion nothing moves.

- [ ] 4.4 Add `preparePhoto.ts`, following the one of the playground, and the API calls: `uploadPhoto` and `saveProductPhoto` in `frontend/src/api/productPhoto.ts`, and their mutation hook (business-editing spec, "Product photo control"; design D-21, D-26, D-27).
  - Tests first: `frontend/test/features/store/preparePhoto.test.ts`, with a fake canvas: the centered square of a wide and of a tall image, no enlarging, lower qualities until it fits, and an unreadable file. `frontend/test/api/productPhoto.test.ts`: the two requests with their key, type, and body, and the errors `401` and `409`. The hook puts the returned catalog in the cache.
  - Verify: the tests pass, and no component calls `fetch`.

- [ ] 4.5 Add `PhotoPicker` to the squares and to the product dialog in admin mode, following `PhotoPicker.tsx` and `ProductItem.tsx` of the playground, with the key dialog, the texts, and `VITE_PHOTO_UPLOADS` in `infra/deploy.sh` for `dev` only (business-editing spec, "Product photo control", "Admin mode", and "Editing interface text"; directory spec, "Store page product photos"; design D-24, D-27, D-28).
  - Tests first:
    - `frontend/test/features/store/PhotoPicker.test.tsx`: a product without a photo, whose square picks; one with a photo, where the camera picks and the photo opens the dialog; changing it from the dialog, which stays open, shows the error, and updates the square; "Subiendo…", the new photo without a reload, both error texts with the previous photo kept, no key, a wrong key and the same photo sent again, `catalog_changed` loading the catalog again, the order kept, and focus on the button;
    - `frontend/test/features/store/StorePage.test.tsx`: without `?admin`, or without the variable, there is no picker; in admin mode a catalog without photos has squares;
    - `frontend/test/strings.test.ts`: the new texts.
  - Verify: the tests pass, and by hand at 320, 390, and 1280 px nothing overflows with an error shown, and a quick tap on the square, the photo, and the camera is seen, and it looks like the playground side by side.

## 5. Check in `dev`

- [ ] 5.1 Apply the migrations, deploy to `dev` as the migration plan of the design says, import a catalog with photos, publish it, and recompute its embeddings. Use the team's own photos, or a business's with its permission. Check by hand on an iPhone with Safari, on Android with Chrome, and on desktop:
  - the photos, the initials, and a catalog without photos, which looks as before;
  - the dialog on each device: opening, adding, closing with the back gesture where the browser supports it, and scrolling on a short screen;
  - adding and replacing photos in admin mode from each device, with a photo taken at that moment, one of the gallery, an upright one, and a HEIC file;
  - a file without photos imported and published again, which keeps them;
  - the whole order sent through WhatsApp to a test number;
  - a second visit loads the photos from the browser's cache, and the page is visible within about 3 seconds on a mobile connection.
  - Verify: the results, the data downloaded by a full scroll, and the requests counted by Cloudflare for it are recorded in `design.md`, "Check in dev", with counts only.

## Workflow follow-up

- Create `alameda-prod-photos` and its binding when `finish-mvp-rollout` creates `prod`, before promoting a catalog with photos. The first real run of the copy happens then.
- If a custom domain is bought, propose a change that connects the bucket to it and removes the function (design D-4).
- Archive this change when the owner says so, after every task is done.
