## ADDED Requirements

### Requirement: Store open status
For a business with hours, or closed today, its tile and the "Horario" row of its detail dialog, and the store page of a business with a catalog, SHALL show whether it is open or closed now. It is open inside a range of its hours, unless its `closedOn` is today. "Now" and "today" SHALL be the time and date in Colombia (`America/Bogota`), whatever the device's clock or time zone. A business with neither SHALL show no status.

#### Scenario: Status text
- **GIVEN** a business open Monday to Friday 08:00–12:00 and 14:00–18:00, Saturday 07:00–13:00, and closed on Sunday
- **WHEN** the store page, the detail dialog, and the tile are shown at a time of this table, in Colombia
- **THEN** they show the text of its row, where a range includes its opening time and excludes its closing time

| Now | `closedOn` | Store page and dialog | Tile |
|---|---|---|---|
| Monday 09:00 | `null` | "Abierto · cierra a las 12:00 p. m." | "Abierto" |
| Saturday 08:00 | `null` | "Abierto · cierra a la 1:00 p. m." | "Abierto" |
| Monday 12:00 | `null` | "Cerrado · abre hoy a las 2:00 p. m." | "Cerrado" |
| Monday 19:00 | `null` | "Cerrado · abre mañana a las 8:00 a. m." | "Cerrado" |
| Saturday 14:00 | `null` | "Cerrado · abre el lunes a las 8:00 a. m." | "Cerrado" |
| Sunday 10:00 | `null` | "Cerrado · abre mañana a las 8:00 a. m." | "Cerrado" |
| Monday 09:00 | That Monday | "Cerrado hoy · abre mañana a las 8:00 a. m." | "Cerrado" |
| Monday 19:00 | That Monday | "Cerrado hoy · abre mañana a las 8:00 a. m." | "Cerrado" |
| Monday 09:00 | The Friday before | "Abierto · cierra a las 12:00 p. m." | "Abierto" |

#### Scenario: Closed today expires by itself
- **WHEN** a business's `closedOn` is not today in Colombia
- **THEN** it is ignored, and the status follows the hours

#### Scenario: Only closing
- **WHEN** a business is outside its hours
- **THEN** it is closed, and no mark or action of the admin opens it

#### Scenario: Another time zone
- **WHEN** the device is set to another time zone or to a wrong date
- **THEN** the status is the same as on a device set to Colombia time

#### Scenario: No hours
- **WHEN** a business has no hours and is not closed today
- **THEN** its tile, detail dialog, and store page show no status, and its store page takes orders as usual

#### Scenario: No hours and closed today
- **WHEN** a business has no hours and its `closedOn` is today
- **THEN** it shows "Cerrado hoy" with no next opening, and its store page takes no orders until the next day

#### Scenario: Time passes
- **WHEN** a store page or the directory stays open while a range starts or ends, or while the date changes in Colombia
- **THEN** the status, and what "Store page while closed" allows, change within one minute

#### Scenario: Look
- **WHEN** a status is shown
- **THEN** an open status has a green dot before its text and a closed one a gray dot, the dot is hidden from assistive technology, and the text alone says the status

#### Scenario: Businesses without a catalog
- **WHEN** a business with `hasCatalog` `false` has hours
- **THEN** its tile and detail dialog show its status as for any business, and nothing else changes for it: it has no store page and no "Recibir pedidos hoy" switch

### Requirement: Store page while closed
While a business is closed, as defined by "Store open status", its store page SHALL keep showing the catalog and the order, but SHALL NOT let products be added or the order be sent. The rest of the page SHALL work as usual.

#### Scenario: Adding
- **WHEN** the store is closed
- **THEN** every "+" of the catalog and of the order is disabled, and keeps its accessible name

#### Scenario: An order already built
- **WHEN** the store closes, or is closed when the user comes back, with an order of two lines
- **THEN** the order keeps its two lines, its "−", remove buttons, and "Vaciar" still work, and the bar at the bottom still opens it

#### Scenario: Sending
- **WHEN** the order panel is shown while the store is closed and the order has units
- **THEN** "Enviar pedido por WhatsApp" is disabled, and above it the panel shows "La tienda está cerrada. Podrás enviar tu pedido cuando abra."

#### Scenario: Contact
- **WHEN** the store is closed and the business has a valid WhatsApp number
- **THEN** "Escribir por WhatsApp" in "Información del negocio" works as usual

#### Scenario: Opening again
- **WHEN** the store opens while the page is shown
- **THEN** within one minute every "+" and "Enviar pedido por WhatsApp" work again, and the notice is gone

