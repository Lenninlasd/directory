## MODIFIED Requirements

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
The system SHALL let the user filter businesses by typing in a search field. It SHALL match the typed text against the business name and category, ignoring letter case, accents, and leading and trailing spaces, SHALL filter the list already loaded in the browser, and SHALL highlight the matched text. Until the field first gets focus, its placeholder SHALL show example questions for the assistant, one after another, as if someone were typing them. A pause or Enter SHALL ask the assistant, as defined by "Assistant runs" of the directory-assistant spec.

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
| Extended business attributes | Logo, cover image, photos, exact address, coordinates, email, catalog link, home delivery flag, payment methods, verification status. They need API and data model changes. Coordinates are stored by the import but never shown (business-import spec). Products and prices are shown on the store page ("Store page catalog"), and on a tile only for the product the assistant cites ("Business tile"). |
| Online payment, order tracking, or orders received or stored by the site | An order is a WhatsApp message the visitor sends ("Store page order message"). The site keeps the order only in the visitor's browser tab ("Store page order memory"). |
| Searching or filtering inside a catalog | The category bar only scrolls to a section. |
| A confirmation dialog for leaving the site | |
| Managing businesses or categories through the product, except opening hours in admin mode and catalogs through the admin catalog routes | The team loads all other business data with the import command (business-import spec). Categories are free text. Opening hours are edited as defined in the business-editing spec. Catalogs are imported, reviewed, and published as defined in the business-catalog spec. |
| Business owner accounts and ownership claims | |
| User accounts, login, favorites, reviews, ratings | Admin mode uses one shared key, not an account. |
| Embedded maps, directions, choosing a delivery address | The header only names the area. The dialog and the store page only link to the business's own Google Maps listing ("Maps link"). |
| Interface languages other than Spanish | |
| Analytics and usage tracking | The assistant's log line holds only counts, never what a visitor typed ("Assistant log line" of the directory-assistant spec). |
| Dark mode | |

#### Scenario: A change proposes an excluded feature
- **WHEN** a change adds a feature from the table
- **THEN** the same change removes its row from the table and specifies the new behavior as requirements
