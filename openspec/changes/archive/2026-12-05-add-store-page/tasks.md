# Tasks: Add a store page with ordering by WhatsApp

These tasks start only after the owner approves the whole change in chat and the approval is recorded in `.openspec.yaml`.

**How to work each task:**

- Write the tests first, and confirm they fail for the right reason before writing the code.
- A task that adds or changes behavior ends with `pnpm -r lint`, `pnpm -r typecheck`, `pnpm -r test`, and `pnpm spec:validate` passing. Then the agent stops and reports, and the human commits.
- No test calls the real API. Frontend tests use a fresh `QueryClient` and a mocked `fetch` or API module, as `useBusinesses.test.tsx` does.
- A component that renders a router `<Link>` or reads the route (the store page, its header, the tile, the directory) is tested inside `frontend/test/renderWithRouter.tsx`. A test that goes from the directory to a store page and back renders `App` with `createAppRouter(createMemoryHistory(...))`, since only the app's root route hides the directory.
- Tests and fixtures use invented catalogs only, such as "Limonada" at `8.000`, "Café" at `2,50 €`, or "Sopa del día" with `Precio del día`. No real menu, product, or price is written to the repository (infrastructure spec, "Catalog data loading").

## 1. `hasCatalog` in the business list (backend)

- [x] 1.1 Add `has_catalog` to the list query in `backend/src/repositories/businessRepository.ts`, `hasCatalog` to `BusinessRow` and `Business` in `backend/src/domain/business.ts`, and pass it through `backend/src/services/businessService.ts` (directory spec, "Business list API"; design D-1).
  - Tests first:
    - `backend/test/repositories/businessRepository.test.ts`: the SQL selects `has_catalog` with an `EXISTS` over `products`, still lists its columns explicitly, and a record with a non-boolean `has_catalog` is refused like any other column;
    - `backend/test/services/businessService.test.ts`: `hasCatalog` `true` and `false` are passed through unchanged;
    - `backend/test/handlers/lambda.test.ts`, "GET /businesses handler": each business has exactly the twelve fields of the spec, in the example's shape.
  - Verify: the tests pass, and no migration, route, or IAM change is part of the diff.

## 2. Routing, data, and pure modules (frontend)

- [x] 2.1 Add `hasCatalog: boolean` to `Business` in `frontend/src/api/businesses.ts`, and update the test fixtures that build businesses (directory spec, "Business list API").
  - Tests first: `frontend/test/api/businesses.test.ts` reads `hasCatalog` from a response.
  - Verify: the tests pass, and `pnpm -r typecheck` finds no fixture without the field.
- [x] 2.2 Install `@tanstack/react-router` with `pnpm --filter frontend add @tanstack/react-router`, record it in `docs/dependencies.md` (owner approval in chat, 2026-12-04), and add `frontend/src/router.tsx` with the route tree, the type registration, and a `renderWithRouter` test helper in `frontend/test/` (directory spec, "Store page address"; design D-2, D-3, D-5).
  - Tests first, in `frontend/test/router.test.tsx`, with `createMemoryHistory`:
    - `/store/{uuid}` and `/store/abc` match the store route with their `businessId`; `/`, `/store`, `/store/`, `/otra`, `/negocios/{uuid}`, and `/businesses/x` show the directory;
    - a navigation with `state: { fromDirectory: true }` keeps the flag in the location's state, and going back returns to `/`;
    - after going back, the window is not scrolled to the top by the router (D-5).
  - Verify: the tests pass, `pnpm-lock.yaml` changes only for the router and its dependencies, and `docs/dependencies.md` has the new row.
- [x] 2.3 Add `fetchCatalog` and `CatalogNotFoundError` in `frontend/src/api/catalog.ts`, `catalogQueryKey` in `frontend/src/features/store/queryKeys.ts`, and `useCatalog` in `frontend/src/features/store/useCatalog.ts` (business-catalog spec, "Public catalog"; directory spec, "Store page states"; design D-7).
  - Tests first:
    - `frontend/test/api/catalog.test.ts`: the request goes to `${VITE_API_BASE_URL}/businesses/{id}/catalog`; a `200` returns the currency and the products; a `404` throws `CatalogNotFoundError`; any other status throws a plain error;
    - `frontend/test/features/store/useCatalog.test.tsx`: a `404` ends in error after one call, a `500` is retried twice, and the query is not run for an id that is not a UUID.
  - Verify: the tests pass.
