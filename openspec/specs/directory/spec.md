# directory Specification

## Purpose
A public directory where residents and visitors of Alameda del Río (Barranquilla, Colombia) browse local businesses, find one by search or category, open its details, and start a WhatsApp conversation with it, without an account. Phones are the main device and desktop browsers are supported. Ids in parentheses, such as (001 AC-1.1), name the acceptance criterion of the archived spec that a scenario came from.

## Requirements

### Requirement: Public access without an account
The directory SHALL be open to anyone without an account or login, and SHALL NOT collect personal data from visitors. It shows only public information of active businesses, never their private fields (business-import spec). What a visitor types SHALL leave the browser only to ask the assistant, as defined by "Assistant privacy" of the directory-assistant spec.

#### Scenario: Opening the directory (001 section 3)
- **WHEN** a person opens the directory for the first time
- **THEN** the businesses are shown without any sign-up, login, or consent step

#### Scenario: No visitor data in logs (001 plan section 3)
- **WHEN** the API handles a request
- **THEN** its logs contain no request headers and no client IP address

#### Scenario: What the visitor types leaves the site
- **WHEN** the search field has 3 characters or more and the visitor stops typing for 750 ms or presses Enter
- **THEN** the text is sent to the assistant route, which sends it to Voyage AI and to Anthropic, and Voyage AI may use it to train its models
- **AND** this includes half-typed text and names that the local filter already found

#### Scenario: Short text stays in the browser
- **WHEN** the search field has fewer than 3 characters after trimming
- **THEN** its text is not sent anywhere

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

### Requirement: WhatsApp number validity
A WhatsApp number SHALL be valid when, after removing spaces, dashes, parentheses, and a leading `+`, it has 8 to 15 digits and does not start with `0`. Numbers are stored with the country code. The API SHALL return a valid number as digits only, and `null` for a missing or invalid one.

#### Scenario: A valid number with separators (001 AC-2.5)
- **WHEN** a business has the stored number `+57 (300) 123-4567`
- **THEN** the API returns `"whatsappNumber": "573001234567"`

#### Scenario: An invalid number (001 AC-2.5, 001 EC-5)
- **WHEN** a business has a stored number with letters, fewer than 8 digits, more than 15 digits, or a leading `0`
- **THEN** the API returns `"whatsappNumber": null`

#### Scenario: A missing number
- **WHEN** a business has no stored number
- **THEN** the API returns `"whatsappNumber": null`

### Requirement: Business order
The system SHALL order businesses from the most recently created to the least recently created. Ties SHALL be ordered alphabetically by name with Spanish rules, and then by id, so the order is always the same. The screen SHALL keep the order the API returns, except for the businesses the assistant adds at the end of the results ("Full list").

#### Scenario: Newest first (001 AC-5.1)
- **WHEN** two businesses were created at different times
- **THEN** the more recent one comes first

#### Scenario: Same creation time (001 AC-5.2, 001 EC-6)
- **WHEN** two businesses share the same creation time
- **THEN** they are ordered alphabetically by name, and by id if the names are equal

#### Scenario: Lists on the screen keep the order (003 AC-6.3, 003 AC-7.1)
- **WHEN** the featured section shows businesses, or the full list shows the businesses that match
- **THEN** they appear in the order the API returned them

### Requirement: Loading state
While the list is loading, the system SHALL display a loading indicator with the text "Cargando…".

#### Scenario: The list is loading (001 AC-1.3)
- **WHEN** the directory has requested the list and has no response yet
- **THEN** the text "Cargando…" is shown

### Requirement: Loading failures
If loading the list fails, the system SHALL retry automatically up to 2 times, about 1 second apart. If the retries fail, it SHALL display an error message with a retry button, and SHALL NOT display technical details.

#### Scenario: Automatic retries (001 AC-6.1, 001 EC-2)
- **WHEN** a load fails
- **THEN** the system tries again up to 2 times, about 1 second apart, before showing an error

#### Scenario: Error message (001 AC-6.2)
- **WHEN** all automatic retries fail
- **THEN** the message "No pudimos cargar los negocios. Inténtalo de nuevo." and a "Reintentar" button are shown

#### Scenario: Manual retry (001 AC-6.3)
- **WHEN** the user activates "Reintentar"
- **THEN** the system loads the list again

#### Scenario: No technical details (001 AC-6.4)
- **WHEN** the error message is shown
- **THEN** no status code, exception text, or other technical detail is visible

