# Tasks: Product availability

These tasks start only after the owner approves the whole change in chat and the approval is recorded in `.openspec.yaml`, and after `fix-hours-editor-keyboard` and `edit-hours-on-store-page` are archived.

**How to work each task:**

- Write the tests first, and confirm they fail for the right reason before writing the code.
- A task that adds or changes behavior ends with `pnpm -r lint`, `pnpm -r typecheck`, `pnpm -r test`, and `pnpm spec:validate` passing. Then the agent stops and reports, and the human commits.
- No test calls the real API or a real database. Backend services are tested with injected functions, as `catalogService.test.ts` does; frontend tests use a fresh `QueryClient` and a mocked API module.

## 1. Backend

- [ ] 1.1 Add migration `backend/migrations/010_add_product_available.sql`, and return `available` from the public catalog: the column in `FIND_PUBLIC_CATALOG_SQL`, the row type in `catalogRepository.ts`, and `readPublicCatalog` in `catalogService.ts` (business-catalog spec, "Public catalog"; infrastructure spec, "Catalog storage"; design D-1, D-2).
  - First check that `edit-hours-on-store-page` is archived (`openspec/changes/archive/`) and that `useAdminMode` is in `frontend/src/features/businesses/adminMode.ts`; if not, stop and report.
  - Before writing the migration, check `ALTER TABLE … ADD COLUMN … BOOLEAN NOT NULL DEFAULT true` against the Aurora PostgreSQL documentation for the cluster's engine version, and note the version in the commit report. If `add-store-open-status` already added a `010`, use `011` (design, "Risks / Trade-offs").
  - Tests first:
    - `backend/test/migrations/runMigrations.test.ts`: the existing checks pass with the new file (one statement, a unique prefix);
    - `backend/test/repositories/catalogRepository.test.ts`: the public query selects `available`, and the publish `INSERT` does not list it;
    - `backend/test/services/catalogService.test.ts`: each product has exactly the eight fields, with `available` passed through as `true` or `false`, and a business without products still gives `{ "currency": null, "products": [] }`;
    - `backend/test/app.catalog.test.ts`: `GET /businesses/{id}/catalog` returns `available` for each product;
    - `backend/test/domain/catalogFingerprint.test.ts` and `backend/test/repositories/catalogPromotionRepository.test.ts`: unchanged, and still passing.
  - Verify: the tests pass, and the migration is one statement adding one column with a constant default.

- [ ] 1.2 Add `productAvailabilityService.ts`, `productAvailabilityHandlers.ts`, the route in `app.ts` and `lambda.ts`, and its `HttpApi` event in `infra/template.yaml` (business-catalog spec, "Product availability update"; infrastructure spec, "Backend deployment"; design D-3).
  - Tests first:
    - `backend/test/services/productAvailabilityService.test.ts`: `true` and `false` run the single `UPDATE` with both ids and return the stored value; no row returned gives `not_found`;
    - `backend/test/app.productAvailability.test.ts`:
      - `200` with `{ "available": … }` for each valid body;
      - `400 invalid_availability` for a non-JSON body, a missing `available`, `"false"`, `0`, `null`, and an extra field;
      - `401` without a key or with a wrong one, before any read;
      - `404 not_found` for a non-UUID business or product id, and when the service finds no row;
      - the log line has the route template and the outcome, and no key or body text.
  - Verify: the tests pass; `sam validate --lint` passes for `infra/template.yaml`; the route table of the infrastructure spec matches the template's events.

## 2. The store page for visitors

- [ ] 2.1 Carry `available` through the order: `CatalogProduct` in `frontend/src/api/catalog.ts` and the test fixtures, `OrderLine.available`, `orderSummary` with `hasUnavailable`, `orderMessage`, and `useOrder.add` ignoring an unavailable product (directory spec, "Unavailable products" and "Store page order message"; design D-4).
  - Tests first:
    - `frontend/test/features/store/order.test.ts`: a line copies its product's `available`; the summary of 2 "Limonada" at `8000` and 1 unavailable "Pan de bono" counts 2, totals `16000`, and has `hasUnavailable`; only unavailable lines give a count of 0 and a `null` total;
    - `frontend/test/features/store/orderMessage.test.ts`: the scenario "An unavailable line", word for word;
    - `frontend/test/features/store/useOrder.test.tsx`: adding an unavailable product changes nothing; its stored units are kept, and count again when the catalog says it is available.
  - Verify: the tests pass, and only the fixtures of the existing order tests change.