- [x] 2.4 Add the catalog view in `frontend/src/features/store/catalogView.ts` and the price format in `frontend/src/features/store/price.ts` (directory spec, "Store page catalog" and "Store page prices"; design D-8, D-9).
  - Tests first, one per scenario of those two requirements:
    - `frontend/test/features/store/catalogView.test.ts`: sections and parts, numbered headings and counts, "Otros", sizes of a product, names that differ only in case or accents, a row without a variant, shared and differing descriptions, and the same name in two parts staying apart;
    - `frontend/test/features/store/price.test.ts`: every row of the price table, with U+00A0 after `$` and before `€`, a price note, and no price and no note.
  - Verify: the tests pass, and neither module imports React.
- [x] 2.5 Add `activeSection(headingTops, threshold)` to `frontend/src/features/store/activeSection.ts` (directory spec, "Store page category bar", scenario "Reading"; design D-10).
  - Tests first, in `frontend/test/features/store/activeSection.test.ts`: no heading reached gives `0`, the last heading at or above the threshold wins, and a heading exactly at the threshold counts.
  - Verify: the tests pass.
- [x] 2.6 Add `todayHours(openingHours, date)` to `frontend/src/features/store/todayHours.ts`, exporting the one-day formatter of `frontend/src/features/businesses/openingHours.ts` for it (directory spec, "Store page business summary", scenarios "Hours of today" and "Closed today"; design D-16).
  - Tests first, in `frontend/test/features/store/todayHours.test.ts`: a Saturday with 08:00 to 14:00 gives "Hoy · 8:00 a. m. – 2:00 p. m."; two ranges in one day are joined by " y "; a day without ranges gives "Hoy · Cerrado"; no ranges at all give `null`; a Sunday date (`getDay()` 0) reads the ranges of day 7.
  - Verify: the tests pass, and `frontend/test/features/businesses/openingHours.test.ts` passes unchanged.
- [x] 2.7 Add the order in `frontend/src/features/store/order.ts`, its message in `frontend/src/features/store/orderMessage.ts`, and an optional text to `buildWhatsappUrl` in `frontend/src/features/businesses/whatsapp.ts` (directory spec, "Store page quantities", "Store page order panel", scenarios "The amount of a line" and "The total", "Store page order message", and "Store page order memory", scenario "A catalog published again"; design D-20, D-21).
  - Tests first:
    - `frontend/test/features/store/order.test.ts`: `addUnit` and `removeUnit` from 0 to 2 and back, with the product leaving the order at 0; `removeLine`; `orderLines` in catalog order, dropping ids not in the catalog; `orderSummary` for every row of the total table; `parseSavedOrder` accepts `{"id":2}` and returns `{}` for invalid JSON, an array, zero, negative, or decimal units, and a non-number;
    - `frontend/test/features/store/orderMessage.test.ts`: the exact message of the scenario "Message format", the last line with only products with no price, and with every product priced;
    - `frontend/test/features/businesses/whatsapp.test.ts`: without a text the URL keeps the greeting, and with a text it is encoded with `encodeURIComponent`, line breaks included.
  - Verify: the tests pass, the existing WhatsApp tests pass unchanged, and neither new module imports React.

## 3. Look and text (frontend)

- [x] 3.1 Add the fonts and the store tokens (directory spec, "Store page look"; design D-11, D-12).
  - Download the latin WOFF2 subsets of Fraunces (roman, `opsz` and `wght`) and Instrument Sans (`wght`) and their `OFL.txt` files into `frontend/src/assets/fonts/`, and note their sizes in `design.md`, "Open Questions".
  - Add the `@font-face` rules with `font-display: swap`, and the tokens and animations of D-12 with their contrast ratios in the comment of `frontend/src/index.css`.
  - Record both fonts in `docs/dependencies.md`, in a new "Fonts" table, with the license, the folder, why, and the approval date.
  - No automated test: the look is checked in task 6.1.
  - Verify: `pnpm --filter frontend build` succeeds, `frontend/dist/assets/` holds the two hashed font files, `frontend/dist` has no top-level `404.html`, and no file of `frontend/` points to a font service.