#### Scenario: Connection lost while loading (001 EC-3)
- **WHEN** the user loses connection while the list is loading
- **THEN** it is treated as a loading failure

### Requirement: Empty state
If there are no active businesses, the system SHALL display the message "Aún no hay negocios disponibles".

#### Scenario: No businesses (001 AC-7.1, 001 EC-1)
- **WHEN** the list loads and has no businesses
- **THEN** the message "Aún no hay negocios disponibles" is shown

### Requirement: Always a visible state
Temporary failures SHALL NOT leave the user on a blank screen. The user SHALL always see content, the loading state, the empty state, or the error with a retry action.

#### Scenario: Any moment of a visit (001 NFR-4)
- **WHEN** the directory is open, in any state of the load
- **THEN** exactly one of these is shown: the businesses, "Cargando…", the empty message, or the error with "Reintentar"

### Requirement: Screen layout
The screen SHALL have a header that stays visible while scrolling, with the title "Negocios en Alameda del Río" as plain text. While the list is loaded and not empty, the header SHALL also hold the search field, and below it the screen SHALL show, in this order, the category filter, the featured section, the assistant section of the directory-assistant spec, and the full list.

#### Scenario: Header (003 AC-1.1)
- **WHEN** the user scrolls the page
- **THEN** the header with the title stays visible at the top
- **AND** the title is not interactive and uses no delivery wording such as "Entregar en"

#### Scenario: Loaded with businesses (003 AC-1.2)
- **WHEN** the list is loaded and not empty
- **THEN** the header contains the search field
- **AND** the category filter, the featured section, and the full list follow in that order

#### Scenario: Searching with 3 characters or more
- **WHEN** the search field has 3 characters or more after trimming
- **THEN** the assistant section is shown between the category filter and the full list

#### Scenario: Loading, failed, or empty (003 AC-1.3)
- **WHEN** the list is loading, has failed, or is empty
- **THEN** the header title and the matching state are shown, without the search field, the category filter, or the sections

#### Scenario: Headings and landmark (003 AC-1.4)
- **WHEN** assistive technology reads the page
- **THEN** the title is the main heading, section titles are second-level headings, and business names on tiles are third-level headings
- **AND** the assistant section, which shows no title, is a region named as in "Assistant accessibility" of the directory-assistant spec
- **AND** the content below the header is the main landmark

### Requirement: Search
The system SHALL let the user filter businesses by typing in a search field. It SHALL match the typed text against the business name and category, ignoring letter case, accents, and leading and trailing spaces, SHALL filter the list already loaded in the browser, and SHALL highlight the matched text. Until the field first gets focus, its placeholder SHALL show example questions for the assistant. A pause or Enter SHALL ask the assistant (directory-assistant spec, "Assistant runs").

#### Scenario: Match by name (003 AC-2.1, 003 AC-2.2)
- **WHEN** the user types "cafe"
- **THEN** "Café del Río" is shown and businesses whose name and category do not contain the text are hidden

#### Scenario: Match by category (003 AC-2.1)
- **WHEN** the user types "panaderia"
- **THEN** businesses whose category is "Panadería" are shown

#### Scenario: The letter ñ (003 plan D-8)
- **WHEN** the user types "pena"
- **THEN** a business named "Peña" is shown

#### Scenario: The location is not searched (003 AC-2.1)
- **WHEN** the user types text that appears only in a location summary, such as "Torre 4"
- **THEN** that business is not matched

#### Scenario: No request while typing (003 AC-2.3)
- **WHEN** the user types in the search field
- **THEN** the list is filtered in the browser on every key, and the only request sent is the assistant's, after a pause or on Enter

#### Scenario: Asking the assistant
- **WHEN** the search field has 3 characters or more and the user stops typing for 750 ms or presses Enter
- **THEN** the assistant is asked, as defined by "Assistant runs" of the directory-assistant spec

#### Scenario: Search key on phones
- **WHEN** the search field has focus on a phone
- **THEN** the keyboard shows a search key, and pressing it acts as Enter

#### Scenario: Highlight
- **WHEN** the user types "cafe"
- **THEN** in the tile of "Café del Río" the letters "Café" are highlighted, as they appear in the name, and a match in the category is highlighted the same way

#### Scenario: Highlight with accents and ñ
- **WHEN** the user types "pena"
- **THEN** the letters "Peña" of a business named "Peña" are highlighted