- [ ] 2.2 Show unavailable products and lines: `canAdd` in `QuantityControl`, "Agotado" and the muted row in `ProductItem`, and the line, notice, total, send button, and bar in `OrderPanel` and `OrderBar`, with the texts in `strings.ts` (directory spec, "Unavailable products"; design D-5, D-8).
  - Tests first:
    - `frontend/test/features/store/StorePage.test.tsx`:
      - an unavailable product keeps its place and shows "Agotado";
      - its "+" keeps its name and the focus and adds nothing;
      - a single unavailable size leaves the other size addable;
      - the header and section counts do not change;
    - `frontend/test/features/store/OrderPanel.test.tsx`:
      - the line shows "Agotado" in place of its amount, and its "−" and remove still work;
      - the notice is shown above the total;
      - only unavailable lines give no total and no send button;
      - the announcement counts only available units;
      - the line counts again when the product is available;
    - `frontend/test/strings.test.ts`: the new texts.
  - Verify: the tests pass, and every existing store page, quantity, and order test passes.

## 3. The admin switch

- [ ] 3.1 Add `saveProductAvailability` in `frontend/src/api/productAvailability.ts`, `useSaveProductAvailability` in `features/store/useProductAvailabilityMutation.ts`, and `ProductAvailabilitySwitch.tsx`, shown by `ProductItem` when `StorePage` passes it `adminMode` from `useAdminMode()`, with the texts in `strings.ts` (business-editing spec, "Product availability switch" and "Admin mode"; design D-6, D-7, D-8).
  - Tests first:
    - `frontend/test/api/productAvailability.test.ts`: the `PUT` URL with both ids encoded, the `Authorization` header, the body for `true` and `false`, and an error with the status for a non-`200` answer;
    - `frontend/test/features/store/useProductAvailabilityMutation.test.tsx`: a success reloads the catalog and the mutation stays pending until it is loaded; a `404` reloads it too;
    - `frontend/test/features/store/ProductAvailabilitySwitch.test.tsx`:
      - it is a switch named "Disponible: {producto}", on for an available product and off for an unavailable one;
      - turning it off with a key sends `false`, shows off at once with "Guardando…", ignores clicks and keeps the focus while pending, then shows "Guardado"; turning it on sends `true` the same way;
      - Space and Enter turn it;
      - with no key, the key dialog opens, the switch keeps its position, and the change is sent after "Continuar", or nothing is sent after closing it;
      - a `401` forgets the key, puts the switch back, shows "Clave incorrecta", and resends;
      - a `404` or another failure puts the switch back and shows "No pudimos cambiar la disponibilidad. Inténtalo de nuevo.";
    - `frontend/test/features/store/StorePage.test.tsx`: without `?admin` no row has a switch; with `?admin` each row, each size included, has its switch, also for a business without WhatsApp, and the row still orders as usual; the "Información del negocio" dialog still shows "Editar con IA".
  - Verify: the tests pass, and every existing store page and hours editor test passes.

## 4. Check in `dev`

- [ ] 4.1 Deploy to `dev` with `infra/deploy.sh dev` and check by hand on an iPhone with Safari and Chrome, on Android with Chrome, and on desktop:
  - migration `010` is applied, and `GET /businesses/{id}/catalog` returns `available` `true` for every product;
  - from `/?admin`, a catalog tile opens its store page in admin mode with a switch on each row; turning a product off shows it grayed with "Agotado" at once, and after a reload in another tab without `?admin` its "+" does nothing;
  - an order built before shows the line "Agotado" with the notice, and "Enviar pedido por WhatsApp" opens a message without that line and with the total of the rest;
  - turning it on brings it back in the catalog and in the order;
  - the switch works with VoiceOver and TalkBack;
  - publishing the catalog again leaves every product available, and the dry run of `node backend/scripts/promote-catalog.ts {place id}` (infra/README.md) shows the same fingerprint in `dev` as before the switches.
  - Verify: the results are written under "Check in dev" in `design.md`, with any problem fixed in the task it belongs to before this one is ticked.

## Workflow follow-up

- When the owner says so, archive with `pnpm exec openspec archive add-product-availability --yes`, run `pnpm spec:validate`, and commit it as `[add-product-availability] Archive change`, the last commit of the pull request.
- `add-store-open-status`: whichever of the two is archived second bases its "Backend deployment" delta on the other's, and whichever is implemented second renumbers its migration and merges the two `canAdd` conditions (design, "Risks / Trade-offs").
- `docs/ideas/cache-public-reads.md`: when that change is proposed, a switch must invalidate the cached catalog.
- Stock quantities, drops, reservations, and availability that expires by itself stay in the business-catalog "Deliberate exclusions".
