# Spec Delta

## ADDED Requirements

### Requirement: Store page product photos
In a catalog where at least one product has a photo, every product SHALL have a square at its left: its photo, or its initial when it has none. The square SHALL be 80 px wide on phones and 112 px from 640 px. Outside admin mode, a catalog with no photos SHALL have no squares. Products shown as one with a row per variant SHALL share one square.

#### Scenario: A product with a photo
- **WHEN** a product with a photo is shown
- **THEN** its photo fills the square at the left of its name, cropped at its center and never stretched

#### Scenario: A product without a photo
- **WHEN** a product has no photo and another product of the catalog has one
- **THEN** its square shows the first letter of its name, is hidden from assistive technology, and opens nothing

#### Scenario: A catalog with no photos
- **WHEN** no product of the catalog has a photo
- **THEN** the products are shown as defined by "Store page catalog" and "Store page quantities", with no square, unless admin mode shows them

#### Scenario: Admin mode
- **WHEN** the store page is in admin mode in an environment that accepts photos
- **THEN** every product has its square, in any catalog, and "Product photo control" of the business-editing spec adds the button that changes the photo

#### Scenario: Sizes of a product
- **WHEN** "Napoleón" has the rows "1 Libra", with no photo, and "1/2 Libra", with one
- **THEN** one square is shown for the product, with the first photo among its rows

#### Scenario: A phone
- **WHEN** a product with one row is shown with its square on a screen narrower than 640 px
- **THEN** its quantity control is on the line of its price, and from 640 px it is at the right of its name

#### Scenario: A 320 px wide screen
- **WHEN** a catalog with photos is shown on a 320 px wide screen with units in the order
- **THEN** every name, price, and quantity control is usable, and nothing overflows the screen

#### Scenario: Loading
- **WHEN** the store page loads
- **THEN** photos far from the visible part of the page are not requested until the user scrolls near them, and the page does not move when a photo arrives

#### Scenario: A photo that does not load
- **WHEN** the request of a photo fails
- **THEN** its square shows the product's initial, as for a product without a photo, and the rest of the page works as usual

### Requirement: Store page product dialog
Activating a photo SHALL open a modal dialog in the look of the store page with the photo in large, the product's name as its title, its whole description, and a row per variant with its price and its quantity control. Adding from the dialog SHALL change the same order as the catalog.

#### Scenario: A product with one row
- **WHEN** the user activates the photo of "Postre de Fresa", which has no variant
- **THEN** the dialog shows its large photo, its name, its description, its price, and one quantity control

#### Scenario: A product with sizes
- **WHEN** the user activates the photo of "Napoleón", which has the rows "1 Libra" and "1/2 Libra"
- **THEN** the dialog shows both, each with its label, its price, and its own quantity control

#### Scenario: Adding
- **WHEN** a row is not in the order and the user activates its button in the dialog
- **THEN** the order has 1 unit of it, the button, which reads "Agregar", becomes "−", "1", and "+", keyboard focus stays on the "+", and the dialog stays open

#### Scenario: The same order
- **WHEN** the dialog closes after units were added or removed in it
- **THEN** the product's row in the catalog, the order panel, and the bar at the bottom show those units

#### Scenario: Announcing the order
- **WHEN** the units of the order change while the dialog is open
- **THEN** assistive technology announces the status message of "Order changes" in "Store page accessibility"

#### Scenario: A closed store
- **WHEN** the dialog is open while the store is closed
- **THEN** its buttons that add are disabled and keep their accessible names, its "−" buttons work, and the rest of the dialog is shown as usual

#### Scenario: No WhatsApp number
- **WHEN** the business has no valid WhatsApp number
- **THEN** the dialog shows the photo, the texts, and the prices, with no quantity control

#### Scenario: Sheet or centered
- **WHEN** the dialog opens on a screen narrower than 640 px
- **THEN** it is a sheet anchored to the bottom with the photo on top, and from 640 px it is centered with the photo at the left

#### Scenario: A short screen
- **WHEN** the dialog does not fit the height of the screen
- **THEN** its text and rows scroll inside it, and "Cerrar" stays in view

