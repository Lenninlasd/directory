## ADDED Requirements

### Requirement: Closed today update
The API SHALL expose `PUT /businesses/{id}/closed-today`, an editing route, with a body `{ "closedToday": true }` or `{ "closedToday": false }`. `true` SHALL mark the business closed on today's date in Colombia (`America/Bogota`), replacing any earlier date, and `false` SHALL clear the mark. It SHALL never call the model.

#### Scenario: Closing for today
- **WHEN** an authorized client sends `{ "closedToday": true }` for an active business on 2026-12-06 at 21:30 in Colombia, which is 2026-12-07 in UTC
- **THEN** the response is `200` with `{ "closedOn": "2026-12-06" }`, and `GET /businesses` returns that `closedOn` for the business

#### Scenario: Reopening
- **WHEN** an authorized client sends `{ "closedToday": false }`
- **THEN** the response is `200` with `{ "closedOn": null }`, and `GET /businesses` returns `null` for the business

#### Scenario: An invalid body
- **WHEN** an authorized client sends a body that is not JSON, has no `closedToday`, has a value that is not `true` or `false`, or has any other field
- **THEN** the response is `400` with `{ "error": "invalid_closed_today" }`, and nothing is written

#### Scenario: Key and business
- **WHEN** the key is missing or wrong, or the business is unknown or inactive
- **THEN** the route answers as "Admin key" and "Editing an inactive or unknown business" define, and nothing is written

### Requirement: Closed today control
In admin mode, the dialog where the opening hours of a business with `hasCatalog` `true` are edited SHALL show, under its "Horario" row, a switch "Recibir pedidos hoy": on while the business is not closed today, off while it is. Turning it off or on SHALL store the change at once through "Closed today update", asking for the key as "Admin mode" defines.

#### Scenario: Where it is shown
- **WHEN** the detail dialog of a business with `hasCatalog` `true` is open in admin mode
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