- [x] 3.2 Add the store page, order, and tile texts to `frontend/src/strings.ts` (directory spec, "Store page text").
  - Tests first: `frontend/test/strings.test.ts` checks every row of the spec's wording table, including "1 producto" and "{n} productos", and the announcement of the order.
  - Verify: the tests pass.

## 4. Store page (frontend)

- [x] 4.1 Add `StorePage` with its states, and render it from the store route of `router.tsx`, keyed by business id, with `Directory` kept mounted under `hidden` by the root route, and `App` rendering the `RouterProvider`. `main.tsx` creates the router once with `createAppRouter()` and passes it to `App`, so tests can pass a memory history. The store route's component reads `businessId` from the route and renders `<StorePage key={businessId} businessId={businessId} />`. `createAppRouter` sets `disableGlobalCatchBoundary: true` (directory spec, "Store page states" and "Store page address"; design D-2, D-4, D-7, D-23).
  - Tests first, in `frontend/test/features/store/StorePage.test.tsx`, with mocked API functions:
    - "Cargando…" while the list or the catalog is pending;
    - the load error and "Reintentar", with no technical detail, and "Reintentar" fetching both again;
    - not found for an id that is not a UUID, for an id missing from the list, and for a catalog `404`, with the router link "Ver todos los negocios" to `/`;
    - "Este negocio aún no tiene catálogo." for an empty catalog, with no category bar and no order;
    - the browser title while the page is shown, and the directory's title after leaving;
    - `frontend/test/router.test.tsx`: `createAppRouter` disables the router's global error screen.
  - Verify: the tests pass, and `frontend/test/App.test.tsx`, with a memory-history router, shows the directory at `/` and at an unknown path, and the store page at `/store/{id}`.
- [x] 4.2 Add `StoreHeader`, `BusinessSummary`, `CatalogSection`, and `ProductItem`, and lay out the page in two columns from `md`, with the summary and the categories on the left (directory spec, "Store page layout", "Store page header", "Store page business summary", "Store page catalog", and "Store page prices"; design D-13, D-14, D-18).
  - Tests first, in `frontend/test/features/store/StorePage.test.tsx`:
    - the business name is the `h1`, each section is `h2`, each part is `h3`, and the summary is a region named "Información del negocio";
    - the top bar has "Volver al directorio", a router `<Link>` to `/` (task 5.1 adds going back after a tile);
    - the header shows "Pedidos en línea", the WhatsApp text, the counts, and the currency, leaves out the count of sections for one section, leaves out the WhatsApp texts for a business without a valid number, and shows only the name for a business without products;
    - the summary shows "{categoría} · En tienda" or "Solo domicilios", the location, the hours of today, and "Información del negocio", and leaves out a missing description or hours;
    - "Más" shows only when the clamped description overflows (stubbing `scrollHeight` and `clientHeight`, as `BusinessDetailDialog.test.tsx` does), and turns into "Menos" with `aria-expanded`;
    - sections, parts, rows, and prices render as the view module says.
  - Verify: the tests pass, and in the dev server's responsive mode the page has no overflow at 320 px, and from 768 px the summary scrolls away while the categories stay.
- [x] 4.3 Add `BusinessInfoDialog`, opened by "Información del negocio" (directory spec, "Store page information dialog"; design D-17).
  - Tests first, in `frontend/test/features/store/BusinessInfoDialog.test.tsx`, with the dialog stand-ins of `test/setup.ts`:
    - the title is the business name, with the category, the store type, and the whole description;
    - the rows "Ubicación" with "Ver en Google Maps", "Horario" with the hours of today first and then the week, "Página web", and "Instagram" use the detail dialog's texts and links, and rows without data are left out;
    - "Escribir por WhatsApp" links to the directory's WhatsApp URL with the greeting and the official glyph, or "Este negocio no tiene WhatsApp registrado" is shown;
    - "Cerrar" closes it, focus returns to "Información del negocio", and the page's `overflow-hidden` class is added while it is open and removed after.
  - Verify: the tests pass, and in the dev server the dialog is a sheet at phone width and centered from `sm`, and Escape and a tap outside close it.
