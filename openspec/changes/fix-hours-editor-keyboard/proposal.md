# Proposal: Keep the hours editor above the on-screen keyboard

## Why

On an iPhone, the on-screen keyboard covers the "¿Qué cambia en el horario?" text box, so the admin types opening hours without seeing the text. The detail dialog is fixed to the bottom of the screen and does not move when the keyboard opens.

## What Changes

- While the keyboard is open, the detail dialog rests on top of it, and the text box is visible. When the keyboard closes, the dialog returns to its place.
- While the keyboard is open, the detail dialog hides its WhatsApp area, the fixed strip at the bottom, to leave more room for the text box. Only an admin can see this, since the dialog has no text field for visitors.
- The text box and the admin key field use 16 px text instead of 14 px, because iOS zooms the page when a field with smaller text gets the focus.

Visitors see no change.

## Out of scope

- Moving the key dialog, which is centered and small. If the keyboard covers it, a later change can use the same hook.
- The store page's dialogs, which have no text field yet (`edit-hours-on-store-page`).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `business-editing`: adds "Hours editor and the on-screen keyboard".

## Impact

Frontend only: one new hook, `BusinessDetailDialog.tsx`, and the text size in `OpeningHoursEditor.tsx` and `AdminKeyDialog.tsx`. No new dependency.