## MODIFIED Requirements

### Requirement: Business list API
The API SHALL expose `GET /businesses`, with no parameters and no authentication, and return every active business in one JSON response. Each business SHALL have exactly these fields: `id`, `name`, `category`, `locationSummary`, `hasPhysicalStore`, `whatsappNumber`, `websiteUrl`, `openingHours`, `mapsUrl`, `description`, `instagramUrl`, `hasCatalog`, and `closedOn`.

#### Scenario: Active businesses are returned in one request (001 AC-1.1)
- **WHEN** a client calls `GET /businesses`
- **THEN** the response is `200` with a body of the form `{ "businesses": [ { "id": "0b9f6c1e-6d0a-4c43-9f43-3a6c1d2e8a10", "name": "Panadería La Esquina", "category": "Panadería", "locationSummary": "Centro Comercial Plaza, local 12", "hasPhysicalStore": true, "whatsappNumber": "573001234567", "websiteUrl": "https://example.com/panaderia", "openingHours": [ { "dayOfWeek": 1, "opens": "07:00", "closes": "19:00" } ], "mapsUrl": "https://www.google.com/maps/search/?api=1&query=Panader%C3%ADa%20La%20Esquina&query_place_id=EXAMPLE_PLACE_ID", "description": "Pan artesanal y tortas por encargo.", "instagramUrl": "https://www.instagram.com/example.panaderia/", "hasCatalog": false, "closedOn": null } ] }`
- **AND** it contains every active business

#### Scenario: Inactive businesses are never returned (001 AC-1.2)
- **WHEN** a business is marked as inactive
- **THEN** it does not appear in the response

#### Scenario: No active businesses
- **WHEN** there are no active businesses
- **THEN** the response is `200` with `{ "businesses": [] }`

#### Scenario: No other attributes are returned (001 AC-2.4)
- **WHEN** a client reads a business from the response
- **THEN** it has only the thirteen fields of this requirement, and no active flag, creation time, private field of the business-import spec, or other attribute

#### Scenario: A business with a published catalog
- **WHEN** an active business has a published catalog, as defined by "Public catalog" of the business-catalog spec
- **THEN** its `hasCatalog` is `true`

#### Scenario: A business without a published catalog
- **WHEN** an active business has never published a catalog, even if it has an open draft
- **THEN** its `hasCatalog` is `false`, and `GET /businesses/{id}/catalog` returns `{ "currency": null, "products": [] }` for it

#### Scenario: Closed for a day
- **WHEN** a business was last closed through "Closed today update" of the business-editing spec on 2026-12-06
- **THEN** its `closedOn` is `"2026-12-06"`, on that date and after it, until it is closed on another day or reopened

#### Scenario: Never closed
- **WHEN** a business has never been closed for a day, or was reopened
- **THEN** its `closedOn` is `null`

#### Scenario: Server failure (001 AC-6.4, 002 EC-1)
- **WHEN** the API cannot read the businesses
- **THEN** the response is `500` with `{ "error": "internal_error" }` and no stack trace or database message
- **AND** the details are written only to the logs

### Requirement: Business tile
The system SHALL display each business as a tile with a cover in the category color and icon, the business name, and a line with its category and location summary. The tile SHALL NOT display any other business attribute, apart from the store type badge, the catalog label, the open status, and the WhatsApp button.

#### Scenario: Tile content (003 AC-5.1, 001 AC-2.1)
- **WHEN** a business is listed
- **THEN** its tile shows the cover, the name, the category, and the location summary

#### Scenario: No other attributes (003 AC-5.8, 001 AC-2.4)
- **WHEN** a tile is shown
- **THEN** it shows no attribute beyond the name, category, location summary, store type, catalog label, open status, and WhatsApp button

#### Scenario: Long text (003 AC-5.5, 003 EC-5, 001 EC-4)
- **WHEN** a name or a category and location line is too long for the tile
- **THEN** it is shortened to one line with an ellipsis, the layout does not break, and the full text is available in the detail dialog or on the store page

#### Scenario: Opening the dialog (003 AC-5.6)
- **WHEN** the user activates any part of the tile of a business with `hasCatalog` `false` other than the WhatsApp button
- **THEN** the detail dialog for that business opens

#### Scenario: Opening the store page
- **WHEN** the user activates any part of the tile of a business with `hasCatalog` `true` other than the WhatsApp button, outside admin mode
- **THEN** the store page of that business opens, as defined by "Store page address"

