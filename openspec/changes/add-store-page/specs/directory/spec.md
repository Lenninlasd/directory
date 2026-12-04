# Spec Delta

## MODIFIED Requirements

### Requirement: Business list API
The API SHALL expose `GET /businesses`, with no parameters and no authentication, and return every active business in one JSON response. Each business SHALL have exactly these fields: `id`, `name`, `category`, `locationSummary`, `hasPhysicalStore`, `whatsappNumber`, `websiteUrl`, `openingHours`, `mapsUrl`, `description`, `instagramUrl`, and `hasCatalog`.

#### Scenario: Active businesses are returned in one request (001 AC-1.1)
- **WHEN** a client calls `GET /businesses`
- **THEN** the response is `200` with a body of the form `{ "businesses": [ { "id": "0b9f6c1e-6d0a-4c43-9f43-3a6c1d2e8a10", "name": "Panadería La Esquina", "category": "Panadería", "locationSummary": "Centro Comercial Plaza, local 12", "hasPhysicalStore": true, "whatsappNumber": "573001234567", "websiteUrl": "https://example.com/panaderia", "openingHours": [ { "dayOfWeek": 1, "opens": "07:00", "closes": "19:00" } ], "mapsUrl": "https://www.google.com/maps/search/?api=1&query=Panader%C3%ADa%20La%20Esquina&query_place_id=EXAMPLE_PLACE_ID", "description": "Pan artesanal y tortas por encargo.", "instagramUrl": "https://www.instagram.com/example.panaderia/", "hasCatalog": false } ] }`
- **AND** it contains every active business

#### Scenario: Inactive businesses are never returned (001 AC-1.2)
- **WHEN** a business is marked as inactive
- **THEN** it does not appear in the response

#### Scenario: No active businesses
- **WHEN** there are no active businesses
- **THEN** the response is `200` with `{ "businesses": [] }`

#### Scenario: No other attributes are returned (001 AC-2.4)
- **WHEN** a client reads a business from the response
- **THEN** it has only the twelve fields of this requirement, and no active flag, creation time, private field of the business-import spec, or other attribute

#### Scenario: A business with a published catalog
- **WHEN** an active business has a published catalog, as defined by "Public catalog" of the business-catalog spec
- **THEN** its `hasCatalog` is `true`

#### Scenario: A business without a published catalog
- **WHEN** an active business has never published a catalog, even if it has an open draft
- **THEN** its `hasCatalog` is `false`, and `GET /businesses/{id}/catalog` returns `{ "currency": null, "products": [] }` for it

#### Scenario: Server failure (001 AC-6.4, 002 EC-1)
- **WHEN** the API cannot read the businesses
- **THEN** the response is `500` with `{ "error": "internal_error" }` and no stack trace or database message
- **AND** the details are written only to the logs

### Requirement: Business tile
The system SHALL display each business as a tile with a cover in the category color and icon, the business name, and a line with its category and location summary. The tile SHALL NOT display any other business attribute, apart from the store type badge, the catalog label, and the WhatsApp button.

#### Scenario: Tile content (003 AC-5.1, 001 AC-2.1)
- **WHEN** a business is listed
- **THEN** its tile shows the cover, the name, the category, and the location summary

#### Scenario: No other attributes (003 AC-5.8, 001 AC-2.4)
- **WHEN** a tile is shown
- **THEN** it shows no attribute beyond the name, category, location summary, store type, catalog label, and WhatsApp button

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

#### Scenario: Admin mode
- **WHEN** the directory is in admin mode
- **THEN** every tile opens the detail dialog, whether or not its business has a catalog, so opening hours can still be edited

#### Scenario: Keyboard (003 AC-5.7)
- **WHEN** the user moves through the page with the keyboard
- **THEN** the tile can be reached and opened, with the accessible name "Ver catálogo de {nombre}" when it opens a store page, and "Ver detalles de {nombre}" when it opens the dialog

### Requirement: Business detail dialog
When the user opens the tile of a business with `hasCatalog` `false`, or any tile in admin mode, the system SHALL display a modal dialog with a short cover in the category color and icon, the full business name as its title, the category, the store type badge, the "Business description", a "Ubicación" row with the full location summary and its "Maps link", and the rows of "Detail dialog hours and website rows". It SHALL NOT display any other business attribute. In admin mode it SHALL also display the controls of the business-editing spec.

#### Scenario: Dialog content (003 AC-8.1, 003 AC-8.3)
- **WHEN** the user opens a tile that opens the dialog
- **THEN** the dialog shows the cover, name, category, badge, and full location of that business, plus its description, Maps link, hours, website, and Instagram when it has them, and nothing else about it

#### Scenario: Admin mode controls
- **WHEN** the dialog is open in admin mode
- **THEN** it also shows the "Editar con IA" button in the "Horario" row and, while editing, the panel of "Opening hours edit flow" in the business-editing spec

