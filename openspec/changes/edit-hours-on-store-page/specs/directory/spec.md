## MODIFIED Requirements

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
- **THEN** its tile is a link to `/store/{id}`, or to `/store/{id}?admin` in admin mode, so it can be opened in a new tab or copied like any link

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

### Requirement: Store page address
A business with a published catalog SHALL have a store page at `/store/{id}`, where `{id}` is its id. Opening that address directly, reloading it, or moving to it with the browser's back and forward buttons SHALL show the same page. Any other path SHALL show the directory. In admin mode the address SHALL keep the `admin` query parameter.

#### Scenario: Opening from a tile
- **WHEN** the user activates the tile of a business with `hasCatalog` `true`
- **THEN** the page address becomes `/store/{id}`, the store page is shown from its top, and the directory is no longer visible

#### Scenario: Opening from a tile in admin mode
- **WHEN** the user activates the tile of a business with `hasCatalog` `true` in admin mode
- **THEN** the page address becomes `/store/{id}?admin`, and the store page is shown in admin mode

#### Scenario: Opening the address directly
- **WHEN** a person opens or reloads `/store/{id}` of a business with a published catalog
- **THEN** the store page of that business is shown

#### Scenario: Opening the address directly in admin mode
- **WHEN** a person opens or reloads `/store/{id}?admin` of a business with a published catalog
- **THEN** the store page of that business is shown in admin mode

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

#### Scenario: The back link in admin mode
- **WHEN** the user opened `/store/{id}?admin` directly and activates "Volver al directorio"
- **THEN** the address becomes `/?admin`, and the directory is shown in admin mode, from its top with "Todos" selected and an empty search

#### Scenario: Going forward
- **WHEN** the user went back from a store page and then goes forward
- **THEN** the same store page is shown again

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

#### Scenario: Not found in admin mode
- **WHEN** the not-found message is shown in admin mode
- **THEN** the link "Ver todos los negocios" leads to `/?admin`, and the directory is shown in admin mode

#### Scenario: No catalog
- **WHEN** the business is active and its catalog has no products
- **THEN** its header, with only the name ("Store page header"), and its summary are shown, "Información del negocio" still opens the dialog, and "Este negocio aún no tiene catálogo." takes the place of the catalog, with no category bar, no order panel, and no bar at the bottom

#### Scenario: Data freshness
- **WHEN** a catalog is published or a business changes
- **THEN** the change is visible the next time a person loads the store page
