# Tasks: Edit opening hours from the store page

These tasks start only after the owner approves the whole change in chat and the approval is recorded in `.openspec.yaml`, and after `fix-hours-editor-keyboard` is archived.

**How to work each task:**

- Write the tests first, and confirm they fail for the right reason before writing the code.
- A task that adds or changes behavior ends with `pnpm -r lint`, `pnpm -r typecheck`, `pnpm -r test`, and `pnpm spec:validate` passing. Then the agent stops and reports, and the human commits.
- A component that reads the route or renders a router `<Link>` is tested inside `frontend/test/renderWithRouter.tsx`, with `path: '/?admin'` for admin mode. A test that goes from the directory to a store page and back renders `App` with a memory history.
- No test calls the real API. Existing tests pass unchanged, apart from how they set `?admin` (design, "Risks / Trade-offs").

## 1. Admin mode in the address

- [ ] 1.1 Add `useAdminMode()` and `adminSearch(adminMode)` to `frontend/src/features/businesses/adminMode.ts`, make `Directory` use the hook, and set the router's `stringifySearch` in `frontend/src/router.tsx` (business-editing spec, "Admin mode"; design D-1, D-2, D-3).
  - First, confirm that `openspec/specs/business-editing/spec.md` has "Editing dialogs and the on-screen keyboard", that is, that `fix-hours-editor-keyboard` is archived. Stop and report if it is not.
  - Tests first:
    - `frontend/test/features/businesses/adminMode.test.ts`: `useAdminMode` is true at `/?admin` and `/store/{id}?admin`, false without the parameter, and follows a navigation; `adminSearch` returns `{ admin: "" }` and `{}`;
    - `frontend/test/router.test.tsx`: navigating with `search: { admin: "" }` gives the address `?admin`, with no `=`, and with `{}` no `?`; `?admin` read on load survives a reload of the same address;
    - `frontend/test/features/businesses/Directory.test.tsx`: the admin tests set the address with `renderWithRouter(…, { path: '/?admin' })` instead of `window.history.replaceState`, with their assertions unchanged.
  - Verify: the tests pass, and the existing admin tests pass with only that setup changed.

## 2. The way to the store page and back

- [ ] 2.1 Make a catalog tile open the store page in admin mode too, keeping `?admin` on the tile's link and on "Volver al directorio" (directory spec, "Business tile", "Business detail dialog", "Store page address", and "Leaving the store page"; design D-2).
  - Tests first:
    - `frontend/test/features/businesses/directoryFilters.test.ts`: `opensStorePage` is `hasCatalog`;
    - `frontend/test/features/businesses/BusinessTile.test.tsx`: in admin mode a catalog tile is a link to `/store/{id}?admin` named "Ver catálogo de {nombre}", and a tile without a catalog is the "Ver detalles de {nombre}" button; outside admin mode the link has no search;
    - `frontend/test/features/businesses/Directory.test.tsx`: in admin mode a catalog tile navigates and opens no dialog, and a tile without a catalog opens the dialog with "Editar con IA";
    - `frontend/test/App.test.tsx`: from `/?admin`, a tile leads to `/store/{id}?admin`, going back returns to `/?admin` with the same search, category, and tile focus; "Volver al directorio" after opening `/store/{id}?admin` directly leads to `/?admin` with the directory in admin mode; without `?admin`, every address stays as today.
  - Verify: the tests pass, and every existing tile, directory, and App test passes.

## 3. The editor in "Información del negocio"

- [ ] 3.1 Move the editing state of `BusinessDetailDialog` into `useOpeningHoursEditing(business)` in `frontend/src/features/businesses/useOpeningHoursEditing.ts`, with no change of behavior (design D-4).
  - Tests first: none new. The existing tests of `BusinessDetailDialog.test.tsx` and `OpeningHoursEditor.test.tsx` cover the flow, the key dialog, the saved message, and the focus return, and must pass unchanged.
  - Verify: the existing tests pass unchanged, and `BusinessDetailDialog.tsx` keeps only its markup and the dialog's own state.

- [ ] 3.2 Show the "Horario" row with the editor in `BusinessInfoDialog` in admin mode, pass `adminMode` from `StorePage`, and use `useVisibleArea` in the dialog (directory spec, "Store page information dialog"; business-editing spec, "Admin mode"; design D-5, D-6, D-7).
  - Tests first:
    - `frontend/test/features/store/BusinessInfoDialog.test.tsx`: outside admin mode the dialog is unchanged and has no "Editar con IA"; in admin mode the "Horario" row shows "Editar con IA", with "Sin horario registrado" when the business has no hours; with no key kept, "Editar con IA" opens "Clave de administrador" over the dialog; with a key, it opens the panel with the text box focused; "Cancelar" closes the panel and returns focus to "Editar con IA"; a save shows "Horario actualizado"; closing the dialog closes the panel and stores nothing; with a stubbed `visualViewport` and the keyboard open, the dialog gets the variables of `useVisibleArea`;
    - `frontend/test/features/store/StorePage.test.tsx`: in admin mode, after a save, the summary's "Hoy · …" shows the new hours once the list is loaded again; outside admin mode no admin control is rendered anywhere on the page.
  - Verify: the tests pass, and every existing store page test passes.

## 4. Check in `dev`

- [ ] 4.1 Deploy to `dev` with `infra/deploy.sh dev` and check by hand on an iPhone with Chrome and Safari, on Android with Chrome, and on desktop:
  - with `?admin`, a catalog tile opens its store page with `?admin` in the address; back and "Volver al directorio" return to the directory in admin mode; reloading the store page keeps admin mode;
  - a tile without a catalog still opens the detail dialog with "Editar con IA";
  - in "Información del negocio", "Editar con IA" asks for the key once per tab, the panel opens above the keyboard on a phone, and a saved change shows "Horario actualizado" and the new hours in the dialog, the summary, and over the category list;
  - without `?admin`, no admin control appears on any screen, and the addresses are as before.
  - Verify: the results are written under "Check in dev" in `design.md`, with any problem fixed in the task it belongs to before this one is ticked.

## Workflow follow-up

- When the owner says so, archive with `pnpm exec openspec archive edit-hours-on-store-page --yes`, run `pnpm spec:validate`, and commit it as `[edit-hours-on-store-page] Archive change`, the last commit of the pull request.