#### Scenario: WhatsApp button in the dialog (003 AC-8.2)
- **WHEN** the business has a valid WhatsApp number
- **THEN** the dialog shows a main button with the WhatsApp glyph and the text "Escribir por WhatsApp", whose accessible name equals that text

#### Scenario: No WhatsApp number (003 AC-8.2, 003 EC-6)
- **WHEN** the business has no valid WhatsApp number
- **THEN** the dialog shows "Este negocio no tiene WhatsApp registrado" in place of the button

#### Scenario: Sheet or centered (003 AC-8.4)
- **WHEN** the dialog opens on a phone
- **THEN** it appears as a sheet anchored to the bottom of the screen, and on wider screens it appears centered

#### Scenario: A 320 px wide screen (003 AC-8.5)
- **WHEN** the dialog opens on a 320 px wide screen
- **THEN** the location row and the WhatsApp button are visible without scrolling

#### Scenario: Closing (003 AC-8.6)
- **WHEN** the user activates the "Cerrar" button, presses Escape, or taps outside the dialog
- **THEN** the dialog closes

#### Scenario: After closing (003 AC-8.7, 003 EC-9)
- **WHEN** the dialog closes in any way
- **THEN** the screen is exactly as before, with no overlay left behind, and keyboard focus is on the tile that opened it

#### Scenario: While open (003 AC-8.8)
- **WHEN** the dialog is open
- **THEN** keyboard focus stays inside it and the page behind it does not scroll

#### Scenario: Page address (003 AC-8.9)
- **WHEN** the dialog opens or closes
- **THEN** the page URL does not change

#### Scenario: The open business disappears (003 plan section 4)
- **WHEN** the list is loaded again and no longer contains the business shown in the dialog
- **THEN** the dialog closes

### Requirement: WhatsApp contact
While a business has a valid WhatsApp number, the system SHALL offer a WhatsApp contact button on its tile, in its dialog, and in the information dialog of its store page. Activating it SHALL open a WhatsApp conversation with that number and the prefilled greeting "Hola, te encontré en el directorio de Alameda del Río", which does not include the business name. The order buttons of the store page SHALL open a conversation with the same number and the order message of "Store page order message" in place of the greeting.

#### Scenario: Starting a conversation (001 AC-4.1)
- **WHEN** the user activates a WhatsApp contact button
- **THEN** WhatsApp opens a conversation addressed to that business's number with the greeting prefilled
- **AND** the directory or the store page stays open where the user left it

#### Scenario: WhatsApp is not installed (001 AC-4.2)
- **WHEN** the user's device has no WhatsApp app
- **THEN** the user can continue the conversation through WhatsApp's web experience

#### Scenario: Button on the tile (003 AC-5.3, 001 AC-2.2)
- **WHEN** a business has a valid number
- **THEN** its tile cover shows a WhatsApp button with the accessible name "Contactar a {nombre} por WhatsApp"

#### Scenario: No valid number on the tile (003 AC-5.4, 001 AC-2.3, 003 EC-6)
- **WHEN** a business has no valid number
- **THEN** its tile shows no WhatsApp button and no text about it, and the rest of the tile is shown

#### Scenario: Official glyph (003 AC-5.3, 003 plan D-10)
- **WHEN** a WhatsApp contact button is shown
- **THEN** it uses the official white WhatsApp glyph, unmodified, on the WhatsApp green of the design tokens
- **AND** the glyph never replaces the word "WhatsApp" in a text

#### Scenario: Order buttons
- **WHEN** "Enviar pedido por WhatsApp" is shown on the store page
- **THEN** it is a dark brown button of the store page's look with that text and no glyph, and it opens the business's number as a contact button does

### Requirement: Interface text
All interface text SHALL be in Spanish, with the exact wording of the table in the first scenario. Everything else (specs, code, and API field names) is in English. Admin mode text is defined in the business-editing spec.

#### Scenario: Wording table (001 section 3, 003 section 6)
- **WHEN** the directory shows a text for one of the places in this table
- **THEN** it is exactly the text of that row, with the same wording and characters

