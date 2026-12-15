# Tasks: Keep the hours editor above the on-screen keyboard

Start only after the owner approves the change. Tasks 1.1 to 1.3 end with `pnpm -r lint`, `pnpm -r typecheck`, `pnpm -r test`, and `pnpm spec:validate` passing.

## 1. Keep the text box in view

- [x] 1.1 Set `text-base` on the text box of `OpeningHoursEditor` and on the field of `AdminKeyDialog`, and `max-h-42` on the text box (design D-3).
  - Tests first: none, since jsdom does not compute Tailwind styles.
  - Verify: existing tests pass; in the browser, both fields have 16 px text, and the text box grows to six lines.

- [ ] 1.2 Add `useVisibleArea()` and use it in `BusinessDetailDialog` (business-editing spec, "Hours editor and the on-screen keyboard"; design D-1, D-2).
  - Tests first, with a stand-in for `visualViewport`:
    - `frontend/test/useVisibleArea.test.tsx`: the two variables with the keyboard open; `undefined` with it closed, with the page zoomed, and without `visualViewport`;
    - `frontend/test/features/businesses/BusinessDetailDialog.test.tsx`: when the keyboard opens, the dialog gets the style and the focused text box is scrolled into view; when it closes, the style is removed.
  - Verify: the tests pass; without a keyboard, the dialog looks as before.

- [ ] 1.3 Hide the WhatsApp area of `BusinessDetailDialog` while the keyboard is open (business-editing spec, "The WhatsApp area"; design D-4).
  - Tests first, in `frontend/test/features/businesses/BusinessDetailDialog.test.tsx`: when the keyboard opens, "Escribir por WhatsApp" is not shown, nor "Este negocio no tiene WhatsApp registrado" for a business without a number; when it closes, each is shown again.
  - Verify: the tests pass; without a keyboard, the area is shown as before.

- [ ] 1.4 Deploy to `dev` with `infra/deploy.sh dev` and check on an iPhone, with Safari and Chrome, in a new tab with `?admin`: enter the key, write a change of hours, and close the keyboard.
  - Verify: the page does not zoom, the line being written is always visible, the WhatsApp area is hidden while the keyboard is open, and the dialog returns to its place with that area. Write the result in `design.md`.