#### Scenario: Highlight and assistive technology
- **WHEN** a tile has highlighted text
- **THEN** its accessible name is the same as without the highlight, and the highlighted text meets the AA contrast ratio

#### Scenario: Empty search (003 AC-2.4)
- **WHEN** the search field is empty or has only spaces
- **THEN** the list is not filtered by text

#### Scenario: Name and clear button (003 AC-2.5)
- **WHEN** the search field has text
- **THEN** a button with the accessible name "Borrar búsqueda" is shown, and activating it empties the field
- **AND** the field has the accessible name "Buscar negocios"

#### Scenario: Example questions
- **WHEN** the directory loads and the user has not focused the search field yet
- **THEN** its placeholder types the first example question of "Interface text" one character at a time, keeps it complete for 3 seconds, types the next one, and starts again after the last

#### Scenario: Example questions start nothing
- **WHEN** an example question is shown
- **THEN** the search field is still empty: the list is not filtered, and the assistant is not asked

#### Scenario: Example questions stop
- **WHEN** the search field gets focus for the first time
- **THEN** the placeholder shows the current example question, complete, and stops changing until the page is loaded again

#### Scenario: Example questions with reduced motion
- **WHEN** the system setting for reduced motion is on as the directory loads
- **THEN** the placeholder is the fixed text of "Interface text", and nothing is typed

### Requirement: Category filter
The system SHALL display one filter option per category among the loaded businesses, preceded by the option "Todos". Selecting an option SHALL show only the businesses of that category in the full list. Only one option is selected at a time. While the search field has text, the options of categories with no business in the results of "Full list" SHALL be disabled. The selected category SHALL NOT be sent to the assistant.

#### Scenario: One option per category (003 AC-3.1, 003 EC-4)
- **WHEN** businesses use the categories "Cafetería", "cafeteria", and " Cafeteria "
- **THEN** they count as one category with one option, since case, accents, and surrounding spaces are ignored

#### Scenario: Option order (003 AC-3.2)
- **WHEN** the options are shown
- **THEN** "Todos" is first and the categories follow alphabetically with Spanish rules, for example "Alimentos", "Educación", "Ferretería", "Óptica", "Panadería"

#### Scenario: Opening the directory (003 AC-3.3)
- **WHEN** the user opens the directory
- **THEN** "Todos" is selected

#### Scenario: Selecting a category (003 AC-3.4, 003 AC-3.6)
- **WHEN** the user selects a category option
- **THEN** only businesses of that category are shown, and that option is the only one marked as selected

#### Scenario: Back to all (003 AC-3.5)
- **WHEN** the user selects the option that is already selected, or selects "Todos"
- **THEN** businesses of every category are shown

#### Scenario: Category and search together (003 AC-3.7)
- **WHEN** the search field has text and the user then selects a category
- **THEN** only the results of that category are shown, whether the text matched them or the assistant cited them

#### Scenario: Typing returns to all
- **WHEN** a category is selected and the user changes the text of the search field, or clears it
- **THEN** "Todos" is selected, so a search always starts over every category

#### Scenario: Categories without results
- **WHEN** the user types "barberia" and every result is a business of the category "Barbería"
- **THEN** only "Todos" and "Barbería" can be selected, and the other options stay in their place, dimmed and disabled, for assistive technology too

#### Scenario: The assistant adds a category
- **WHEN** the assistant's answer adds a business of a category that had no result
- **THEN** the option of that category can be selected, and no option that could be selected is disabled by the answer

#### Scenario: What is never disabled
- **WHEN** the search field is empty, or an option is "Todos" or the selected one
- **THEN** that option can be activated

#### Scenario: The assistant ignores the category
- **WHEN** the user selects a category while the assistant is answering, or after it answered
- **THEN** the assistant receives no category, the run neither starts again nor is canceled, its text stays as it is, and only the tiles are filtered

#### Scenario: Option content and state (003 AC-3.8)
- **WHEN** an option is shown
- **THEN** it displays the category icon and name, and exposes whether it is selected to assistive technology

#### Scenario: Option labels (003 AC-3.11, 003 EC-11)
- **WHEN** an option is shown
- **THEN** its label is the supported category name, or for an unsupported category the spelling of the first business of that category in list order
- **AND** the label is shown in full, wrapping to two lines if needed, never cut with an ellipsis

#### Scenario: Many categories on a narrow screen (003 AC-3.9, 003 EC-7)
- **WHEN** the options do not fit the width of the screen
- **THEN** they scroll horizontally instead of wrapping onto many lines