| Where | Text |
|---|---|
| Header title | "Negocios en Alameda del Río" |
| Loading | "Cargando…" |
| Load error and its button | "No pudimos cargar los negocios. Inténtalo de nuevo." / "Reintentar" |
| No businesses at all | "Aún no hay negocios disponibles" |
| Search field placeholder | "Buscar negocios o categorías" |
| Search field accessible name | "Buscar negocios" |
| Search clear button accessible name | "Borrar búsqueda" |
| Category filter accessible name | "Categorías" |
| "All categories" option | "Todos" |
| Featured section title and subtitle | "Visítalos en su tienda" / "Negocios con local físico" |
| Full list title | "Todos los negocios", or the selected category name |
| Result count | "1 negocio" / "{n} negocios" |
| No matching businesses | "No encontramos negocios" / "Prueba con otra búsqueda o categoría." |
| Store type badge | "En tienda" / "Solo domicilios" |
| Tile accessible name, when the tile opens the dialog | "Ver detalles de {nombre}" |
| Tile WhatsApp button accessible name | "Contactar a {nombre} por WhatsApp" |
| WhatsApp greeting | "Hola, te encontré en el directorio de Alameda del Río" |
| Dialog close button accessible name | "Cerrar" |
| Dialog location row label | "Ubicación" |
| Dialog Maps link | "Ver en Google Maps" |
| Dialog opening hours row label | "Horario" |
| Dialog website row label | "Página web" |
| Dialog Instagram row label | "Instagram" |
| Description expand button | "Ver más" / "Ver menos" |
| Day names, Monday to Sunday | "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo" |
| A day without hours | "Cerrado" |
| Dialog WhatsApp button | "Escribir por WhatsApp" |
| Dialog, no WhatsApp | "Este negocio no tiene WhatsApp registrado" |

### Requirement: Deliberate exclusions
The directory SHALL NOT include the features in the table of the first scenario. Each was left out on purpose, and a change that adds one SHALL remove it from this table.

#### Scenario: Excluded features (001 section 8, 003 section 11)
- **WHEN** a person uses the directory
- **THEN** none of the features in this table is available

| Excluded | Notes |
|---|---|
| Pagination, "load more", infinite scroll | All active businesses come in one request. To be revisited when the number of businesses requires it. |
| Other filters, selecting several categories, sort options | Only the single category filter and the fixed order exist. |
| Search on the server, typo-tolerant search, search by location summary or description | Search runs in the browser over name and category. |
| A page or URL for a business without a published catalog, readable addresses (slugs), search or category kept in the URL | Those businesses open in a dialog. A business with a catalog has its store page at `/store/{id}` ("Store page address"). |
| Extended business attributes | Logo, cover image, photos, exact address, coordinates, email, catalog link, home delivery flag, payment methods, verification status. They need API and data model changes. Coordinates are stored by the import but never shown (business-import spec). Products and prices are shown only on the store page ("Store page catalog"). |
| Online payment, order tracking, or orders received or stored by the site | An order is a WhatsApp message the visitor sends ("Store page order message"). The site keeps the order only in the visitor's browser tab ("Store page order memory"). |
| Searching or filtering inside a catalog | The category bar only scrolls to a section. |
| A confirmation dialog for leaving the site | |
| Managing businesses or categories through the product, except opening hours in admin mode and catalogs through the admin catalog routes | The team loads all other business data with the import command (business-import spec). Categories are free text. Opening hours are edited as defined in the business-editing spec. Catalogs are imported, reviewed, and published as defined in the business-catalog spec. |
| Business owner accounts and ownership claims | |
| User accounts, login, favorites, reviews, ratings | Admin mode uses one shared key, not an account. |
| Embedded maps, directions, choosing a delivery address | The header only names the area. The dialog and the store page only link to the business's own Google Maps listing ("Maps link"). |
| Interface languages other than Spanish | |
| Analytics and usage tracking | |
| Dark mode | |

#### Scenario: A change proposes an excluded feature
- **WHEN** a change adds a feature from the table
- **THEN** the same change removes its row from the table and specifies the new behavior as requirements

## ADDED Requirements

### Requirement: Store page address
A business with a published catalog SHALL have a store page at `/store/{id}`, where `{id}` is its id. Opening that address directly, reloading it, or moving to it with the browser's back and forward buttons SHALL show the same page. Any other path SHALL show the directory.

#### Scenario: Opening from a tile
- **WHEN** the user activates the tile of a business with `hasCatalog` `true`, outside admin mode
- **THEN** the page address becomes `/store/{id}`, the store page is shown from its top, and the directory is no longer visible

#### Scenario: Opening the address directly
- **WHEN** a person opens or reloads `/store/{id}` of a business with a published catalog
- **THEN** the store page of that business is shown

#### Scenario: Any other path
- **WHEN** a person opens a path that is neither `/` nor `/store/{id}`
- **THEN** the directory is shown, as if they had opened `/`

#### Scenario: Browser title
- **WHEN** the store page of a business is shown
- **THEN** the browser title is "{nombre} · Directorio de Alameda del Río", and it is "Directorio de Alameda del Río" again when the directory is shown

#### Scenario: Focus on arrival
- **WHEN** the store page opens from a tile
- **THEN** keyboard focus moves to the main text of what the store page shows, so a screen reader announces it: the business name, "Cargando…", the not-found message, or the load error message

#### Scenario: Focus when the state changes
- **WHEN** the page, "Cargando…", the not-found message, or the load error replaces another of them while keyboard focus is inside the one replaced
- **THEN** keyboard focus moves to the main text of the new one

### Requirement: Leaving the store page
Leaving a store page with the browser's back button or the "Volver al directorio" link SHALL show the directory as the user left it: the same search text, selected category, and scroll position, with keyboard focus on the tile that opened the store page.

