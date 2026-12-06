# Proposal: Edit opening hours from the store page

## Why

`add-store-page` kept every tile on the detail dialog in admin mode, so hours could still be edited (its Owner decision D). In the check in `dev` (2026-12-05) the owner found that this hides the store page from the admin: with `?admin`, a business with a catalog can no longer be opened as visitors see it. The owner wants admin mode to open the store page like any visitor, with the hours editor in its "Información del negocio" dialog.

## What Changes

- **A catalog tile opens the store page in admin mode too.** Tiles of businesses without a catalog keep opening the detail dialog, with its editor, as today.
- **"Información del negocio" holds the hours editor in admin mode.** The "Horario" row gets the same "Editar con IA" button, key dialog, edit panel, and "Horario actualizado" message as the detail dialog, with the same rules (business-editing spec). In admin mode the row is shown even when the business has no hours, with "Sin horario registrado", so hours can be added.
- **The store page shows the new hours after a save.** The list is loaded again, as it is today, so the summary's "Hoy · …", the category list, and the dialog show the new week.
- **`?admin` survives the way to the store page and back.** A tile opened in admin mode leads to `/store/{id}?admin`; "Volver al directorio" after opening that address directly leads to `/?admin`; reloading either keeps admin mode. Outside admin mode, addresses do not change.
- **The keyboard does not cover the editor in the store's dialog.** It behaves as `fix-hours-editor-keyboard` defines for the detail dialog.
- **Owner decision (2026-12-05):** this replaces Owner decision D of `add-store-page`.

Visitors see no change.

## Out of scope

- Editing anything else from the store page: catalogs, prices, the description, or other business fields.
- Admin controls anywhere else on the store page: the summary, header, catalog, and order stay as visitors see them, and the admin can build and send an order like a visitor.
- A way to enter admin mode other than `?admin`, and keeping admin mode on addresses opened without it.
- Keeping the search text or category in the address (still a deliberate exclusion).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `directory`: "Business tile" (in admin mode a catalog tile opens the store page), "Business detail dialog" (opens only for businesses without a catalog), "Store page address" (`?admin` is kept), "Leaving the store page" (`?admin` is kept on the way back), and "Store page information dialog" (the hours row and the editor in admin mode).
- `business-editing`: "Admin mode" (it also changes the store page's information dialog, and is kept while moving between the directory and a store page).

## Impact

- **Frontend only.** The tile's link and "Volver al directorio" keep `?admin`. The store page reads admin mode as the directory does. The admin controls of the detail dialog's "Horario" row move into a piece both dialogs use. `BusinessInfoDialog` uses it and `useVisibleArea`.
- **Depends on `fix-hours-editor-keyboard`,** which must be implemented and archived first, since this change reuses its hook and its requirement.
- **No backend, API, infrastructure, or dependency change.**