#### Scenario: The selected category disappears (003 AC-3.10, 003 EC-8)
- **WHEN** the list is loaded again and the selected category no longer exists
- **THEN** "Todos" is selected

### Requirement: Category visual identity
The system SHALL give each supported category its own icon and color, matching a business category to a supported one while ignoring case, accents, and surrounding spaces. Category icons are decorative.

#### Scenario: Supported categories (003 section 7)
- **WHEN** a business category matches a row of this table
- **THEN** it is shown with that row's icon and color family

| Category | Icon | Color family |
|---|---|---|
| Alimentos | Basket | Lime / green |
| Belleza | Sparkles | Pink |
| Cafetería | Coffee cup | Amber / brown |
| Comida | Fork and knife | Orange / red |
| Deportes | Dumbbell | Emerald |
| Educación | Book | Sky / indigo |
| Farmacia | Pill | Red |
| Ferretería | Wrench | Slate |
| Floristería | Flower | Fuchsia |
| Lavandería | Shirt | Cyan / blue |
| Mascotas | Paw | Violet |
| Mercado | Shopping cart | Green |
| Panadería | Bread | Yellow / orange |
| Postres | Cake | Rose |
| Tecnología | Phone | Zinc |
| Any other category (fallback) | Tag | Teal |

#### Scenario: A supported category (003 AC-4.1, 003 AC-4.2)
- **WHEN** a business has the category "ferreteria"
- **THEN** it is shown with the wrench icon and the slate color of "Ferretería"

#### Scenario: An unsupported category (003 AC-4.3, 003 EC-3)
- **WHEN** a business category matches no supported category
- **THEN** the tag icon and teal color are used, and the business is still displayed and filterable

#### Scenario: Icons never replace the name (003 AC-4.4)
- **WHEN** a category icon is shown
- **THEN** the category name is displayed as text next to it, and the icon is hidden from assistive technology

#### Scenario: Two shades per category (003 section 7)
- **WHEN** a category color is used
- **THEN** a strong shade fills the tile and dialog cover, and a light shade sits behind the icon of its filter option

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

### Requirement: Store type label
The system SHALL show whether a business operates from a physical store: "En tienda" with a store icon, or "Solo domicilios" with a delivery icon. The label SHALL appear as a badge on the tile cover and in the detail dialog.

#### Scenario: A business with a physical store (001 AC-3.1, 003 AC-5.2)
- **WHEN** a business operates from a physical store
- **THEN** the badge reads "En tienda"

#### Scenario: A delivery-only business (001 AC-3.2, 003 AC-5.2)
- **WHEN** a business does not operate from a physical store
- **THEN** the badge reads "Solo domicilios"

### Requirement: WhatsApp contact
While a business has a valid WhatsApp number, the system SHALL offer a WhatsApp contact button on its tile, in its dialog, and in the information dialog of its store page. Activating it SHALL open a WhatsApp conversation with that number and the prefilled greeting "Hola, te encontré en el directorio de Alameda del Río", which does not include the business name.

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
- **THEN** it is a dark brown button of the store page's look with that text and no glyph
- **AND** it opens a WhatsApp conversation with the business's number and the order message of "Store page order message" in place of the greeting

### Requirement: Featured section
While "Todos" is selected, the search field is empty, and at least one loaded business has a physical store, the system SHALL display the section "Visítalos en su tienda", with the subtitle "Negocios con local físico", showing those businesses as tiles in a horizontal row.

#### Scenario: Browsing everything (003 AC-6.1)
- **WHEN** no category is selected and the search field is empty
- **THEN** the section shows every business with a physical store

#### Scenario: A filter is active (003 AC-6.2)
- **WHEN** a category is selected or the search field has text
- **THEN** the featured section is hidden, so results are not shown twice

#### Scenario: No business has a store (003 AC-6.1)
- **WHEN** no loaded business has a physical store
- **THEN** the featured section is not shown

### Requirement: Full list
The system SHALL display the results of the current search and category as one list of tiles, under a title and a count. The results SHALL be the businesses that match the search text, followed by the businesses the assistant cites that are not among them, and the selected category SHALL filter both. With no results, it SHALL display a no-results message in place of the featured section and the list, except while the assistant section is shown.

#### Scenario: Matching businesses (003 AC-7.1)
- **WHEN** a search or a category is active
- **THEN** every business that matches is shown as a tile