#### Scenario: Going back
- **WHEN** the user opened a store page from a tile after searching or choosing a category, and then goes back
- **THEN** the directory shows the same search text, category, and scroll position, and keyboard focus is on that tile

#### Scenario: The back link after a tile
- **WHEN** the user opened a store page from a tile and activates "Volver al directorio"
- **THEN** the result is the same as going back with the browser, and the browser history has no extra entry

#### Scenario: The back link after opening the address directly
- **WHEN** the user opened the store page address directly and activates "Volver al directorio"
- **THEN** the address becomes `/`, and the directory is shown from its top with "Todos" selected and an empty search

#### Scenario: Going forward
- **WHEN** the user went back from a store page and then goes forward
- **THEN** the same store page is shown again

### Requirement: Store page layout
The store page SHALL have a bar that stays visible while scrolling, with the "Volver al directorio" link, and then its header. On phones it SHALL be one column: the business summary, the category bar, and the catalog. From 768 px it SHALL have two columns: the business summary with the category bar under it on the left, and the catalog on the right. From 1280 px it SHALL add the order panel as a third column on the right. The category bar SHALL stay in view while the summary scrolls away.

#### Scenario: A phone
- **WHEN** the store page is shown on a phone
- **THEN** the header, the business summary, the category bar, and the catalog follow in that order in one column, and the order is reached from the bar at the bottom ("Store page order panel")

#### Scenario: A wider screen
- **WHEN** the store page is shown on a screen from 768 px to 1279 px wide
- **THEN** the business summary and, under it, the category bar are on the left, the catalog is on the right, and the order is reached from the bar at the bottom

#### Scenario: A wide screen
- **WHEN** the store page is shown on a screen 1280 px wide or wider
- **THEN** the order panel is a third column on the right of the catalog, and there is no bar at the bottom

#### Scenario: Scrolling the catalog
- **WHEN** the user scrolls the catalog on a screen 768 px wide or wider
- **THEN** the business summary scrolls away with the page, and the category bar stays in view under the top bar

#### Scenario: A 320 px wide screen
- **WHEN** the store page is shown on a 320 px wide screen
- **THEN** every part is usable and nothing overflows the screen

### Requirement: Store page header
Under the top bar, the store page SHALL show a header with the line "Pedidos en línea", the business name as the main heading, the text "Elige con calma, arma tu pedido y envíalo por WhatsApp.", and the number of products, the number of sections, and the currency. Without a valid WhatsApp number, or without products, parts of it SHALL be left out as its scenarios say.

#### Scenario: Header content
- **WHEN** the store page of a business with a valid WhatsApp number and a catalog of 87 products in 14 sections in `COP` is shown
- **THEN** the header shows "Pedidos en línea", the name, "Elige con calma, arma tu pedido y envíalo por WhatsApp.", "87 productos", "14 categorías", and "Precios en pesos colombianos"

#### Scenario: No WhatsApp number
- **WHEN** the business has no valid WhatsApp number
- **THEN** the header leaves out "Pedidos en línea" and the text about WhatsApp, since no order can reach the business ("Store page quantities")

#### Scenario: One section
- **WHEN** the catalog has a single section
- **THEN** the header leaves out the number of sections

#### Scenario: No catalog
- **WHEN** the business has no published products ("Store page states", scenario "No catalog")
- **THEN** the header shows only the business name, and leaves out "Pedidos en línea", the text about WhatsApp, the counts, and the currency

### Requirement: Store page business summary
The store page SHALL show a summary of the business: its category and store type, its location summary, today's hours, its description limited to three lines with "Más" and "Menos", and the button "Información del negocio". A field without data SHALL be left out.

#### Scenario: Summary content
- **WHEN** the store page of a "Panadería" with a physical store, a location summary, hours, and a description is shown
- **THEN** the summary shows "Panadería · En tienda", the location summary, the hours of today, the description, and "Información del negocio"

#### Scenario: Hours of today
- **WHEN** the business opens from 08:00 to 14:00 on the visitor's current day of the week
- **THEN** the summary shows "Hoy · 8:00 a. m. – 2:00 p. m.", with the format of "Opening hours display"

#### Scenario: Closed today
- **WHEN** the business has hours, but none on the visitor's current day of the week
- **THEN** the summary shows "Hoy · Cerrado"

#### Scenario: A long description
- **WHEN** the description needs more than three lines
- **THEN** it shows three lines and "Más", "Más" shows it whole with its line breaks and turns into "Menos", and a description that fits shows neither

#### Scenario: Missing fields
- **WHEN** a business has no description or no hours
- **THEN** the summary shows no line and no text for that field