- [x] 4.4 Add `CategoryBar`: tabs on phones, and from `md` a list in the left column headed by "Menú" and the hours of today; the marked section, scrolling to a section with reduced motion respected, and the tab row following the marked tab (directory spec, "Store page category bar" and "Store page accessibility"; design D-10, D-14).
  - Tests first, in `frontend/test/features/store/CategoryBar.test.tsx`:
    - no bar for one section;
    - a `nav` named "Categorías del catálogo" with one button per section, in order, headed by "Menú" and, when the business has hours, the hours of today;
    - activating an item calls `scrollIntoView` on its section with `smooth`, or `instant` when `matchMedia` reports reduced motion;
    - the marked item has `aria-current="true"`.
  - Verify: the tests pass, and in the dev server the marked item follows the scroll on a phone width and on a desktop width.
- [x] 4.5 Add `useOrder` and `QuantityControl`, with a control on every product row (directory spec, "Store page quantities" and "Store page order memory"; design D-20, D-24).
  - Tests first:
    - `frontend/test/features/store/useOrder.test.tsx`: the order starts from what `sessionStorage` holds for that business, is written on every change under `alameda.order.v1.{businessId}`, removes the key when it is empty, keeps two businesses apart, ignores an invalid saved value, and keeps working in memory when `getItem` and `setItem` throw;
    - `frontend/test/features/store/StorePage.test.tsx`: "+" named "Agregar {producto}" adds one unit and turns into "−", "1", and "+"; "Quitar uno: {producto}" at 1 brings the round "+" back, with keyboard focus on it; a product with rows has one control per row; a business without a valid WhatsApp number shows no control; leaving and opening the page again, or rendering it again from scratch, keeps the order.
  - Verify: the tests pass.
- [x] 4.6 Add `OrderPanel`, `OrderBar`, and `OrderDrawer`, the third column from `xl`, the announcement of the order, and "Enviar pedido por WhatsApp" (directory spec, "Store page layout", "Store page order panel", "Store page order message", "WhatsApp contact", scenario "Order buttons", and "Store page accessibility"; design D-15, D-21, D-22, D-24).
  - Tests first, in `frontend/test/features/store/OrderPanel.test.tsx` and `StorePage.test.tsx`, with the dialog stand-ins of `test/setup.ts`:
    - the empty order shows its two texts, and no total, "Vaciar", or send link;
    - a line shows `{producto}`, its control, "Eliminar {producto} del pedido", its amount, "{precio} c/u" from two units, and "A consultar" with no price; lines follow catalog order;
    - "Vaciar" and the remove button change the order; the count next to "Tu pedido" and the total follow every row of the total table;
    - "Enviar pedido por WhatsApp" is a link with `target="_blank"` to `buildWhatsappUrl(number, orderMessage(...))`, with no glyph;
    - `OrderBar` shows only with units, with the count, "Ver pedido", and the total, and opens the drawer named "Tu pedido"; "Cerrar pedido" closes it and focus returns to "Ver pedido";
    - after a line leaves from its remove button or its "−", focus is on the remove button of the line that took its place, or of the previous line for the last one, and after "Vaciar" on the heading "Tu pedido"; a change made from the catalog does not move focus into the panel;
    - the `role="status"` element reads "Tu pedido: 2 productos, $ 16.000" after two units of "Limonada", "Tu pedido: 3 productos, $ 16.000 + lo que falta consultar" after one "Sopa del día" with no price, and "Aún no has elegido nada." after "Vaciar".
  - Verify: the tests pass, and in the dev server, at 1280 × 800, the column shows three lines, the total, and the send button without scrolling inside it, the bar and the drawer show below 1280 px, and nothing slides with reduced motion on.

## 5. Directory integration (frontend)