#### Scenario: The assistant adds businesses
- **WHEN** the text matches two businesses and the assistant's final event carries the cards of one of them and of a third business
- **THEN** the list shows the two that match, in their order, and then the third, so no tile already shown changes its place in the list

#### Scenario: The same business from both
- **WHEN** the assistant cites a business that the text already matches
- **THEN** the business has one tile and counts once

#### Scenario: Several businesses added
- **WHEN** the assistant adds more than one business
- **THEN** they follow the matches in the order the assistant cited them

#### Scenario: A cited business that is not loaded
- **WHEN** the assistant cites a business that is not in the list the browser loaded
- **THEN** it gets no tile

#### Scenario: Typing again removes what the assistant added
- **WHEN** the user changes the text while the list shows businesses the assistant added
- **THEN** they leave the list at once, with the answer, and the businesses that match the new text are shown

#### Scenario: Section title (003 AC-7.2)
- **WHEN** the search field is empty and "Todos" is selected
- **THEN** the title is "Todos los negocios", and while a category is selected the title is the category name

#### Scenario: Section title while searching
- **WHEN** the search field has text
- **THEN** the title is "Resultados", whether or not a category is selected

#### Scenario: Count (003 AC-7.3)
- **WHEN** the number of businesses in the list changes, by typing, by a category, or by the assistant's answer
- **THEN** the text under the title reads "1 negocio" or "{n} negocios", and the change is announced to screen readers

#### Scenario: Columns (003 AC-7.4)
- **WHEN** the list is shown on a phone
- **THEN** it has one column, and it has more columns on wider screens

#### Scenario: Nothing matches (003 AC-7.5, 003 EC-1, 003 EC-2)
- **WHEN** no business matches the current search and category, and the assistant section is not shown
- **THEN** "No encontramos negocios" and "Prueba con otra búsqueda o categoría." are shown
- **AND** the search field and the category filter stay visible, and a selected category stays selected

#### Scenario: Nothing matches while the assistant is shown
- **WHEN** the list has no results and the assistant section is shown
- **THEN** no list, title, count, or no-results message is shown, since the assistant section says what is happening or what was found
- **AND** the search field and the category filter stay visible

#### Scenario: Only one business (003 EC-10)
- **WHEN** only one business is loaded
- **THEN** the filter shows "Todos" and one option, the count reads "1 negocio", and the featured section appears only if that business has a store

### Requirement: Business detail dialog
When the user opens the tile of a business with `hasCatalog` `false`, the system SHALL display a modal dialog with a short cover in the category color and icon, the full business name as its title, the category, the store type badge, the "Business description", a "Ubicación" row with the full location summary and its "Maps link", and the rows of "Detail dialog hours and website rows". It SHALL NOT display any other business attribute.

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

### Requirement: Interface text
All interface text SHALL be in Spanish, with the exact wording of the table in the first scenario. Everything else (specs, code, and API field names) is in English. Admin mode text is defined in the business-editing spec, and the assistant's text in "Assistant text" of the directory-assistant spec.

#### Scenario: Wording table (001 section 3, 003 section 6)
- **WHEN** the directory shows a text for one of the places in this table
- **THEN** it is exactly the text of that row, with the same wording and characters

| Where | Text |
|---|---|
| Header title | "Negocios en Alameda del Río" |
| Loading | "Cargando…" |
| Load error and its button | "No pudimos cargar los negocios. Inténtalo de nuevo." / "Reintentar" |
| No businesses at all | "Aún no hay negocios disponibles" |
| Search field example questions, in order | "¿Quién vende pizza hawaiana?" / "¿Qué barbería está abierta ahora?" / "¿Dónde hay comida rápida?" / "¿Quién corta la barba más barato?" |
| Search field placeholder, with reduced motion | "Buscar negocios o categorías" |
| Search field accessible name | "Buscar negocios" |
| Search clear button accessible name | "Borrar búsqueda" |
| Category filter accessible name | "Categorías" |
| "All categories" option | "Todos" |
| Featured section title and subtitle | "Visítalos en su tienda" / "Negocios con local físico" |
| Full list title | "Todos los negocios", or the selected category name, while the search field is empty |
| Full list title while searching | "Resultados" |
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

### Requirement: Performance
On a typical mobile connection, the list SHALL be visible within about 3 seconds. With up to a few hundred businesses, search and category results SHALL update with no noticeable delay on a mid-range phone.