### Requirement: Store page information dialog
"Información del negocio" SHALL open a modal dialog in the look of the store page, with the business name as its title, its category, store type badge, whole description, and the rows "Ubicación" with its "Maps link", "Horario", "Página web", and "Instagram", leaving out rows without data, and the WhatsApp button "Escribir por WhatsApp" or the no-WhatsApp text.

#### Scenario: A business with every field
- **WHEN** the dialog of a business with a description, hours, a website, an Instagram link, and a valid WhatsApp number is open
- **THEN** it shows all of them, with the same texts and links as the detail dialog

#### Scenario: Hours
- **WHEN** the business has hours
- **THEN** the "Horario" row shows the hours of today first, as in the summary, and then the lines of "Opening hours display"

#### Scenario: Missing fields
- **WHEN** a business has no description, hours, website, or Instagram link
- **THEN** the dialog shows no row and no text for that field

#### Scenario: WhatsApp
- **WHEN** the user activates "Escribir por WhatsApp" in the dialog
- **THEN** WhatsApp opens as defined by "WhatsApp contact", with the greeting "Hola, te encontré en el directorio de Alameda del Río"

#### Scenario: No WhatsApp number
- **WHEN** the business has no valid WhatsApp number
- **THEN** the dialog shows "Este negocio no tiene WhatsApp registrado" in place of the button

#### Scenario: Sheet or centered
- **WHEN** the dialog opens on a phone
- **THEN** it appears as a sheet anchored to the bottom of the screen, and on wider screens it appears centered

#### Scenario: Closing
- **WHEN** the user activates "Cerrar", presses Escape, or taps outside the dialog
- **THEN** the dialog closes, and keyboard focus is on "Información del negocio"

#### Scenario: While open
- **WHEN** the dialog is open
- **THEN** keyboard focus stays inside it, the page behind it does not scroll, and the page address does not change

### Requirement: Store page catalog
The store page SHALL show every product of the published catalog in catalog order, grouped in sections by category in order of first appearance. A category written as "Section / Part" SHALL be a part inside its section. Products of one part with the same name SHALL be shown as one product with a row per variant.

#### Scenario: Sections and parts
- **WHEN** a catalog has, in this order, products in "Bebidas / Frías", "Postres", and "Bebidas / Calientes"
- **THEN** the sections are "Bebidas" and "Postres", in that order, and "Bebidas" has the parts "Frías" and "Calientes", each with its products in catalog order

#### Scenario: Section heading
- **WHEN** a section is shown
- **THEN** its heading shows its number in order, written with two digits ("01", "02"), its name, and how many catalog products it has, counting each size as one, as the count of the header does

#### Scenario: Products with no category
- **WHEN** some products have no category
- **THEN** they form the section "Otros", in the place of their first appearance

#### Scenario: Sizes of a product
- **WHEN** a part has the products "Jugo natural" with the variant "Lulo" and "Jugo natural" with the variant "Mora"
- **THEN** one product "Jugo natural" is shown with a row for "Lulo" and a row for "Mora", each with its own price

#### Scenario: Names that differ only in case or accents
- **WHEN** two products of the same part are named "Limonada de coco" and "LIMONADA DE COCO"
- **THEN** they are shown as one product with two rows

#### Scenario: A row without a variant
- **WHEN** a product shown with rows has a row whose product has no variant
- **THEN** that row is labeled with its description, or with its name when it has none

#### Scenario: Descriptions
- **WHEN** every row of a product has the same description
- **THEN** the description is shown once, under the name, and otherwise each row shows its own

#### Scenario: Count and currency
- **WHEN** a catalog with 87 products in `COP` is shown
- **THEN** the header shows "87 productos" and "Precios en pesos colombianos", and a catalog in `EUR` shows "Precios en euros"

### Requirement: Store page prices
Each product SHALL show its price in the catalog's currency, with the formats of the first scenario. A product with no price SHALL show its price note, or "Precio a consultar" when it has none.

#### Scenario: Price formats
- **WHEN** a price is shown
- **THEN** it is the text of this table, where the space after `$` and before `€` is a non-breaking space

| Currency | Price | Text |
|---|---|---|
| `COP` | 8000 | `$ 8.000` |
| `COP` | 1250000 | `$ 1.250.000` |
| `COP` | 12500.5 | `$ 12.500,50` |
| `EUR` | 9.5 | `9,50 €` |
| `EUR` | 1200.5 | `1.200,50 €` |
| Either | 0 | `Gratis` |

#### Scenario: A price note
- **WHEN** a product has no price and the price note "Precio del día"
- **THEN** it shows "Precio del día"

#### Scenario: No price and no note
- **WHEN** a product has no price and no price note
- **THEN** it shows "Precio a consultar"

### Requirement: Store page category bar
When the catalog has more than one section, the store page SHALL show a category bar with one item per section, in order: a row of tabs under the top bar on phones, and on wider screens a list in the left column, under the business summary, headed by "Menú" and the hours of today. Activating an item SHALL scroll to its section, and the bar SHALL mark the section being read.