#### Scenario: Closing
- **WHEN** the user activates "Cerrar", presses Escape, or taps outside the dialog
- **THEN** the dialog closes, and keyboard focus is on the photo that opened it

#### Scenario: While open
- **WHEN** the dialog is open
- **THEN** keyboard focus stays inside it, the page behind it does not scroll, and the page address does not change

#### Scenario: Keyboard and names
- **WHEN** a person uses a keyboard or assistive technology
- **THEN** each photo is a button named "Ver foto de {nombre}" with a visible focus, the dialog is named by its title, and the large photo is described as "Foto de {nombre}"

#### Scenario: Reduced motion
- **WHEN** the system setting for reduced motion is on
- **THEN** the dialog appears without moving, and photos change size neither under the pointer nor when pressed

#### Scenario: Pressing a photo
- **WHEN** the user presses a photo with a mouse or a finger
- **THEN** it sinks slightly at once and comes back slowly, so even a quick tap is seen

## MODIFIED Requirements

### Requirement: Store page text
The texts of the store page and of the tiles that open it SHALL be in Spanish, with the exact wording of the table in the first scenario. The store type, the information rows, the Maps link, the WhatsApp contact button, the no-WhatsApp text, and the close buttons of the information dialog and the product dialog SHALL use the texts of "Interface text".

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
| Button that adds, in the product dialog | "Agregar", with the accessible name "Agregar {producto}" |
| Photo of a product, accessible name | "Ver foto de {nombre}", where `{nombre}` is the product's name without its variant |
| Large photo, text alternative | "Foto de {nombre}" |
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

### Requirement: Deliberate exclusions
The directory SHALL NOT include the features in the table of the first scenario. Each was left out on purpose, and a change that adds one SHALL remove it from this table.

#### Scenario: Excluded features (001 section 8, 003 section 11)
- **WHEN** a person uses the directory
- **THEN** none of the features in this table is available

| Excluded | Notes |
|---|---|
| Pagination, "load more", infinite scroll | All active businesses come in one request. To be revisited when the number of businesses requires it. |
| Other filters, selecting several categories, sort options | Only the single category filter and the fixed order exist. |
| Typo-tolerant search, or search by location summary or description, in the browser | The local filter matches name and category. The assistant searches on the server, by meaning and by words, over names, categories, descriptions, and published products (directory-assistant spec). |
| A page or URL for a business without a published catalog, readable addresses (slugs), search or category kept in the URL | Those businesses open in a dialog. A business with a catalog has its store page at `/store/{id}` ("Store page address"). |
| Extended business attributes | Logo, cover image, photos of the business, exact address, coordinates, email, catalog link, home delivery flag, payment methods, verification status. They need API and data model changes. Coordinates are stored by the import but never shown (business-import spec). Products, their prices, and their photos are shown on the store page ("Store page catalog", "Store page product photos"), and products and prices on a tile only for the product the assistant cites ("Business tile"). |
| Online payment, order tracking, or orders received or stored by the site | An order is a WhatsApp message the visitor sends ("Store page order message"). The site keeps the order only in the visitor's browser tab ("Store page order memory"). |
| Searching or filtering inside a catalog | The category bar only scrolls to a section. |
| A confirmation dialog for leaving the site | |
| Managing businesses or categories through the product, except opening hours and product photos in admin mode and catalogs through the admin catalog routes | The team loads all other business data with the import command (business-import spec). Categories are free text. Opening hours are edited as defined in the business-editing spec. Catalogs are imported, reviewed, and published as defined in the business-catalog spec. |
| Business owner accounts and ownership claims | |
| User accounts, login, favorites, reviews, ratings | Admin mode uses one shared key, not an account. |
| Embedded maps, directions, choosing a delivery address | The header only names the area. The dialog and the store page only link to the business's own Google Maps listing ("Maps link"). |
| Interface languages other than Spanish | |
| Analytics and usage tracking | The assistant's log line holds only counts, never what a visitor typed ("Assistant log line" of the directory-assistant spec). |
| Dark mode | |

#### Scenario: A change proposes an excluded feature
- **WHEN** a change adds a feature from the table
- **THEN** the same change removes its row from the table and specifies the new behavior as requirements