#### Scenario: A tile is a link to its store page
- **WHEN** a business has `hasCatalog` `true`, outside admin mode
- **THEN** its tile is a link to `/store/{id}`, so it can be opened in a new tab or copied like any link

#### Scenario: Catalog label
- **WHEN** a business has `hasCatalog` `true`
- **THEN** its tile cover shows the label "Catálogo" in ink on a light pill, like the store type badge, in admin mode as well

#### Scenario: Open status
- **WHEN** a business has a status, as defined by "Store open status"
- **THEN** its tile shows "Abierto" or "Cerrado" with its dot, in admin mode as well: inside the "Catálogo" pill on a tile with a catalog, and in a light pill of its own, in the same place, on a tile without one
- **AND** a closed business's tile opens the same as an open one

#### Scenario: Admin mode
- **WHEN** the directory is in admin mode
- **THEN** every tile opens the detail dialog, whether or not its business has a catalog, so opening hours can still be edited

#### Scenario: Keyboard (003 AC-5.7)
- **WHEN** the user moves through the page with the keyboard
- **THEN** the tile can be reached and opened, with the accessible name "Ver catálogo de {nombre}" when it opens a store page, and "Ver detalles de {nombre}" when it opens the dialog

### Requirement: Store page business summary
The store page SHALL show a summary of the business: its category and store type, its location summary, its status as defined by "Store open status", today's hours, its description limited to three lines with "Más" and "Menos", and the button "Información del negocio". A field without data SHALL be left out. "Today" SHALL be the date in Colombia.

#### Scenario: Summary content
- **WHEN** the store page of a "Panadería" with a physical store, a location summary, hours, and a description is shown
- **THEN** the summary shows "Panadería · En tienda", the location summary, the status, the hours of today, the description, and "Información del negocio"

#### Scenario: Hours of today
- **WHEN** the business opens from 08:00 to 14:00 on the current day of the week in Colombia
- **THEN** the summary shows "Hoy · 8:00 a. m. – 2:00 p. m.", with the format of "Opening hours display"

#### Scenario: Closed today
- **WHEN** the business has hours, but none on the current day of the week in Colombia
- **THEN** the summary shows "Hoy · Cerrado"

#### Scenario: Closed for the day by the admin
- **WHEN** the business's `closedOn` is today, as defined by "Store open status"
- **THEN** the hours of today read "Hoy · Cerrado", in the summary and wherever the store page repeats them

#### Scenario: A long description
- **WHEN** the description needs more than three lines
- **THEN** it shows three lines and "Más", "Más" shows it whole with its line breaks and turns into "Menos", and a description that fits shows neither

#### Scenario: Missing fields
- **WHEN** a business has no description, no hours, or no status
- **THEN** the summary shows no line and no text for that field

### Requirement: Detail dialog hours and website rows
Below "Ubicación", the detail dialog SHALL display a "Horario" row when the business has opening hours, then a "Página web" row when it has a website, and then an "Instagram" row when it has an Instagram link. A row without data SHALL NOT be displayed, except the "Horario" row in admin mode. When the business has a status, as defined by "Store open status", the "Horario" row SHALL show its full status line above the hours.

#### Scenario: Opening hours row
- **WHEN** the business has opening hours
- **THEN** the dialog shows a "Horario" row below "Ubicación", as defined in "Opening hours display"

#### Scenario: Status in the hours row
- **WHEN** the dialog of a business with a status shows the "Horario" row
- **THEN** the row shows the status line of "Store open status", such as "Abierto · cierra a las 6:00 p. m.", with its dot, above the hours, and after "Editar con IA" in admin mode

#### Scenario: No status in the hours row
- **WHEN** the business has no status, or the dialog shows no "Horario" row
- **THEN** the dialog shows no status line

#### Scenario: Website row
- **WHEN** the business has a website
- **THEN** the dialog shows a "Página web" row after "Ubicación" and "Horario", with the link defined in "Website link"

#### Scenario: Instagram row
- **WHEN** the business has an Instagram link
- **THEN** the dialog shows an "Instagram" row after the other rows, with the link defined in "Instagram link"

#### Scenario: No hours or no website
- **WHEN** `openingHours` is `[]` or `websiteUrl` is `null`, outside admin mode
- **THEN** the dialog does not show that row, and shows no text in its place

#### Scenario: No Instagram
- **WHEN** `instagramUrl` is `null`
- **THEN** the dialog does not show the "Instagram" row, and shows no text in its place

#### Scenario: No hours in admin mode
- **WHEN** `openingHours` is `[]` in admin mode
- **THEN** the dialog shows the "Horario" row with "Sin horario registrado" and the "Editar con IA" button