- [x] 5.1 Make a catalog tile a link with the "Catálogo" label, keep the dialog for other tiles and for every tile in admin mode, and handle scroll and focus on the way to the store page and back (directory spec, "Business tile", "Business detail dialog", and "Leaving the store page"; design D-5, D-6).
  - Tests first:
    - `frontend/test/features/businesses/BusinessTile.test.tsx`: a business with `hasCatalog` `true` gives a link to `/store/{id}` named "Ver catálogo de {nombre}" with the label "Catálogo"; in admin mode it gives the button "Ver detalles de {nombre}" and still shows the label; a business with `hasCatalog` `false` is unchanged;
    - `frontend/test/features/businesses/Directory.test.tsx`: a plain click on a catalog tile navigates and opens no dialog; a click with Ctrl or Cmd does not navigate in the app; in `frontend/test/App.test.tsx`, with a memory-history router, going back shows the same search text and category, and focuses the tile that was clicked; "Volver al directorio" after a tile calls `router.history.back()`, and after a direct visit navigates to `/`;
    - the store page, opened from a tile, focuses its `h1`, or "Cargando…" first and then the `h1`, the not-found message, or the error message; focus does not move when it is no longer inside the replaced state.
  - First, rename `frontend/test/features/businesses/directory.test.ts` to `directoryFilters.test.ts`. On a case-insensitive file system TypeScript treats it and `Directory.test.tsx` as one file and keeps only the `.ts`, so `pnpm -r typecheck` never checks `Directory.test.tsx` (found in task 2.1). Verify with `tsc --listFilesOnly` that both files are listed.
  - The tile and directory tests render inside `renderWithRouter`.
  - Verify: the tests pass, and the existing dialog tests pass unchanged apart from fixtures with `hasCatalog` and the router wrapper.

## 6. Check in `dev`

- [x] 6.1 Deploy to `dev` with `infra/deploy.sh dev`, and check by hand, on Chrome desktop, Safari on iOS, and Chrome on Android (directory spec, all "Store page" requirements and "WhatsApp contact"; infrastructure spec, "Frontend hosting"):
  - `GET /businesses` has `hasCatalog` `true` exactly for the businesses with a published catalog in `dev`;
  - a catalog tile opens the store page, back returns to the same search, category, scroll, and tile, and forward returns to the store page;
  - opening and reloading a `/store/{id}` address works, and an unknown path shows the directory;
  - with `?admin` the directory enters admin mode, every tile opens the dialog, and the address keeps `?admin`, as before the router;
  - the gzip size of the main bundle, written in `design.md` next to the 88.5 kB measured before the router (task 2.2);
  - the fonts load from the site's own address, with no request to another domain apart from the API, and the first load of a store page on a throttled "Fast 4G" connection is visible within about 3 seconds;
  - the page reads well at 320 px, on a tablet, and on desktop, with reduced motion on and off;
  - from 768 px the summary scrolls away and the categories stay in view; "Información del negocio" opens the dialog as a sheet on a phone and centered on desktop;
  - an order of three products, one of them with no price, sent from a phone and from desktop to a test business whose number belongs to the team, arrives in WhatsApp as the list of "Store page order message", and an order of 30 lines arrives whole;
  - the order survives going back to the directory and a reload, is separate per business, and is gone after closing the tab;
  - adding products to a catalog of more than 150 products on a mid-range Android phone has no visible lag.
  - Verify: the results are written under "Check in dev" in `design.md`, with any problem fixed in the task it belongs to before this one is ticked.

## Workflow follow-up

- When the owner says so, archive with `pnpm exec openspec archive add-store-page --yes`, run `pnpm spec:validate`, and commit it as `[add-store-page] Archive change`, the last commit of the pull request.
- `cache-public-reads`, if it goes ahead, must refresh `GET /businesses` after a catalog is published (design, "Risks / Trade-offs").
- Drops and "Agotado" need their own change, starting in the business-catalog spec (proposal, Owner decision G).
- Admin mode on the store page needs its own change, proposed after this one is archived: a catalog tile opens the store page in admin mode too, "Información del negocio" holds "Editar con IA", and `?admin` survives navigation and reloads (business-editing spec, "Admin mode"; owner request after the check in `dev`, 2026-12-05).
