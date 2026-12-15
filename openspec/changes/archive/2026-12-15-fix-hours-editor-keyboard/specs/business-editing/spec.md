## ADDED Requirements

### Requirement: Hours editor and the on-screen keyboard
While the admin writes in the "¿Qué cambia en el horario?" text box on a phone, the on-screen keyboard SHALL NOT cover the line being written, and the detail dialog SHALL hide its WhatsApp area.

#### Scenario: The keyboard opens
- **WHEN** the text box gets the focus on a phone and the on-screen keyboard opens
- **THEN** the detail dialog rests on top of the keyboard with the text box in view, and the page does not zoom

#### Scenario: The WhatsApp area
- **WHEN** the on-screen keyboard is open over the detail dialog
- **THEN** neither "Escribir por WhatsApp" nor "Este negocio no tiene WhatsApp registrado" is shown

#### Scenario: The keyboard closes
- **WHEN** the on-screen keyboard closes
- **THEN** the detail dialog returns to its usual place and height, with its WhatsApp area
