# Design: Product availability

## Context

- **Published products.**
  - They live in `products` (migration `009_create_products.sql`).
  - Publishing (`catalogRepository.ts`) and promotion (`catalogPromotionRepository.ts`) both delete a business's rows and insert new ones with new ids. Each `INSERT` lists its columns.
  - The fingerprint (`domain/catalogFingerprint.ts`) is built from position, category, name, variant, price, price note, currency, and description only.
  - So a new column with a default never reaches the fingerprint, and every publish writes it at its default.
- **The public catalog** is read by one query, `FIND_PUBLIC_CATALOG_SQL` (a `LEFT JOIN` from the business to its products), and shaped by `readPublicCatalog` in `catalogService.ts`. The admin catalog routes answer `no_draft` in `prod`, so availability cannot go through them.
- **Editing routes.**
  - They follow `PUT /businesses/{id}/opening-hours`: `logEditingRequest`, `requireAdminKey`, `readJsonBody(<error>)`, then a handler that maps a service outcome to a status.
  - `infra/template.yaml` lists each route as an `HttpApi` event, and its CORS already allows `PUT`, `authorization`, and `content-type`.
  - Migrations are run in name order, one statement per file, and `runMigrations.test.ts` requires unique three-digit prefixes. The last one on `main` is `009`.
- **Store page.**
  - `StorePage` reads the catalog with `useCatalog(businessId)` (key `catalogQueryKey(businessId)`).
  - It builds rows with `buildCatalogView`, renders each with `ProductItem` and `QuantityControl`, and keeps the order with `useOrder(businessId, products)`.
  - `useOrder` holds the units per product id; `orderLines`, `orderSummary`, and `orderMessage` are pure functions in `order.ts` and `orderMessage.ts`.
- **Admin mode, from `edit-hours-on-store-page`** (archived before this change):
  - `useAdminMode()` in `features/businesses/adminMode.ts` reads `?admin` from the router, for `Directory` and `StorePage`;
  - a catalog tile in `/?admin` opens `/store/{id}?admin`, and "Volver al directorio" keeps it;
  - `StorePage` passes `adminMode` to `BusinessInfoDialog`.
- **The key flow.** The key is kept in `sessionStorage` (`adminKey.ts`). `OpeningHoursEditor` shows the flow: it asks when no key is kept, and on a `401` it forgets the key, keeps the action waiting, and opens `AdminKeyDialog` with "Clave incorrecta". `useOpeningHoursEditing(business)` of `edit-hours-on-store-page` holds the editor's open state and its key prompt; it is about the hours editor, not a general key flow.
- **Checked versions.**
  - `@tanstack/react-query` 5.105.0: a mutation's `variables` while `isPending` is the documented "optimistic update via the UI" pattern.
  - `@tanstack/react-router` 1.170.46: `useRouterState({ select })` returns the location's `searchStr`.
  - React 19.3.1.
  - Tailwind CSS 4.3.3: `@theme` tokens and the `motion-safe:` variant.
  - Aurora PostgreSQL: `ADD COLUMN … NOT NULL DEFAULT true` with a constant default. Since PostgreSQL 11 this is a catalog-only change that does not rewrite the table; it must be confirmed in the AWS documentation for the cluster's engine version in task 1.1.

## Goals / Non-Goals

**Goals:**

- Turning a product off is one tap in `prod`, outside the import, review, publish, and promotion pipeline.
- The flag never changes what the catalog *is*: fingerprints, promotion, and publishing stay as they are.
- The order never sends an unavailable product, and the visitor sees why.
- No second admin mode: the switches use the one `edit-hours-on-store-page` adds.

**Non-Goals:**

- Enforcing availability on the server: the order is a WhatsApp message, and the business still answers it.
- Keeping availability across publishes (business-catalog spec, "Deliberate exclusions").

## Decisions

