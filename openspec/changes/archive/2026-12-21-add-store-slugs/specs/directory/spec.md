# Spec Delta

## MODIFIED Requirements

### Requirement: Business list API
The API SHALL expose `GET /businesses`, with no parameters and no authentication, and return every active business in one JSON response. Each business SHALL have exactly these fields: `id`, `name`, `category`, `locationSummary`, `hasPhysicalStore`, `whatsappNumber`, `websiteUrl`, `openingHours`, `mapsUrl`, `description`, `instagramUrl`, `hasCatalog`, `closedOn`, and `storeName`.

#### Scenario: Active businesses are returned in one request (001 AC-1.1)
- **WHEN** a client calls `GET /businesses`
- **THEN** the response is `200` with a body of the form `{ "businesses": [ { "id": "0b9f6c1e-6d0a-4c43-9f43-3a6c1d2e8a10", "name": "Panadería La Esquina", "category": "Panadería", "locationSummary": "Centro Comercial Plaza, local 12", "hasPhysicalStore": true, "whatsappNumber": "573001234567", "websiteUrl": "https://example.com/panaderia", "openingHours": [ { "dayOfWeek": 1, "opens": "07:00", "closes": "19:00" } ], "mapsUrl": "https://www.google.com/maps/search/?api=1&query=Panader%C3%ADa%20La%20Esquina&query_place_id=EXAMPLE_PLACE_ID", "description": "Pan artesanal y tortas por encargo.", "instagramUrl": "https://www.instagram.com/example.panaderia/", "hasCatalog": false, "closedOn": null, "storeName": null } ] }`
- **AND** it contains every active business

#### Scenario: Inactive businesses are never returned (001 AC-1.2)
- **WHEN** a business is marked as inactive
- **THEN** it does not appear in the response

#### Scenario: No active businesses
- **WHEN** there are no active businesses
- **THEN** the response is `200` with `{ "businesses": [] }`

#### Scenario: No other attributes are returned (001 AC-2.4)
- **WHEN** a client reads a business from the response
- **THEN** it has only the fourteen fields of this requirement, and no active flag, creation time, private field of the business-import spec, or other attribute

#### Scenario: A business with a published catalog
- **WHEN** an active business has a published catalog, as defined by "Public catalog" of the business-catalog spec
- **THEN** its `hasCatalog` is `true`

#### Scenario: A business without a published catalog
- **WHEN** an active business has never published a catalog, even if it has an open draft
- **THEN** its `hasCatalog` is `false`, and `GET /businesses/{id}/catalog` returns `{ "currency": null, "products": [] }` for it

#### Scenario: Closed for a day
- **WHEN** a business was last closed through "Closed today update" of the business-editing spec on 2026-12-06
- **THEN** its `closedOn` is `"2026-12-06"`, on that date and after it, until it is closed on another day or reopened

#### Scenario: A store name
- **WHEN** a business was given the store name `coffe_cake` with "Store name command" of the business-catalog spec
- **THEN** its `storeName` is `"coffe_cake"`

#### Scenario: No store name
- **WHEN** a business was never given a store name, or it was removed
- **THEN** its `storeName` is `null`

#### Scenario: Never closed
- **WHEN** a business has never been closed for a day, or was reopened
- **THEN** its `closedOn` is `null`

#### Scenario: Server failure (001 AC-6.4, 002 EC-1)
- **WHEN** the API cannot read the businesses
- **THEN** the response is `500` with `{ "error": "internal_error" }` and no stack trace or database message
- **AND** the details are written only to the logs

### Requirement: Business tile
The system SHALL display each business as a tile with a cover in the category color and icon, the business name, and a line with its category and location summary. The tile SHALL NOT display any other business attribute, apart from the store type badge, the catalog label, the open status, the WhatsApp button, and, in search results, the product the assistant cites for that business.

#### Scenario: Tile content (003 AC-5.1, 001 AC-2.1)
- **WHEN** a business is listed
- **THEN** its tile shows the cover, the name, the category, and the location summary

#### Scenario: No other attributes (003 AC-5.8, 001 AC-2.4)
- **WHEN** a tile is shown
- **THEN** it shows no attribute beyond the name, category, location summary, store type, catalog label, open status, WhatsApp button, and cited product

#### Scenario: Cited product
- **WHEN** the assistant's final event carries a business's card with a product, whether or not the search text also matches that business
- **THEN** its tile shows a line "{producto} · {precio}" under the category and location line, where `{precio}` follows "Store page prices" and a variant follows the product's name as on the store page
- **AND** a business whose card has no product, or with no card, shows no such line

#### Scenario: Long text (003 AC-5.5, 003 EC-5, 001 EC-4)
- **WHEN** a name or a category and location line is too long for the tile
- **THEN** it is shortened to one line with an ellipsis, the layout does not break, and the full text is available in the detail dialog or on the store page

#### Scenario: Opening the dialog (003 AC-5.6)
- **WHEN** the user activates any part of the tile of a business with `hasCatalog` `false` other than the WhatsApp button
- **THEN** the detail dialog for that business opens

#### Scenario: Opening the store page
- **WHEN** the user activates any part of the tile of a business with `hasCatalog` `true` other than the WhatsApp button
- **THEN** the store page of that business opens, as defined by "Store page address"

#### Scenario: A tile is a link to its store page
- **WHEN** a business has `hasCatalog` `true`
- **THEN** its tile is a link to its store address ("Store page address"), with `?admin` in admin mode, so it can be opened in a new tab or copied like any link

