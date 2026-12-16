# Proposal: Open and closed stores

## Why

Some businesses sell only on certain days, or only while they have something to sell: bread, desserts, eggs. Today a store page takes orders at any hour, so a resident can send an order to a business that is closed, and a business cannot stop orders on a day it has nothing left. Delivery apps solve this with a status computed from the opening hours, plus a manual pause that expires by itself so a store never stays closed by mistake. The owner wants the same (answers of 2026-12-06).

## What Changes

- **A status for each business with hours, computed in Colombia time** (`America/Bogota`, whatever the device's clock or time zone):
  - inside a range of its hours, the store is open, "Abierto · cierra a las {hora}";
  - outside its hours, it is closed, "Cerrado · abre {cuándo}", with the next opening: later today, tomorrow, or a day of the week;
  - a business without hours shows no status, and orders work as today.
- **Closing for the day, set by the team in admin mode.** It closes the store for the rest of the day even inside its hours ("Cerrado hoy · abre {cuándo}"). It expires by itself at the end of the day in Colombia, and can be undone the same day. Nothing opens a store outside its hours.
- **A closed store keeps its catalog visible but takes no orders.** Every "+" is disabled; an order already built is kept, its lines can still be reduced or removed, and "Enviar pedido por WhatsApp" is disabled under the notice "La tienda está cerrada. Podrás enviar tu pedido cuando abra." The "Escribir por WhatsApp" contact button stays. The status is checked again every minute, so a page left open follows the store opening or closing.
- **Indicators.** The store page shows the status in its summary, with a green dot when open. Every tile in the directory shows "Abierto" with a green dot or "Cerrado": inside the "Catálogo" pill on a catalog tile, and in a pill of its own in the same place on the others. The directory's detail dialog shows the full status in its "Horario" row, above the hours. When the store is closed for the day, the hours of today read "Hoy · Cerrado".
- **Hours of today in Colombia time.** "Hoy · …" now uses the day in Colombia too, so it always agrees with the status (archived `add-store-page`, design risk "The hours of today use the device's clock").
- **Admin control: a switch.** In admin mode, the detail dialog of a business with a catalog, where the hours are edited today, gets a switch "Recibir pedidos hoy" under "Horario", with the hint "Según el horario" when on and "Cerrada por hoy" when off. Turning it stores the change at once, with the admin key, as the hours editor does.
- **API.** `GET /businesses` adds `closedOn`: the date the business was last closed for the day, or `null`. A new editing route, `PUT /businesses/{id}/closed-today`, sets or clears it. A migration adds one nullable column.
- **Owner answers (2026-12-06):** the mark expires by itself; businesses without hours keep taking orders; tiles show the status; no "Cierra pronto"; the team sets it in admin mode; Colombia time. The owner first asked for "Abrir hoy" outside the hours too, then chose to keep only closing for the day to keep the change small, with a switch as the control, and asked for this change to be independent of the other open changes.
- **Owner answers (2026-12-08), after the check in `dev`:** businesses without a catalog show the status too, on their tile and in the detail dialog; for them it only informs, since they take no orders through the site. The switch stays for businesses with a catalog. The WhatsApp contact keeps working while a store is closed.

## Out of scope

- **Opening outside the hours** ("Abrir hoy"), with or without a closing time, and a per-business setting "abre solo cuando se activa" for businesses that sell on unpredictable days. Either can come later in its own change, on top of the same Colombia date and status function.
- A "Cierra pronto" notice, and an "Abiertos ahora" filter in the directory.
- Closing a business without a catalog for the day: the switch is about orders (owner, 2026-12-08).
- Disabling the WhatsApp contact while a store is closed: reviewed after the check in `dev` and kept as it is (owner, 2026-12-08).
- Closing for more than one day ("cerrado hasta el lunes"), special hours by date, and scheduled orders.
- Businesses changing their own status: business owner accounts stay excluded (directory spec, "Deliberate exclusions").
- Stock, "Agotado", and drops: they stay excluded in the business-catalog spec, as a later change.
- Ranges that cross midnight: still excluded by "Opening hours validity".

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `directory`: "Business list API" (adds `closedOn`), "Business tile" (the status on every tile), "Store page business summary" (the status, and the hours of today in Colombia time), "Detail dialog hours and website rows" (the status line in the "Horario" row), and two new requirements, "Store open status" and "Store page while closed".
- `business-editing`: two new requirements, "Closed today update" (the route) and "Closed today control" (the switch).
- `infrastructure`: "Backend deployment" (the new route in the table of routes and in the cross-origin check).

## Impact

- **Backend:** migration `010`, the list query, the business domain, `businessService`, a new handler and service for the route, and `app.ts`. `infra/template.yaml` adds the route.
- **Frontend:** a pure module for the status, a clock for a given time zone and its hook that ticks every minute (the zone, `America/Bogota`, in one constant), the store summary, the quantity controls, the order panel, the tile, `BusinessDetailDialog` (the status line, and in admin mode a new switch component), `strings.ts`, and the API types.
- **Independent of `fix-hours-editor-keyboard` and `edit-hours-on-store-page`.** Its deltas start from `openspec/specs/` on `main`, and it can be implemented and archived before or after them. It shares one requirement with `edit-hours-on-store-page`, "Business tile": whichever of the two is archived second must base its version of that block on the other's. If `edit-hours-on-store-page` is archived second, it also moves the switch with the hours editor to the store page's "Información del negocio" (design, "Risks / Trade-offs").
- No new dependency. Colombia time uses `Intl.DateTimeFormat`, built into browsers and Node.js.