| Id | Decision | Alternatives discarded |
|---|---|---|
| D-1 | **`available BOOLEAN NOT NULL DEFAULT true`** on `products`, in `010_add_product_available.sql`, a single `ALTER TABLE`. Existing rows become available, and the publish and promotion inserts, which do not list the column, write `true`. | A nullable column (`null` = available): a third state that means nothing. A separate table keyed by product: product ids change on every publish, so it would need cleanup, and it would only be worth it if availability had to survive a publish. `sold_out_on DATE` with expiry: the owner chose a plain flag. |
| D-2 | **The public query adds `product.available`**, and `readPublicCatalog` passes it through as a boolean. The `LEFT JOIN` row of a business with no products still has `null` product columns, which the service already turns into `products: []`. | Leaving unavailable products out of the response: the store page must show them as "Agotado", and the order must know them to mark its lines. |
| D-3 | **Route `PUT /businesses/{id}/products/{productId}/availability`** with `productAvailabilityService.ts` and `productAvailabilityHandlers.ts`, mounted with the catalog routes in `app.ts` and added to `lambda.ts` and `infra/template.yaml`. The handler checks both ids are UUIDs, then the service runs one `UPDATE products SET available = :available FROM businesses WHERE products.id = :productId AND products.business_id = :businessId AND businesses.id = products.business_id AND businesses.is_active RETURNING products.available`. No row gives `not_found`. The body is valid only as an object with exactly the key `available` and a boolean value; any other body gives `400 invalid_availability`. | Under `/catalog/draft/…`: those routes need an open draft, which `prod` never has. Telling an unknown business from an unknown product: both are `404 not_found` for the frontend, which reloads the catalog either way. Two statements, one to check the business and one to update: a single statement is enough and cannot race. |
| D-4 | **Availability comes from the catalog, never from the stored order.** `CatalogProduct` gets `available: boolean`. `OrderLine` gets `available` copied from its product. `orderSummary` counts and totals only available lines and adds `hasUnavailable`. `orderMessage` writes only available lines. `useOrder` still keeps only ids and units, so a line becomes available again as soon as the catalog says so. `useOrder.add` ignores an unavailable product, so no path can add one. | Removing unavailable lines from the stored order: the owner asked to keep them marked, and they would be lost if the product came back. Filtering in each component: the panel, the bar, the announcement, and the message would each need the rule. |
| D-5 | **"+" disabled with `aria-disabled`.** `QuantityControl` gets `canAdd` (default `true`). When `false`, its "+" has `aria-disabled="true"`, ignores activation, and is styled muted, but keeps its name, its place in the tab order, and the focus. `ProductItem` passes the product's `available`, mutes the row's text to `roast` (6.1:1 on `paper`, 5.6:1 on `cream`, so AA holds), and adds "Agotado" as text after the price. `OrderPanel` shows "Agotado" in place of an unavailable line's amount, the notice above the total when `summary.hasUnavailable`, and no total or send button when no line is available. The bar at the bottom shows while `summary.count > 0`. | `disabled`: a focused "+" would lose the focus when the catalog reloads. Opacity on the whole row: it lowers contrast below AA. Hiding the row: the owner chose to keep it in place. |
| D-6 | **Reuse `useAdminMode()`.** `StorePage` already reads it for `BusinessInfoDialog` (`edit-hours-on-store-page` design D-1), and now also passes `adminMode` to `ProductItem`, which shows the switch when it is true. | A second reading of `?admin` in `ProductItem`: two places for one rule. Reading it through a React context: one more piece for a value `StorePage` already has. |
| D-7 | **`ProductAvailabilitySwitch`** in `features/store/ProductAvailabilitySwitch.tsx`, one per row in admin mode, after the price. It is a `<button type="button" role="switch" aria-checked>` with the visible text "Disponible", the accessible name "Disponible: {producto}" (`aria-label`), and a `role="status"` line under it for "Guardando…", "Guardado", and the failure text. Each switch has its own `useSaveProductAvailability` (in `useProductAvailabilityMutation.ts`): `saveProductAvailability` in `frontend/src/api/productAvailability.ts`, with `onSuccess` returning the invalidation of `catalogQueryKey(businessId)` so it stays pending until the catalog is reloaded, and a `404` invalidating it too. While pending, the switch shows the mutation's `variables` and has `aria-disabled="true"`; otherwise it shows `product.available`. The key flow copies `OpeningHoursEditor`'s, with `AdminKeyDialog` and `adminKey.ts` imported from `features/businesses`. The thumb moves with `motion-safe:transition-transform`. | A checkbox: it reads as part of a form to submit, while this saves at once. One mutation for the whole page: two quick taps on two products would share one pending state. Copying the value into `useState` for the optimistic position: a second copy of server data, against AGENTS.md. Reusing `useOpeningHoursEditing`: it holds the hours editor's open state and focus return, which a switch does not have. Extracting a general key-flow hook from it and `OpeningHoursEditor`: worth it once a third control needs the flow; for now the switch copies the four steps, and the tests check them. |
| D-8 | **Texts in `strings.ts`**: "Agotado", the notice, "Disponible", its accessible name, "Guardado", and the failure text. "Guardando…" reuses the existing string. | Texts inside components: the project keeps every UI text in `strings.ts`, and `strings.test.ts` checks them. |

## Risks / Trade-offs

- **[A publish turns everything back on]** → A product that is out of stock becomes orderable after a new publish or promotion, until the team turns it off again. Publishing is rare and done by the team, who can check the switches right after. Accepted by the owner.
- **[A visitor with an old catalog]** → A product turned off after the page loaded shows as available until the catalog reloads (TanStack Query refetches on focus and on reconnect). The business answers the order on WhatsApp. Accepted.
- **[Depends on `edit-hours-on-store-page`]** → This change cannot be implemented or archived before it: its "Admin mode" delta replaces that change's version, and its code uses `useAdminMode` and the `?admin` links. Task 1.1 first checks that `edit-hours-on-store-page` is archived. If that change is dropped or reworked, this one must be updated before it is applied.
- **[Overlap with `add-store-open-status`]** → Both modify "Backend deployment" of infrastructure, both add migration `010`, and both add a disabled "+" to `QuantityControl`. Whichever is archived second bases its route table on the other's. Whichever is implemented second renumbers its migration to `011`, since prefixes must be unique (`runMigrations.test.ts`), and merges the two conditions into one `canAdd`.
- **[A future cache of the public catalog]** → A switch must invalidate it (`docs/ideas/cache-public-reads.md`). Recorded as a follow-up in the tasks.

## Migration Plan

1. Implement after `edit-hours-on-store-page` is archived. Deploy to `dev` with `infra/deploy.sh dev`:
   - the stack update adds the route;
   - migration `010` adds the column, which is safe with the previous backend, since its inserts do not list the column;
   - then the frontend follows.
2. Rollback: deploy the previous commit. The column stays, unused and harmless; products marked unavailable become orderable again.