#### Scenario: Catalog label
- **WHEN** a business has `hasCatalog` `true`
- **THEN** its tile cover shows the label "Catálogo" in ink on a light pill, like the store type badge, in admin mode as well

#### Scenario: Open status
- **WHEN** a business has a status, as defined by "Store open status"
- **THEN** its tile shows "Abierto" or "Cerrado" with its dot, in admin mode as well: inside the "Catálogo" pill on a tile with a catalog, and in a light pill of its own, in the same place, on a tile without one
- **AND** a closed business's tile opens the same as an open one

#### Scenario: Admin mode
- **WHEN** the directory is in admin mode
- **THEN** a tile of a business with `hasCatalog` `false` opens the detail dialog, and a tile of a business with `hasCatalog` `true` opens its store page in admin mode, where "Información del negocio" holds the hours editor and the "Recibir pedidos hoy" switch

#### Scenario: Keyboard (003 AC-5.7)
- **WHEN** the user moves through the page with the keyboard
- **THEN** the tile can be reached and opened, with the accessible name "Ver catálogo de {nombre}" when it opens a store page, and "Ver detalles de {nombre}" when it opens the dialog

### Requirement: Store page address
A business with a published catalog SHALL have a store page at `/store/{id}`, where `{id}` is its id, and also at `/store/{name}` when it has a store name. Its store address SHALL be the one with the name when it has one, and the one with the id otherwise. Opening either address directly, reloading it, or moving to it with the browser's back and forward buttons SHALL show the same page. Any other path SHALL show the directory. In admin mode the address SHALL keep the `admin` query parameter.

#### Scenario: Opening from a tile
- **WHEN** the user activates the tile of a business with `hasCatalog` `true`
- **THEN** the page address becomes its store address, the store page is shown from its top, and the directory is no longer visible

#### Scenario: Opening from a tile in admin mode
- **WHEN** the user activates the tile of a business with `hasCatalog` `true` in admin mode
- **THEN** the page address becomes its store address with `?admin`, and the store page is shown in admin mode

#### Scenario: Opening the address directly
- **WHEN** a person opens or reloads `/store/{id}` of a business with a published catalog
- **THEN** the store page of that business is shown

#### Scenario: Opening the address with a name
- **WHEN** a person opens or reloads `/store/coffe_cake`, and an active business with a published catalog has the store name `coffe_cake`
- **THEN** the store page of that business is shown, and the address stays `/store/coffe_cake`

#### Scenario: A name written with capital letters
- **WHEN** a person opens `/store/Coffe_Cake`
- **THEN** the store page of the business named `coffe_cake` is shown, since a capital letter counts as the small one, as on Instagram

#### Scenario: The address with the id of a business with a name
- **WHEN** a person opens or reloads `/store/{id}` of a business that also has a store name
- **THEN** its store page is shown, and the address stays `/store/{id}`, so links shared before the name was given keep working

#### Scenario: The same page by either address
- **WHEN** a person adds products on `/store/{id}` and then opens `/store/{name}` of the same business in the same tab
- **THEN** the order is the same, since it is kept per business ("Store page order memory")

#### Scenario: Opening the address directly in admin mode
- **WHEN** a person opens or reloads `/store/{id}?admin` or `/store/{name}?admin` of a business with a published catalog
- **THEN** the store page of that business is shown in admin mode

#### Scenario: Any other path
- **WHEN** a person opens a path that is neither `/` nor `/store/` followed by one segment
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

### Requirement: Store page states
The store page SHALL always show one of: the page, "Cargando…", the not-found message, or the load error with "Reintentar". A load SHALL be retried automatically like the directory's list, except when the business is not found.

#### Scenario: Loading
- **WHEN** the business list or the catalog has not arrived yet
- **THEN** "Cargando…" is shown

#### Scenario: Load error
- **WHEN** the business list or the catalog fails after its automatic retries
- **THEN** "No pudimos cargar el catálogo. Inténtalo de nuevo." and a "Reintentar" button are shown, with no technical detail, and "Reintentar" loads both again

#### Scenario: Not found
- **WHEN** the address holds a business id and the list has no active business with it, or holds anything else and no active business has it as its store name, or the catalog route answers `404`
- **THEN** "No encontramos este negocio" and the link "Ver todos los negocios" to `/` are shown at once, with no automatic retry

#### Scenario: A name that was changed
- **WHEN** a person opens `/store/{name}` with a name that a business had before it was changed or removed
- **THEN** the not-found message is shown, as for any name no business has

#### Scenario: Not found in admin mode
- **WHEN** the not-found message is shown in admin mode
- **THEN** the link "Ver todos los negocios" leads to `/?admin`, and the directory is shown in admin mode

#### Scenario: No catalog
- **WHEN** the business is active and its catalog has no products
- **THEN** its header, with only the name ("Store page header"), and its summary are shown, "Información del negocio" still opens the dialog, and "Este negocio aún no tiene catálogo." takes the place of the catalog, with no category bar, no order panel, and no bar at the bottom

#### Scenario: Data freshness
- **WHEN** a catalog is published or a business changes
- **THEN** the change is visible the next time a person loads the store page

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
| A page or URL for a business without a published catalog, search or category kept in the URL | Those businesses open in a dialog. A business with a catalog has its store page at `/store/{id}`, and at `/store/{name}` when it has a store name ("Store page address"). |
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
