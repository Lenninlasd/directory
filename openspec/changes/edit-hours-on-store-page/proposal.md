# Proposal: Edit opening hours from the store page

## Why

`add-store-page` kept every tile on the detail dialog in admin mode, so hours could still be edited (its Owner decision D). In the check in `dev` (2026-12-05) the owner found that this hides the store page from the admin: with `?admin`, a business with a catalog can no longer be opened as visitors see it. The owner wants admin mode to open the store page like any visitor, with the hours editor in its "Información del negocio" dialog.

Since then, `add-store-open-status` added the "Recibir pedidos hoy" switch to the detail dialog, only for businesses with a catalog. Those are the tiles that stop opening that dialog, so the switch has to move with the editor, as that change planned.

## What Changes

- **A catalog tile opens the store page in admin mode too.** Tiles of businesses without a catalog keep opening the detail dialog, with its editor, as today.
- **"Información del negocio" holds the hours editor in admin mode.** The "Horario" row gets the same "Editar con IA" button, key dialog, edit panel, and "Horario actualizado" message as the detail dialog, with the same rules (business-editing spec). In admin mode the row is shown even when the business has no hours, with "Sin horario registrado", so hours can be added.
- **The "Recibir pedidos hoy" switch moves to "Información del negocio".** It is shown there in admin mode, under the "Horario" row, and works as today. The detail dialog no longer has it, since it opens only for businesses without a catalog, which have no switch.
- **The store page shows the new hours after a save.** The list is loaded again, as it is today, so the summary's "Hoy · …", the category list, and the dialog show the new week.
- **`?admin` survives the way to the store page and back.** A tile opened in admin mode leads to `/store/{id}?admin`; "Volver al directorio" after opening that address directly leads to `/?admin`, and so does "Ver todos los negocios" when the business is not found; reloading either keeps admin mode. Outside admin mode, addresses do not change.
- **The keyboard does not cover the editor in the store's dialog.** It behaves as `fix-hours-editor-keyboard` defines for the detail dialog: it rests on the keyboard, keeps the text box in view, and hides its WhatsApp area until the keyboard closes.
- **Owner decision (2026-12-05):** this replaces Owner decision D of `add-store-page`.
- **Owner decision (2026-12-15):** the switch moves to "Información del negocio" in this change.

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

- `directory`: "Business tile" (in admin mode a catalog tile opens the store page), "Business detail dialog" (opens only for businesses without a catalog), "Store page address" (`?admin` is kept), "Leaving the store page" (`?admin` is kept on the way back), "Store page states" (`?admin` is kept on the link of a business not found), and "Store page information dialog" (the hours row, the editor, and the switch in admin mode, and the on-screen keyboard).
- `business-editing`: "Admin mode" (it also changes the store page's information dialog, and is kept while moving between the directory and a store page) and "Closed today control" (the switch is shown in "Información del negocio").

## Impact

- **Frontend only.** The tile's link, "Volver al directorio", and "Ver todos los negocios" keep `?admin`. The store page reads admin mode as the directory does. The admin controls of the detail dialog's "Horario" row move into a piece both dialogs use. `BusinessInfoDialog` uses it, the keyboard behavior of the detail dialog, and `ClosedTodaySwitch`, which leaves the detail dialog.
- **Builds on `fix-hours-editor-keyboard` and `add-store-open-status`,** both archived: it reuses the hook and the requirement of the first, and moves the switch of the second.
- **No backend, API, infrastructure, or dependency change.**