#### Scenario: First load (001 NFR-1)
- **WHEN** a person opens the directory on a typical mobile connection
- **THEN** the list is visible within about 3 seconds

#### Scenario: Instant filtering (003 NFR-8)
- **WHEN** the user types in the search field or selects a category with a few hundred businesses loaded
- **THEN** the results update with no noticeable delay on a mid-range phone

### Requirement: Responsive layout
The directory SHALL be designed mobile-first, usable on screens down to 320 px wide, and SHALL also work on desktop browsers.

#### Scenario: A 320 px wide screen (001 NFR-2)
- **WHEN** the directory is shown on a 320 px wide screen
- **THEN** every part is usable and nothing overflows the screen

#### Scenario: A desktop browser (001 NFR-2)
- **WHEN** the directory is shown in a desktop browser
- **THEN** it works and uses the wider layout

### Requirement: Accessibility
The directory SHALL meet WCAG 2.1 level AA, including keyboard operation, an accessible name for every button, and sufficient contrast for all text. No text SHALL be drawn directly on a category color.

#### Scenario: Keyboard only (001 NFR-3)
- **WHEN** a person uses the directory with only the keyboard
- **THEN** every action can be reached and done

#### Scenario: Text contrast (001 NFR-3, 003 NFR-6)
- **WHEN** any text is shown, including the badge on a cover
- **THEN** it meets the AA contrast ratio against its background

#### Scenario: Decorative cover icons (003 NFR-6)
- **WHEN** a large icon is shown on a cover
- **THEN** it is decorative and is exempt from the text contrast rule

### Requirement: Reduced motion
While the user's system asks for reduced motion, the system SHALL NOT animate the dialog or the tiles.

#### Scenario: Reduced motion is on (003 NFR-9)
- **WHEN** the system setting for reduced motion is on
- **THEN** tiles do not zoom or transition, and the dialog opens and closes without animation

### Requirement: Data freshness
Changes to business data SHALL appear the next time the list is loaded. Real-time updates are not required.

#### Scenario: A business changes (001 NFR-5)
- **WHEN** a business is added, changed, or deactivated
- **THEN** the change is visible the next time a person loads the directory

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

### Requirement: Website validity
A stored website SHALL be valid when it is an absolute URL with the `https` scheme. The API SHALL return a valid website as `websiteUrl`, and `null` for a missing or invalid one.

#### Scenario: A valid website
- **WHEN** a business has the stored website `https://example.com/panaderia`
- **THEN** the API returns `"websiteUrl": "https://example.com/panaderia"`

#### Scenario: An invalid or missing website
- **WHEN** a business has no stored website, or one without a scheme, such as `example.com/panaderia`, or with another scheme, such as `http://example.com` or `javascript:alert(1)`
- **THEN** the API returns `"websiteUrl": null`

### Requirement: Opening hours validity
The API SHALL return a business's weekly hours as `openingHours`, a list of ranges ordered by day and then by opening time. A range has `dayOfWeek` (1 is Monday, 7 is Sunday), `opens`, and `closes`. Times are `HH:MM` in 24-hour format, `closes` is later than `opens`, and `closes` can be `"24:00"` for midnight. A day can have several ranges. For missing hours, or stored hours with any invalid range, the API SHALL return `[]`.

#### Scenario: Valid hours
- **WHEN** a business has stored the ranges Tuesday `09:00` to `17:00`, Monday `14:00` to `18:00`, and Monday `08:00` to `12:00`
- **THEN** `openingHours` is `[ { "dayOfWeek": 1, "opens": "08:00", "closes": "12:00" }, { "dayOfWeek": 1, "opens": "14:00", "closes": "18:00" }, { "dayOfWeek": 2, "opens": "09:00", "closes": "17:00" } ]`

#### Scenario: Missing hours
- **WHEN** a business has no stored hours
- **THEN** the API returns `"openingHours": []`

#### Scenario: Invalid hours
- **WHEN** the stored hours are not a list of ranges, or contain a range with a day outside 1 to 7, a time that is not `HH:MM`, or a closing time that is not later than its opening time
- **THEN** the API returns `"openingHours": []`, so the directory never shows partly wrong hours

### Requirement: Opening hours display
The "Horario" row SHALL list the week from Monday to Sunday, one line per group of consecutive days with the same hours, as `{días} · {horas}`. A day's hours are its ranges as `{apertura} – {cierre}`, joined by " y ", or "Cerrado" when the day has none. A group is labeled with its day name, two names joined by " y ", or its first and last names joined by " a ", with only the first word capitalized.