#### Scenario: One section
- **WHEN** the catalog has a single section
- **THEN** no category bar is shown

#### Scenario: Heading of the list
- **WHEN** the category bar is shown on a screen 768 px wide or wider
- **THEN** it is headed by "Menú" and, when the business has hours, the hours of today as in the summary

#### Scenario: Going to a section
- **WHEN** the user activates the item of a section
- **THEN** the page scrolls until the section heading is just below the top bar and, on phones, the row of tabs, and that item is marked

#### Scenario: Reading
- **WHEN** the user scrolls the catalog
- **THEN** the marked item is that of the last section whose heading has reached the bar, and on phones the row of tabs scrolls sideways to keep it in view

#### Scenario: Assistive technology
- **WHEN** assistive technology reads the bar
- **THEN** it is a navigation landmark named "Categorías del catálogo", its items are buttons, and the marked item is the current one

### Requirement: Store page states
The store page SHALL always show one of: the page, "Cargando…", the not-found message, or the load error with "Reintentar". A load SHALL be retried automatically like the directory's list, except when the business is not found.

#### Scenario: Loading
- **WHEN** the business list or the catalog has not arrived yet
- **THEN** "Cargando…" is shown

#### Scenario: Load error
- **WHEN** the business list or the catalog fails after its automatic retries
- **THEN** "No pudimos cargar el catálogo. Inténtalo de nuevo." and a "Reintentar" button are shown, with no technical detail, and "Reintentar" loads both again

#### Scenario: Not found
- **WHEN** the id is not a UUID, the list has no active business with it, or the catalog route answers `404`
- **THEN** "No encontramos este negocio" and the link "Ver todos los negocios" to `/` are shown at once, with no automatic retry

#### Scenario: No catalog
- **WHEN** the business is active and its catalog has no products
- **THEN** its header, with only the name ("Store page header"), and its summary are shown, "Información del negocio" still opens the dialog, and "Este negocio aún no tiene catálogo." takes the place of the catalog, with no category bar, no order panel, and no bar at the bottom

#### Scenario: Data freshness
- **WHEN** a catalog is published or a business changes
- **THEN** the change is visible the next time a person loads the store page

### Requirement: Store page quantities
While the business has a valid WhatsApp number, every product row SHALL have a quantity control: a round "+" while the row is not in the order, and "−", the number of units, and "+" once it is. A product shown with a row per size SHALL have one control per row. In this spec, `{producto}` is the product's name followed by a space and its variant, or its name alone when it has no variant.

#### Scenario: Adding a product
- **WHEN** the user activates "+" on "Limonada", which is not in the order
- **THEN** the order has 1 "Limonada", and the row shows "−", "1", and "+"

#### Scenario: Changing the quantity
- **WHEN** a row shows 2 units and the user activates "−" twice
- **THEN** it shows 1 after the first, and after the second the product leaves the order and the row shows the round "+" again
- **AND** keyboard focus stays on the row's control, on the round "+" once the product leaves the order

#### Scenario: Sizes
- **WHEN** "Jugo natural" has rows for "Lulo" and "Mora" and the user adds "Mora"
- **THEN** only "Jugo natural Mora" is in the order

#### Scenario: A product with no price
- **WHEN** the user adds a product with no price
- **THEN** it is added like any other, and the order shows its amount as a price to ask ("Store page order panel")

#### Scenario: No WhatsApp number
- **WHEN** the business has no valid WhatsApp number
- **THEN** the catalog shows no quantity control, no order panel, and no bar at the bottom

#### Scenario: Accessible names
- **WHEN** assistive technology reads a quantity control
- **THEN** "+" is named "Agregar {producto}", "−" is named "Quitar uno: {producto}", and the number of units is read as text

### Requirement: Store page order panel
The store page SHALL show the order in a panel headed "Tu pedido", with the number of units next to the heading. On screens 1280 px wide or wider it SHALL be the third column ("Store page layout"), and on narrower screens a side panel opened from a bar at the bottom of the screen. The panel SHALL list the lines of the order in catalog order, each with its `{producto}`, its quantity control, a remove button, and its amount, and then the total and "Enviar pedido por WhatsApp".

#### Scenario: The column
- **WHEN** the store page is shown on a screen 1280 px wide or wider
- **THEN** the panel stays in view while the catalog scrolls, and on a screen 800 px tall it shows at least three lines, the total, and "Enviar pedido por WhatsApp" without scrolling inside it; more lines scroll inside the panel

#### Scenario: The bar at the bottom
- **WHEN** the order has at least one unit on a screen narrower than 1280 px
- **THEN** a bar at the bottom of the screen shows the number of units, "Ver pedido", and the total, and an empty order shows no bar

#### Scenario: The side panel
- **WHEN** the user activates "Ver pedido"
- **THEN** the panel opens from the right side over the page, keyboard focus stays inside it, and the page behind it does not scroll

