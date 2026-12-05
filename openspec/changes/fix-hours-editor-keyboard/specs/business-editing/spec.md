## ADDED Requirements

### Requirement: Editing dialogs and the on-screen keyboard
While the on-screen keyboard covers part of the screen, the detail dialog and the key dialog SHALL stay within the part of the screen that is still visible, and the field that has the keyboard focus SHALL be visible. When the keyboard closes, both dialogs SHALL return to their usual place and height.

#### Scenario: Writing the change on a phone
- **WHEN** the admin edits opening hours on a phone and the on-screen keyboard opens
- **THEN** the detail dialog rests on top of the keyboard, no taller than the visible part of the screen, and the text box stays visible while the admin types

#### Scenario: The rest of the panel
- **WHEN** the on-screen keyboard is open and the panel shows a proposal or a message
- **THEN** the admin can scroll the detail dialog to "Nuevo horario", the message, and "Guardar" without closing the keyboard

#### Scenario: A centered detail dialog
- **WHEN** the detail dialog is centered, on a tablet, and the on-screen keyboard opens
- **THEN** it is centered in the visible part of the screen, and the text box is visible

#### Scenario: The key dialog
- **WHEN** the key dialog is open and the on-screen keyboard opens
- **THEN** it is centered in the visible part of the screen, and its field and "Continuar" are visible

#### Scenario: The keyboard closes
- **WHEN** the on-screen keyboard closes
- **THEN** the detail dialog returns to the bottom of the screen on a phone, or to the center on wider screens, at its usual height, and the key dialog returns to the center

#### Scenario: No on-screen keyboard
- **WHEN** the admin edits with a physical keyboard, for example on a desktop
- **THEN** both dialogs are placed and sized as before this change