#### Scenario: A typical week
- **WHEN** a business opens Monday to Friday from `08:00` to `18:00`, Saturday from `08:00` to `12:00`, and has no range on Sunday
- **THEN** the row shows "Lunes a viernes · 8:00 a. m. – 6:00 p. m.", "Sábado · 8:00 a. m. – 12:00 p. m.", and "Domingo · Cerrado", in that order

#### Scenario: Two days and several ranges
- **WHEN** Saturday and Sunday both open from `08:00` to `12:00` and from `14:00` to `24:00`
- **THEN** their line reads "Sábado y domingo · 8:00 a. m. – 12:00 p. m. y 2:00 p. m. – 12:00 a. m."

#### Scenario: Times in 12-hour format
- **WHEN** a time is shown
- **THEN** it has the hour without a leading zero, two-digit minutes, and "a. m." or "p. m.": `07:00` is "7:00 a. m.", `12:00` is "12:00 p. m.", `18:30` is "6:30 p. m.", and both `00:00` and `24:00` are "12:00 a. m."

### Requirement: Website link
The "Página web" row SHALL show a link whose text is the website without its `https://` prefix and without a trailing slash, followed by an external-link icon that screen readers ignore. Activating the link SHALL open the website in a new tab, with no confirmation step.

#### Scenario: Link text
- **WHEN** the website is `https://example.com/panaderia/`
- **THEN** the link text reads "example.com/panaderia", followed by the icon

#### Scenario: Opening the website
- **WHEN** the user activates the link
- **THEN** the website opens in a new tab, and the directory stays open with the dialog where the user left it

### Requirement: Maps link validity
A stored Maps link SHALL be valid when it is an absolute URL with the `https` scheme, the host `www.google.com`, and a path that starts with `/maps/`. The API SHALL return a valid link as `mapsUrl`, and `null` for a missing or invalid one.

#### Scenario: A valid Maps link
- **WHEN** a business has the stored link `https://www.google.com/maps/search/?api=1&query=Panader%C3%ADa&query_place_id=EXAMPLE_PLACE_ID`
- **THEN** the API returns it as `mapsUrl`

#### Scenario: An invalid or missing Maps link
- **WHEN** a business has no stored link, or one with another scheme, such as `http://www.google.com/maps/` or `javascript:alert(1)`, another host, such as `https://maps.app.goo.gl/abc` or `https://example.com/maps/`, or another path, such as `https://www.google.com/search?q=panaderia`
- **THEN** the API returns `"mapsUrl": null`

### Requirement: Instagram link validity
A stored Instagram link SHALL be valid when it is exactly `https://www.instagram.com/{handle}/`, where the handle has 1 to 30 letters, digits, periods, or underscores. The API SHALL return a valid link as `instagramUrl`, and `null` for a missing or invalid one.

#### Scenario: A valid Instagram link
- **WHEN** a business has the stored link `https://www.instagram.com/example.panaderia/`
- **THEN** the API returns it as `instagramUrl`

#### Scenario: An invalid or missing Instagram link
- **WHEN** a business has no stored link, or one with another scheme or host, such as `http://www.instagram.com/example/` or `https://instagram.example.com/example/`, a longer path, such as `https://www.instagram.com/p/abc123/`, or a handle with other characters or more than 30 of them
- **THEN** the API returns `"instagramUrl": null`

### Requirement: Description validity
A stored description SHALL be valid when, after removing spaces and line breaks at both ends, it has 1 to 300 characters. The API SHALL return a valid description in that trimmed form as `description`, and `null` for a missing, empty, or longer one.

#### Scenario: A valid description
- **WHEN** a business has the stored description `"  Pan artesanal y tortas por encargo. "`
- **THEN** the API returns `"description": "Pan artesanal y tortas por encargo."`

#### Scenario: An empty, long, or missing description
- **WHEN** a business has no stored description, one with only spaces, or one with more than 300 characters after trimming
- **THEN** the API returns `"description": null`

### Requirement: Maps link
While a business has a Maps link, the "Ubicación" row of the detail dialog SHALL show, below the location summary, a link with the text "Ver en Google Maps", followed by an external-link icon that screen readers ignore. Activating the link SHALL open the business's Google Maps listing in a new tab, with no confirmation step.