#### Scenario: Closing the side panel
- **WHEN** the user activates "Cerrar pedido", presses Escape, or taps outside the side panel
- **THEN** it closes, and keyboard focus is on "Ver pedido", or on the business name when the order became empty

#### Scenario: An empty order
- **WHEN** the order has no units
- **THEN** the panel shows "Aún no has elegido nada." and "Toca + en cualquier producto para empezar tu pedido.", with no total, no "Vaciar", and no send button

#### Scenario: The amount of a line
- **WHEN** a line has 3 units of a product at `8000` in `COP`
- **THEN** it shows "$ 24.000" and, under it, "$ 8.000 c/u", a line of one unit shows no "c/u", and a line of a product with no price shows "A consultar"

#### Scenario: Removing and emptying
- **WHEN** the user activates "Eliminar {producto} del pedido" on a line, or "Vaciar" in the panel's heading
- **THEN** that line leaves the order, or the whole order is emptied

#### Scenario: Focus after a line leaves
- **WHEN** a line leaves the order from its remove button or its "−", or the user activates "Vaciar"
- **THEN** keyboard focus moves to the remove button of the line that took its place, or of the line before it when it was the last line, or to the heading "Tu pedido" when the order is empty

#### Scenario: The total
- **WHEN** the panel or the bar at the bottom shows the total
- **THEN** it is the text of this table, with the price formats of "Store page prices"

| Order | Total |
|---|---|
| 2 × `8000` and 1 × `4500`, in `COP` | `$ 20.500` |
| 2 × `8000` and 1 product with no price, in `COP` | `$ 16.000` and, under it, "+ lo que falta consultar" |
| Only products with no price | "Precio a consultar" |
| Only products at `0` | `Gratis` |

### Requirement: Store page order message
"Enviar pedido por WhatsApp" SHALL open a WhatsApp conversation with the business's number, as "WhatsApp contact" defines, with the order prefilled as a list in place of the greeting: a first line with the business name, a blank line, one line per order line in catalog order, a blank line, and the total. Bold text SHALL use WhatsApp's `*` marks, and prices SHALL use the formats of "Store page prices".

#### Scenario: Message format
- **WHEN** the order of "Panadería La Esquina" has 2 "Limonada" at `8000` and 1 "Sopa del día" with no price, in `COP`
- **THEN** the prefilled message is exactly this text, six lines with the second and the fifth blank:

```
Hola, quiero hacer este pedido en *Panadería La Esquina*:

- 2 × Limonada: $ 16.000
- 1 × Sopa del día: precio a consultar

*Total: $ 16.000* + lo que falta consultar
```

#### Scenario: Only products with no price
- **WHEN** no product of the order has a price
- **THEN** the last line is `*Total: precio a consultar*`

#### Scenario: All products with a price
- **WHEN** every product of the order has a price
- **THEN** the last line is the total alone, for example `*Total: $ 20.500*`

#### Scenario: After sending
- **WHEN** the user activates "Enviar pedido por WhatsApp"
- **THEN** WhatsApp opens in a new tab or in its app, and the store page stays open with the same order

### Requirement: Store page order memory
The order SHALL be kept in the browser tab, per business, while the tab is open. Only product ids and units SHALL be kept. Names and prices SHALL always come from the catalog being shown.

#### Scenario: Going back and returning
- **WHEN** the user adds products, goes back to the directory, and opens the same store page again in the same tab
- **THEN** the order is the same

#### Scenario: Reloading
- **WHEN** the user reloads a store page with an order
- **THEN** the order is the same

#### Scenario: Two businesses
- **WHEN** the user orders from one business and then opens the store page of another
- **THEN** the second order starts empty, and the first is still there when its store page is opened again

#### Scenario: A catalog published again
- **WHEN** the catalog changed since the order was kept
- **THEN** a product no longer in the catalog leaves the order without a message, and the rest show the current names and prices

#### Scenario: Storage refused
- **WHEN** the browser refuses to store data, as some private modes do
- **THEN** ordering works, and the order lasts until the page is left or reloaded

### Requirement: Store page look
The store page SHALL have its own look, while the directory keeps its own: a warm paper background, dark brown text, a terracotta accent, thin rules between products, a serif for the business name, section headings, and product names, and a sans serif for the rest. Its fonts SHALL be served by the site itself. All its text SHALL meet the WCAG 2.1 AA contrast ratio.

#### Scenario: Fonts
- **WHEN** the store page loads
- **THEN** its font files come from the site's own address, and no request goes to a font service or any address other than the site and the API

#### Scenario: Fonts not loaded yet
- **WHEN** the fonts have not arrived
- **THEN** the text is shown at once with a fallback font, and changes to the store fonts when they arrive

#### Scenario: Contrast
- **WHEN** any text of the store page is shown, including the terracotta accent and the muted text
- **THEN** it meets the AA contrast ratio against its background

