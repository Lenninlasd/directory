# Design: Edit opening hours from the store page

## Context

- Admin mode is read once, in `Directory`, with `isAdminMode(window.location.search)` (`features/businesses/adminMode.ts`; archived `edit-opening-hours-with-natural-language`, design D-13). `opensStorePage(business, adminMode)` in `directory.ts` sends every tile to the dialog in admin mode (archived `add-store-page`, Owner decision D).
- The tile's `<Link>` and the "Volver al directorio" `<Link to="/">` set no search, so the router drops `?admin`. A store page opened from an admin tile is therefore a visitor's page, and so is the directory after "Volver" from a direct visit. Going back with the browser keeps the old address, `?admin` included.
- The router (`@tanstack/react-router` 1.170.46, `router-core` 1.171.39, read in the installed source) parses `?admin` as `{ admin: "" }` and writes it back as `?admin=`. Its `stringifySearch` and `parseSearch` options replace that ("Custom search param serialization" guide, read 2026-12-05). A `<Link>` keeps only the search it is given ("Search params" guide).
- Tests render with a memory history, where `window.location` never changes, so a component that reads `window.location` cannot see a test's `?admin`.
- `BusinessDetailDialog` holds the hours editing state itself: the business being edited, the business waiting for the key, the saved message, and the return of focus to "Editar con IA". It renders `AdminKeyDialog` and `OpeningHoursEditor` in its "Horario" row.
- `BusinessInfoDialog` renders the "Horario" row only when there are hours. `StorePage` takes the business from `useBusinesses`, which the editor's save already refreshes (`useOpeningHoursMutations` invalidates `BUSINESSES_QUERY_KEY`), so the summary and the category list update without new code.
- `fix-hours-editor-keyboard` adds `useVisibleArea`, which this change applies to `BusinessInfoDialog`. It must be implemented and archived first.

## Goals / Non-Goals

**Goals:**

- One place for the hours editing state, used by both dialogs, so the two never drift apart.
- Admin mode follows the address: whatever shows `?admin` is in admin mode, in the app and in tests.

**Non-Goals:**

- Restyling `OpeningHoursEditor` or `AdminKeyDialog` for the store page (D-5).
- Keeping any other query parameter across navigation.

## Decisions

| Id | Decision | Alternatives discarded |
|---|---|---|
| D-1 | **`useAdminMode()`** in `features/businesses/adminMode.ts` reads the router's current location, `useRouterState({ select: (state) => isAdminMode(state.location.searchStr) })`. `Directory` and `StorePage` both use it. `isAdminMode` stays as it is. | Reading `window.location` once, as today: tests with a memory history cannot set it, and the store page would need its own copy of the rule. Router context or a React context: one more piece for a value the address already holds. |
| D-2 | **The two links set the search explicitly**: `adminSearch(adminMode)` returns `{ admin: "" }` in admin mode and `{}` otherwise. The tile's store link and the "Volver al directorio" link pass it as `search`. Going back with the browser needs nothing. `opensStorePage` loses its `adminMode` argument and returns `hasCatalog`. | The `retainSearchParams(['admin'])` search middleware on the root route: it needs a validated search schema on the root, more machinery for two links. `search={(previous) => previous}`: it would also carry any other parameter someone typed. |
| D-3 | **A bare `admin` in the address.** `createAppRouter` sets `stringifySearch` to the default stringifier (`stringifySearchWith(JSON.stringify, JSON.parse)`, as the guide shows) followed by removing the `=` of empty values, so `{ admin: "" }` is written `?admin`, as the spec and today's addresses read. `parseSearch` stays the default. | Accepting `?admin=`: it works, since `isAdminMode` only checks the key, but the address would change from what admins type and bookmark. |
| D-4 | **`useOpeningHoursEditing(business)`** in `features/businesses/useOpeningHoursEditing.ts` moves the editing state out of `BusinessDetailDialog`: `isEditing`, `startEditing`, the edit button ref with its focus return, and the props for `AdminKeyDialog`, `OpeningHoursEditor`, and the saved message. Each dialog keeps its own markup for the row and the button. Closing a dialog resets the state, as the detail dialog does today. | One shared `AdminHoursRow` component: the two rows differ in layout (a two-column grid, and an icon label with indented lines), so it would need options for both. Copying the state into `BusinessInfoDialog`: two copies of the focus and key rules. |
| D-5 | **The store dialog keeps the editor's look.** "Editar con IA" and "Horario actualizado" take the store's colors (`espresso`, `hairline`) in `BusinessInfoDialog`; `OpeningHoursEditor` and `AdminKeyDialog` render as in the directory, gradient border included, since that marks the AI feature everywhere. | Store versions of the editor: a second look to maintain for a screen only the admin sees. |
| D-6 | **The "Horario" row in admin mode.** `BusinessInfoDialog` takes `adminMode` and shows the row whenever it is true, with "Sin horario registrado" when the business has no hours, as the detail dialog does. | Hiding "Editar con IA" when there are no hours: the admin could not add them from the store page. |
| D-7 | **The keyboard.** `BusinessInfoDialog` uses `useVisibleArea` with its scroll container, and the classes of `fix-hours-editor-keyboard` design D-3. | Only in admin mode: the hook costs nothing without a keyboard, and one code path is simpler. |

## Risks / Trade-offs

- **[Existing admin tests read `window.location`]** → `Directory` tests that set `?admin` with `window.history.replaceState` move to `renderWithRouter` with `path: '/?admin'`. The assertions stay; only how the address is set changes.
- **[Catalog businesses lose the detail dialog in admin mode]** → Their hours are edited from the store page only. The detail dialog stays for every other business.
- **[A copied link without `?admin`]** → It opens the visitor's page, by design (proposal, "Out of scope").
- **[The custom stringifier changes every address the router writes]** → Only empty values lose their `=`, and the app writes no other search today. A test covers `{}` and `{ admin: "" }`.
- **[Order of changes]** → If `fix-hours-editor-keyboard` is not archived yet, its requirement is missing from the main spec, and the scenario "Editing with the on-screen keyboard" refers to nothing. Task 1.1 checks it before starting.

## Migration Plan

1. Implement after `fix-hours-editor-keyboard` is archived. Deploy to `dev` with `infra/deploy.sh dev` and check by hand (task 3.1).
2. Rollback: deploy the previous frontend. No data, API, or infrastructure change.