#### Scenario: A business with a Maps link
- **WHEN** the dialog opens for a business whose `mapsUrl` is not `null`
- **THEN** the "Ubicación" row shows the location summary and, below it, the link "Ver en Google Maps" with the icon

#### Scenario: A business without a Maps link
- **WHEN** `mapsUrl` is `null`
- **THEN** the "Ubicación" row shows only the location summary, with no link and no text in its place

#### Scenario: Opening the Maps link
- **WHEN** the user activates the link
- **THEN** the listing opens in a new tab, and the directory stays open with the dialog where the user left it

### Requirement: Instagram link
The "Instagram" row SHALL show a link whose text is `@` followed by the handle, followed by an external-link icon that screen readers ignore. Activating the link SHALL open the Instagram profile in a new tab, with no confirmation step.

#### Scenario: Link text
- **WHEN** the Instagram link is `https://www.instagram.com/example.panaderia/`
- **THEN** the link text reads "@example.panaderia", followed by the icon

#### Scenario: Opening the profile
- **WHEN** the user activates the link
- **THEN** the profile opens in a new tab, and the directory stays open with the dialog where the user left it

### Requirement: Business description
While a business has a description, the detail dialog SHALL show it as plain text in a paragraph between the store type badge and the rows, limited to three lines. When the text needs more than three lines, a "Ver más" button below it SHALL show the full text, and its text SHALL then read "Ver menos", which limits it to three lines again. Markup in a description SHALL be shown as text, never interpreted.

#### Scenario: A short description
- **WHEN** the dialog opens for a business whose description fits in three lines
- **THEN** the description is shown in full between the badge and the rows, with no button

#### Scenario: A long description
- **WHEN** the dialog opens for a business whose description needs more than three lines
- **THEN** the dialog shows its first three lines, ending in an ellipsis, and below them a "Ver más" button whose `aria-expanded` is `false`

#### Scenario: Expanding and limiting the description
- **WHEN** the user activates "Ver más"
- **THEN** the full description is shown, the button reads "Ver menos" and its `aria-expanded` is `true`, and keyboard focus stays on it, and activating it again limits the description to three lines

#### Scenario: Another business
- **WHEN** the user expands a description, closes the dialog, and opens another business or the same one again
- **THEN** its description is limited to three lines again

#### Scenario: A business without a description
- **WHEN** `description` is `null`
- **THEN** the dialog shows no paragraph, no button, and no text in their place

#### Scenario: The longest description on a 320 px wide screen
- **WHEN** the dialog opens on a 320 px wide screen for a business with a 300-character description, not expanded
- **THEN** the location row and the WhatsApp button are still visible without scrolling, as in "Business detail dialog"

#### Scenario: Markup in a description
- **WHEN** a description contains text such as `<b>Pan</b>`
- **THEN** the dialog shows those characters as they are, with no bold text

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

#### Scenario: The back link in admin mode
- **WHEN** the user opened `/store/{id}?admin` directly and activates "Volver al directorio"
- **THEN** the address becomes `/?admin`, and the directory is shown in admin mode, from its top with "Todos" selected and an empty search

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
- **THEN** the dialog shows no row and no text for that field, apart from the "Horario" row in admin mode

#### Scenario: Admin mode controls
- **WHEN** the dialog is open in admin mode
- **THEN** the "Horario" row also shows the "Editar con IA" button and, while editing, the key dialog of "Admin mode" and the panel of "Opening hours edit flow" in the business-editing spec, as in the detail dialog
- **AND** the "Recibir pedidos hoy" switch is shown under the row, as defined by "Closed today control" in the business-editing spec

#### Scenario: No hours in admin mode
- **WHEN** the business has no hours and the dialog is open in admin mode
- **THEN** the dialog shows the "Horario" row with "Sin horario registrado" and the "Editar con IA" button

#### Scenario: After saving
- **WHEN** the admin saves new hours in the dialog
- **THEN** "Horario actualizado" is shown in the dialog, and the dialog's "Horario" row, the summary's hours of today, and the hours over the category list show the new week

#### Scenario: Editing with the on-screen keyboard
- **WHEN** the admin edits hours in the dialog and the on-screen keyboard opens
- **THEN** the dialog behaves as the detail dialog does in "Hours editor and the on-screen keyboard" in the business-editing spec: it rests on top of the keyboard with the text box in view, and shows neither "Escribir por WhatsApp" nor "Este negocio no tiene WhatsApp registrado" until the keyboard closes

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
