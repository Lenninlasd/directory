## ADDED Requirements

### Requirement: Product availability switch
In admin mode, each product row of the store page SHALL show a switch "Disponible", on while the product is available and off while it is not. Turning it SHALL store the change at once through "Product availability update" of the business-catalog spec, asking for the key as "Admin mode" defines. The rest of the row SHALL look and work as it does for a visitor.

#### Scenario: Turning a product off
- **WHEN** the admin turns off the switch of "Pan de bono" and a key is kept for the tab
- **THEN** the switch shows off at once, "Guardando…" is shown and the switch ignores activation until the answer, and on success "Guardado" is shown and the catalog is loaded again, so the row shows "Agotado"

#### Scenario: Turning it on again
- **WHEN** the admin turns on the switch of an unavailable product
- **THEN** the change is stored in the same way, and the row is no longer grayed or labeled "Agotado"

#### Scenario: Sizes
- **WHEN** a product is shown with a row per size
- **THEN** each row has its own switch, which changes only that size

#### Scenario: No key kept
- **WHEN** the admin turns a switch and no key is kept for the tab
- **THEN** the key dialog opens and the switch keeps its position, and the change is stored once a key is entered, or nothing is sent when the key dialog is closed

#### Scenario: Wrong key
- **WHEN** the route answers `401`
- **THEN** the kept key is forgotten, the switch goes back to its position, the key dialog opens again showing "Clave incorrecta", and the change is sent again once a new key is entered

#### Scenario: A product no longer published
- **WHEN** the route answers `404`, for example because the catalog was published again in the meantime
- **THEN** the switch goes back to its position, the failure text is shown, and the catalog is loaded again

#### Scenario: A failure
- **WHEN** the route fails with any other error, or the network fails
- **THEN** the switch goes back to its position, and "No pudimos cambiar la disponibilidad. Inténtalo de nuevo." is shown in its row

#### Scenario: Outside admin mode
- **WHEN** the store page is shown outside admin mode
- **THEN** no row shows a switch

#### Scenario: A business without WhatsApp
- **WHEN** the business has no valid WhatsApp number and the store page is in admin mode
- **THEN** the switches are shown, although the rows have no quantity control

#### Scenario: Accessibility
- **WHEN** assistive technology reads a switch
- **THEN** it is a switch named "Disponible: {producto}", with `{producto}` as "Store page quantities" defines, announced as on or off, operated with Space or Enter, at least 44 by 44 px on touch screens, and it keeps the focus while saving; "Guardando…", "Guardado", and the failure text are announced

#### Scenario: Look
- **WHEN** a switch is shown
- **THEN** its on and off positions differ in the thumb's place and in fill, not in color alone, and the thumb moves without animation when reduced motion is requested

#### Scenario: Wording
- **WHEN** the store page in admin mode shows a text of this table
- **THEN** it is exactly that text

| Where | Text |
|---|---|
| Switch label | "Disponible" |
| Switch accessible name | "Disponible: {producto}" |
| While saving | "Guardando…" |
| Saved | "Guardado" |
| Failure | "No pudimos cambiar la disponibilidad. Inténtalo de nuevo." |

## MODIFIED Requirements

### Requirement: Admin mode
The directory SHALL enter admin mode when the page is opened with the `admin` query parameter, and SHALL stay out of it otherwise. Admin mode SHALL only change what the detail dialog and the store page's "Información del negocio" dialog show, and add the switches of "Product availability switch" to the store page's product rows. It SHALL be kept while moving between the directory and a store page. Its key SHALL be kept only for the current tab and never put in the URL.

#### Scenario: A visitor
- **WHEN** the directory is opened without the `admin` query parameter
- **THEN** no editing control or admin text is shown anywhere

#### Scenario: Opening admin mode
- **WHEN** the directory is opened with `?admin`
- **THEN** the list, search, and filter work as usual, the detail dialog shows the "Editar con IA" button, and a catalog tile opens its store page in admin mode

#### Scenario: A store page in admin mode
- **WHEN** a store page is shown in admin mode
- **THEN** its "Información del negocio" dialog shows the "Editar con IA" button, each product row shows its switch "Disponible", and the rest of the page is as visitors see it, ordering included

#### Scenario: Entering the key
- **WHEN** the admin activates "Editar con IA" and no key is kept for the tab
- **THEN** a second dialog opens over the dialog that holds the button, titled "Clave de administrador", with a field for the key and a "Continuar" button, and the edit panel opens once a key is entered

#### Scenario: Closing the key dialog
- **WHEN** the admin closes the key dialog without entering a key
- **THEN** the dialog or the store page under it is as it was before, and no request is sent

#### Scenario: Key kept for the tab
- **WHEN** the key was accepted and the admin edits another business or a product in the same tab, from the directory or from a store page
- **THEN** the key is not asked for again, and closing the tab forgets it

#### Scenario: Wrong key
- **WHEN** an editing route answers `401`
- **THEN** the kept key is forgotten, the key dialog opens again showing "Clave incorrecta", the request text and any proposal already shown are kept, and the request is sent again once a new key is entered
