# Design: Edit opening hours from the store page

## Context

- Admin mode is read once, in `Directory`, with `isAdminMode(window.location.search)` (`features/businesses/adminMode.ts`; archived `edit-opening-hours-with-natural-language`, design D-13). `opensStorePage(business, adminMode)` in `directory.ts` sends every tile to the dialog in admin mode (archived `add-store-page`, Owner decision D).
- The tile's `<Link>`, the "Volver al directorio" `<Link to="/">`, and the "Ver todos los negocios" `<Link to="/">` of a business not found set no search, so the router drops `?admin`. A store page opened from an admin tile is therefore a visitor's page, and so is the directory after "Volver" from a direct visit. Going back with the browser keeps the old address, `?admin` included.
- The router (`@tanstack/react-router` 1.170.46, `router-core` 1.171.39, read in the installed source) parses `?admin` as `{ admin: "" }` and writes it back as `?admin=`. Its `stringifySearch` and `parseSearch` options replace that ("Custom search param serialization" guide, read 2026-12-05). A `<Link>` keeps only the search it is given ("Search params" guide).
- Tests render with a memory history, where `window.location` never changes, so a component that reads `window.location` cannot see a test's `?admin`.
- `BusinessDetailDialog` holds the hours editing state itself: the business being edited, the business waiting for the key, the saved message, and the return of focus to "Editar con IA". It renders `AdminKeyDialog` and `OpeningHoursEditor` in its "Horario" row.
- Under that row, it renders `ClosedTodaySwitch` when `adminMode && business.hasCatalog` (archived `add-store-open-status`, design D-9). The switch holds its own key flow and saving state, and needs only the business and today's date. That design leaves moving it to `BusinessInfoDialog` to this change.
- `BusinessInfoDialog` renders the "Horario" row only when there are hours. `StorePage` takes the business from `useBusinesses`, which the editor's save already refreshes (`useOpeningHoursMutations` invalidates `BUSINESSES_QUERY_KEY`), so the summary and the category list update without new code.
- `fix-hours-editor-keyboard` (archived 2026-12-15) added `useVisibleArea()`, which returns the dialog's style while the keyboard is open and `undefined` otherwise. `BusinessDetailDialog` also holds the effect that scrolls the focused text box into view, and leaves out its WhatsApp area while there is a style.
- In `BusinessDetailDialog` the cover and the title scroll with the rows. In `BusinessInfoDialog` the category, name, and badge stay fixed above the scrolling element, and take about 150 px, or more with a long name.

## Goals / Non-Goals

**Goals:**

- One place for the hours editing state, and one for the keyboard behavior, used by both dialogs, so the two never drift apart.
- The editor and the switch are reachable after every task, not only at the end (Risks).
- Admin mode follows the address: whatever shows `?admin` is in admin mode, in the app and in tests.

**Non-Goals:**

- Restyling `OpeningHoursEditor`, `AdminKeyDialog`, or `ClosedTodaySwitch` for the store page (D-5).
- Keeping any other query parameter across navigation.

## Decisions

