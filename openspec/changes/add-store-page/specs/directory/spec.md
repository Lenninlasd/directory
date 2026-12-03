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
- **THEN** its tile is a link to `/negocios/{id}`, so it can be opened in a new tab or copied like any link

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
| A page or URL for a business without a published catalog, readable addresses (slugs), search or category kept in the URL | Those businesses open in a dialog. A business with a catalog has its store page at `/negocios/{id}` ("Store page address"). |
| Extended business attributes | Logo, cover image, photos, exact address, coordinates, email, catalog link, home delivery flag, payment methods, verification status. They need API and data model changes. Coordinates are stored by the import but never shown (business-import spec). Products and prices are shown only on the store page ("Store page catalog"). |
| Ordering from the store page: quantities, a cart, a total, or an order sent by WhatsApp | The store page is read-only ("Store page is read-only"). |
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
A business with a published catalog SHALL have a store page at `/negocios/{id}`, where `{id}` is its id. Opening that address directly, reloading it, or moving to it with the browser's back and forward buttons SHALL show the same page. Any other path SHALL show the directory.

#### Scenario: Opening from a tile
- **WHEN** the user activates the tile of a business with `hasCatalog` `true`
- **THEN** the page address becomes `/negocios/{id}`, the store page is shown from its top, and the directory is no longer visible

#### Scenario: Opening the address directly
- **WHEN** a person opens or reloads `/negocios/{id}` of a business with a published catalog
- **THEN** the store page of that business is shown

#### Scenario: Any other path
- **WHEN** a person opens a path that is neither `/` nor `/negocios/{id}`
- **THEN** the directory is shown, as if they had opened `/`

#### Scenario: Browser title
- **WHEN** the store page of a business is shown
- **THEN** the browser title is "{nombre} · Directorio de Alameda del Río", and it is "Directorio de Alameda del Río" again when the directory is shown

#### Scenario: Focus on arrival
- **WHEN** the store page opens from a tile
- **THEN** keyboard focus moves to the business name, so a screen reader announces the new page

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
The store page SHALL have a bar that stays visible while scrolling, with the "Volver al directorio" link, and then its header. On phones it SHALL be one column: the business summary, the category bar, and the catalog. On wider screens it SHALL have two columns: the business summary with the category bar under it on the left, and the catalog on the right. The category bar SHALL stay in view while the summary scrolls away.

#### Scenario: A phone
- **WHEN** the store page is shown on a phone
- **THEN** the header, the business summary, the category bar, and the catalog follow in that order in one column

#### Scenario: A wider screen
- **WHEN** the store page is shown on a screen 768 px wide or wider
- **THEN** the business summary and, under it, the category bar are on the left, the catalog is on the right, and there is no other column

#### Scenario: Scrolling the catalog
- **WHEN** the user scrolls the catalog on a screen 768 px wide or wider
- **THEN** the business summary scrolls away with the page, and the category bar stays in view under the top bar

#### Scenario: A 320 px wide screen
- **WHEN** the store page is shown on a 320 px wide screen
- **THEN** every part is usable and nothing overflows the screen

### Requirement: Store page header
Under the top bar, the store page SHALL show a header with the line "Pedidos en línea", the business name as the main heading, the text "Elige con calma, arma tu pedido y envíalo por WhatsApp.", and the number of products, the number of sections, and the currency. On wider screens it SHALL also show a round label that turns slowly, with the text "Arma tu pedido · Envíalo por WhatsApp ·".

#### Scenario: Header content
- **WHEN** the store page of a business with a valid WhatsApp number and a catalog of 87 products in 14 sections in `COP` is shown
- **THEN** the header shows "Pedidos en línea", the name, "Elige con calma, arma tu pedido y envíalo por WhatsApp.", "87 productos", "14 categorías", and "Precios en pesos colombianos"

#### Scenario: The round label
- **WHEN** the store page is shown on a screen 768 px wide or wider
- **THEN** the round label is shown next to the name, it is decorative, and assistive technology does not read it

#### Scenario: No WhatsApp number
- **WHEN** the business has no valid WhatsApp number
- **THEN** the header leaves out "Pedidos en línea", the text about WhatsApp, and the round label, since nothing in the page can reach the business

#### Scenario: One section
- **WHEN** the catalog has a single section
- **THEN** the header leaves out the number of sections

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
- **THEN** its header and summary are shown, "Información del negocio" still opens the dialog, and "Este negocio aún no tiene catálogo." takes the place of the catalog, with no category bar

#### Scenario: Data freshness
- **WHEN** a catalog is published or a business changes
- **THEN** the change is visible the next time a person loads the store page

### Requirement: Store page is read-only
The store page SHALL show the catalog without any way to order: no quantity controls, cart, total, or order message. Its only action toward the business SHALL be the WhatsApp button of "Store page information dialog".

#### Scenario: Looking for a way to order
- **WHEN** a person uses the store page
- **THEN** no product can be added, counted, or sent, and no total is shown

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

#### Scenario: WhatsApp glyph
- **WHEN** the WhatsApp button is shown on the store page
- **THEN** it follows "Official glyph" of "WhatsApp contact"

### Requirement: Store page accessibility
The store page SHALL meet WCAG 2.1 level AA like the directory, with headings in order, every action reachable by keyboard, and no animation while the system asks for reduced motion. On a typical mobile connection it SHALL be visible within about 3 seconds.

#### Scenario: Headings
- **WHEN** assistive technology reads the store page
- **THEN** the business name is the main heading, each section is a second-level heading, each part is a third-level heading, the summary is a region named "Información del negocio", the dialog is named by its title, and the catalog is in the main landmark

#### Scenario: Keyboard only
- **WHEN** a person uses the store page with only the keyboard
- **THEN** the back link, "Más", "Información del negocio", the dialog and its links, the category items, and every other link and button can be reached and used, with a visible focus

#### Scenario: Reduced motion
- **WHEN** the system setting for reduced motion is on
- **THEN** going to a section jumps instead of scrolling smoothly, the round label does not turn, and nothing on the page or in the dialog moves or fades

#### Scenario: First load
- **WHEN** a person opens a store page address on a typical mobile connection
- **THEN** the page is visible within about 3 seconds

### Requirement: Store page text
The texts of the store page and of the tiles that open it SHALL be in Spanish, with the exact wording of the table in the first scenario. The store type, the information rows, the Maps link, the WhatsApp button, the no-WhatsApp text, and the close button SHALL use the texts of "Interface text".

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
| Round label | "Arma tu pedido · Envíalo por WhatsApp ·" |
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
| Loading | "Cargando…" |
| Load error and its button | "No pudimos cargar el catálogo. Inténtalo de nuevo." / "Reintentar" |
| Not found and its link | "No encontramos este negocio" / "Ver todos los negocios" |
| No catalog | "Este negocio aún no tiene catálogo." |