#### Scenario: The directory is unchanged
- **WHEN** the directory screen is shown
- **THEN** it keeps its colors, fonts, and layout

#### Scenario: WhatsApp buttons
- **WHEN** a WhatsApp button is shown on the store page
- **THEN** "Escribir por WhatsApp" follows "Official glyph" of "WhatsApp contact", and "Enviar pedido por WhatsApp" follows "Order buttons"

### Requirement: Store page accessibility
The store page SHALL meet WCAG 2.1 level AA like the directory, with headings in order, every action reachable by keyboard, and no animation while the system asks for reduced motion. On a typical mobile connection it SHALL be visible within about 3 seconds.

#### Scenario: Headings
- **WHEN** assistive technology reads the store page
- **THEN** the business name is the main heading, each section is a second-level heading, each part is a third-level heading, the summary is a region named "Información del negocio", the order column is a region named "Tu pedido", the side panel is a dialog named "Tu pedido", the information dialog is named by its title, and the catalog is in the main landmark

#### Scenario: Keyboard only
- **WHEN** a person uses the store page with only the keyboard
- **THEN** the back link, "Más", "Información del negocio", the dialog and its links, the category items, the quantity controls, "Ver pedido", the controls of the order panel, "Enviar pedido por WhatsApp", and every other link and button can be reached and used, with a visible focus

#### Scenario: Touch targets
- **WHEN** the store page is used on a touch screen
- **THEN** every quantity control and button is at least 44 by 44 px

#### Scenario: Order changes
- **WHEN** the number of units of the order changes
- **THEN** assistive technology announces the new number of units and the total, or that the order is empty, through a status message that does not move the focus

#### Scenario: Reduced motion
- **WHEN** the system setting for reduced motion is on
- **THEN** going to a section jumps instead of scrolling smoothly, the units do not pop, the bar at the bottom and the side panel appear without sliding, and nothing on the page or in the dialogs moves or fades

#### Scenario: First load
- **WHEN** a person opens a store page address on a typical mobile connection
- **THEN** the page is visible within about 3 seconds

### Requirement: Store page text
The texts of the store page and of the tiles that open it SHALL be in Spanish, with the exact wording of the table in the first scenario. The store type, the information rows, the Maps link, the WhatsApp contact button, the no-WhatsApp text, and the close button of the information dialog SHALL use the texts of "Interface text".

#### Scenario: Wording table
- **WHEN** the store page or a tile shows a text for one of the places in this table
- **THEN** it is exactly the text of that row, with the same wording and characters

| Where | Text |
|---|---|
| Back link | "Volver al directorio" |
| Tile catalog label | "Catálogo" |
| Accessible name of a tile that opens a store page | "Ver catálogo de {nombre}" |
| Browser title | "{nombre} · Directorio de Alameda del Río" |
| Header line above the name | "Pedidos en línea" |
| Header text | "Elige con calma, arma tu pedido y envíalo por WhatsApp." |
| Product count | "1 producto" / "{n} productos" |
| Section count | "{n} categorías" |
| Currency | "Precios en pesos colombianos" / "Precios en euros" |
| Summary region name and its button | "Información del negocio" |
| Hours of today | "Hoy · {horario}", where `{horario}` follows "Opening hours display", or "Hoy · Cerrado" |
| Description buttons | "Más" / "Menos" |
| Heading of the category list | "Menú" |
| Category bar accessible name | "Categorías del catálogo" |
| Section of products with no category | "Otros" |
| A price of 0 | "Gratis" |
| No price and no price note | "Precio a consultar" |
| Quantity controls | "Agregar {producto}" / "Quitar uno: {producto}" |
| Order panel heading, column region, and side panel name | "Tu pedido" |
| Empty the order | "Vaciar" |
| Close the side panel | "Cerrar pedido" |
| Empty order | "Aún no has elegido nada." / "Toca + en cualquier producto para empezar tu pedido." |
| Remove a line | "Eliminar {producto} del pedido" |
| Amount of a line with no price | "A consultar" |
| Unit price of a line of more than one unit | "{precio} c/u" |
| Total label | "Total" |
| Total with products with no price | "+ lo que falta consultar", or "Precio a consultar" when no product has a price |
| Send button | "Enviar pedido por WhatsApp" |
| Bar at the bottom | "Ver pedido" |
| Order announced to assistive technology | "Tu pedido: 1 producto, {total}" / "Tu pedido: {n} productos, {total}", where `{total}` is the text of "The total" on one line ("$ 16.000 + lo que falta consultar"); once the order is empty, "Aún no has elegido nada." |
| Order message | The lines of "Store page order message" |
| Loading | "Cargando…" |
| Load error and its button | "No pudimos cargar el catálogo. Inténtalo de nuevo." / "Reintentar" |
| Not found and its link | "No encontramos este negocio" / "Ver todos los negocios" |
| No catalog | "Este negocio aún no tiene catálogo." |