| Id | Decision | Alternatives discarded |
|---|---|---|
| D-1 | **`useAdminMode()`** in `features/businesses/adminMode.ts` reads the router's current location, `useRouterState({ select: (state) => isAdminMode(state.location.searchStr) })`. `Directory` and `StorePage` both use it. `isAdminMode` stays as it is. | Reading `window.location` once, as today: tests with a memory history cannot set it, and the store page would need its own copy of the rule. Router context or a React context: one more piece for a value the address already holds. |
| D-2 | **The three links set the search explicitly**: `adminSearch(adminMode)` returns `{ admin: "" }` in admin mode and `{}` otherwise. The tile's store link, the "Volver al directorio" link, and the "Ver todos los negocios" link of a business not found pass it as `search`. Going back with the browser needs nothing. `opensStorePage` loses its `adminMode` argument and returns `hasCatalog`. | The `retainSearchParams(['admin'])` search middleware on the root route: it needs a validated search schema on the root, more machinery for three links. `search={(previous) => previous}`: it would also carry any other parameter someone typed. |
| D-3 | **A bare `admin` in the address.** `createAppRouter` sets `stringifySearch` to the default stringifier (`stringifySearchWith(JSON.stringify, JSON.parse)`, as the guide shows) followed by removing the `=` of empty values, so `{ admin: "" }` is written `?admin`, as the spec and today's addresses read. `parseSearch` stays the default. The stringifier is in `frontend/src/navigation.ts`, so `renderWithRouter` uses it too, and links in tests have the app's addresses. | Accepting `?admin=`: it works, since `isAdminMode` only checks the key, but the address would change from what admins type and bookmark. |
| D-4 | **`useOpeningHoursEditing(business)`** in `features/businesses/useOpeningHoursEditing.ts` moves the editing state out of `BusinessDetailDialog`: `isEditing`, `startEditing`, the edit button ref with its focus return, and the props for `AdminKeyDialog`, `OpeningHoursEditor`, and the saved message. Each dialog keeps its own markup for the row and the button. Closing a dialog resets the state, as the detail dialog does today. | One shared `AdminHoursRow` component: the two rows differ in layout (a two-column grid, and an icon label with indented lines), so it would need options for both. Copying the state into `BusinessInfoDialog`: two copies of the focus and key rules. |
| D-5 | **The store dialog keeps the editor's look.** "Editar con IA" and "Horario actualizado" take the store's colors (`espresso`, `hairline`) in `BusinessInfoDialog`; `OpeningHoursEditor`, `AdminKeyDialog`, and `ClosedTodaySwitch` render as in the directory, the editor's gradient border included, since that marks the AI feature everywhere. | Store versions of the three: a second look to maintain for a screen only the admin sees. |
| D-6 | **The "Horario" row in admin mode.** `BusinessInfoDialog` takes `adminMode` and shows the row whenever it is true, with "Sin horario registrado" when the business has no hours, as the detail dialog does. | Hiding "Editar con IA" when there are no hours: the admin could not add them from the store page. |
| D-7 | **The keyboard.** The scroll effect of `BusinessDetailDialog` moves, with its call to `useVisibleArea`, into `useDialogAboveKeyboard(dialogRef)` in `frontend/src/useVisibleArea.ts`, which returns the style. Both dialogs use it, with the classes of `fix-hours-editor-keyboard` design D-2, and leave out their WhatsApp area while there is a style (its D-4). `BusinessInfoDialog` also renders its title block as the first child of the scrolling element while there is a style, and above it otherwise, so the block does not take the text box's room. The rows keep their place in the tree, so the editor keeps its text and focus. | Copying the effect into `BusinessInfoDialog`: two copies of the same rule. Leaving the title block fixed: on a small phone it leaves less room than the text box needs. Scrolling it always, as in the detail dialog: visitors would see a change. Only in admin mode: the hook costs nothing without a keyboard, and one code path is simpler. |
| D-8 | **`ClosedTodaySwitch` moves as it is.** `BusinessInfoDialog` renders it in admin mode as the last `dd` of the "Horario" row, below a `hairline` border, and takes today's date from the clock `StorePage` already has. `BusinessDetailDialog` drops its branch, which no business can reach once catalog tiles open the store page. The dialog needs no check of `hasCatalog`: only a business with a catalog has a store page. | Keeping it in the detail dialog: no tile with a catalog opens it any more. A switch in the store page's summary: "Admin mode" keeps the page as visitors see it, apart from this dialog. |

## Risks / Trade-offs

- **[Existing tests render `Directory` without a router]** → `useAdminMode` needs one, so the tests of `Directory`, `BusinessDetailDialog`, `OpeningHoursEditor`, and `ClosedTodaySwitch` render it with `renderWithRouter`, in admin mode or not, and those that set `?admin` with `window.history.replaceState` pass it in `path` instead (task 1.1). The assertions stay; only the setup changes.
- **[Catalog businesses lose the detail dialog in admin mode]** → Their hours are edited from the store page only. The detail dialog stays for every other business.
- **[A copied link without `?admin`]** → It opens the visitor's page, by design (proposal, "Out of scope").
- **[The custom stringifier changes every address the router writes]** → Only empty values lose their `=`, and the app writes no other search today. A test covers `{}` and `{ admin: "" }`.
- **[Controls out of reach between commits]** → Catalog tiles open the store page only in task 3.1, after "Información del negocio" has the editor (2.2) and the switch (2.3). Until then the detail dialog keeps both.
- **[The tests of `ClosedTodaySwitch` reach it through the detail dialog]** → They open it from the store page at `/store/{id}?admin` instead (task 2.3). Their assertions stay.
- **[The title block moves in the tree when the keyboard opens]** → Only that block is mounted again, and it holds no state and no focus. A test checks that the text box keeps its text and its focus.

## Migration Plan

1. Deploy to `dev` with `infra/deploy.sh dev` and check by hand (task 4.1).
2. Rollback: deploy the previous frontend. No data, API, or infrastructure change.

## Check in `dev`

Commit `4f4115a` was deployed to `dev` on 2026-12-15. The first run of `infra/deploy.sh dev` stopped at the Pages upload with a `504` from Cloudflare and published nothing; the second run finished.

- **iPhone, by the owner (2026-12-16):** it works well. No problem was found.
- **Desktop, by the agent in headless Chrome (2026-12-15), without the key and without saving:** a catalog tile opens `/store/{id}?admin`, which a reload keeps; "Volver al directorio" and "Ver todos los negocios" lead to `/?admin`; "Información del negocio" has "Editar con IA" and the switch, and the rest of the page has no control; a tile without a catalog opens the detail dialog with "Editar con IA" and no switch; without `?admin` there is no control, and the addresses are as before.
- **Android:** not checked. The owner closed the task with the iPhone check.
