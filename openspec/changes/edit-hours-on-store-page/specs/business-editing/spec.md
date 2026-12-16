## MODIFIED Requirements

### Requirement: Admin mode
The directory SHALL enter admin mode when the page is opened with the `admin` query parameter, and SHALL stay out of it otherwise. Admin mode SHALL only change what the detail dialog and the store page's "Información del negocio" dialog show, and SHALL be kept while moving between the directory and a store page. Its key SHALL be kept only for the current tab and never put in the URL.

#### Scenario: A visitor
- **WHEN** the directory is opened without the `admin` query parameter
- **THEN** no editing control or admin text is shown anywhere

#### Scenario: Opening admin mode
- **WHEN** the directory is opened with `?admin`
- **THEN** the list, search, and filter work as usual, the detail dialog shows the "Editar con IA" button, and a catalog tile opens its store page in admin mode

#### Scenario: A store page in admin mode
- **WHEN** a store page is shown in admin mode
- **THEN** its "Información del negocio" dialog shows the "Editar con IA" button and the "Recibir pedidos hoy" switch, and the rest of the page is as visitors see it

#### Scenario: Entering the key
- **WHEN** the admin activates "Editar con IA" and no key is kept for the tab
- **THEN** a second dialog opens over the dialog that holds the button, titled "Clave de administrador", with a field for the key and a "Continuar" button, and the edit panel opens once a key is entered

#### Scenario: Closing the key dialog
- **WHEN** the admin closes the key dialog without entering a key
- **THEN** the dialog under it is as it was before, and no request is sent

#### Scenario: Key kept for the tab
- **WHEN** the key was accepted and the admin edits another business in the same tab, from the directory or from a store page
- **THEN** the key is not asked for again, and closing the tab forgets it

#### Scenario: Wrong key
- **WHEN** an editing route answers `401`
- **THEN** the kept key is forgotten, the key dialog opens again showing "Clave incorrecta", the request text and any proposal already shown are kept, and the request is sent again once a new key is entered

### Requirement: Closed today control
In admin mode, the dialog where the opening hours of a business with `hasCatalog` `true` are edited SHALL show, under its "Horario" row, a switch "Recibir pedidos hoy": on while the business is not closed today, off while it is. Turning it off or on SHALL store the change at once through "Closed today update", asking for the key as "Admin mode" defines.

#### Scenario: Where it is shown
- **WHEN** the "Información del negocio" dialog of a business with `hasCatalog` `true` is open in admin mode
- **THEN** the switch is shown under the "Horario" row, with its hint below it

#### Scenario: Closing
- **WHEN** the admin turns the switch off and a key is kept for the tab
- **THEN** the switch shows off at once, "Guardando…" is shown and the switch ignores activation until the answer, and on success "Estado actualizado" is shown and the list is loaded again, so the store page shows "Cerrado hoy · …" and the tile "Cerrado"

#### Scenario: Reopening
- **WHEN** the admin turns the switch on
- **THEN** the mark is cleared in the same way, and the store follows its hours again

#### Scenario: An expired mark
- **WHEN** the business was closed on an earlier date
- **THEN** the switch is on

#### Scenario: No key kept
- **WHEN** the admin turns the switch and no key is kept for the tab
- **THEN** the key dialog opens and the switch keeps its position, and the change is stored once a key is entered, or nothing is sent when the key dialog is closed

#### Scenario: Wrong key
- **WHEN** the route answers `401`
- **THEN** the kept key is forgotten, the switch goes back to its position, the key dialog opens again showing "Clave incorrecta", and the change is sent again once a new key is entered

#### Scenario: A failure
- **WHEN** the route fails with any other error, or the network fails
- **THEN** the switch goes back to its position, and "No pudimos cambiar el estado. Inténtalo de nuevo." is shown

#### Scenario: No switch
- **WHEN** the dialog is open outside admin mode, or for a business with `hasCatalog` `false`
- **THEN** it shows no switch

#### Scenario: Accessibility
- **WHEN** assistive technology reads the switch
- **THEN** it is a switch named "Recibir pedidos hoy", announced as on or off, described by its hint, operated with Space or Enter, and it keeps the focus while saving; "Guardando…", "Estado actualizado", and the failure text are announced

#### Scenario: Look
- **WHEN** the switch is shown
- **THEN** its on and off positions differ in the thumb's place and in fill, not in color alone, and the thumb moves without animation when reduced motion is requested

#### Scenario: Wording
- **WHEN** the switch shows a text of this table
- **THEN** it is exactly that text

| Where | Text |
|---|---|
| Switch label | "Recibir pedidos hoy" |
| Hint while on | "Según el horario" |
| Hint while off | "Cerrada por hoy" |
| While saving | "Guardando…" |
| Saved | "Estado actualizado" |
| Failure | "No pudimos cambiar el estado. Inténtalo de nuevo." |
