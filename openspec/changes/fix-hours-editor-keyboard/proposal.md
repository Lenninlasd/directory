# Proposal: Keep the hours editor above the on-screen keyboard

## Why

On an iPhone (seen with Chrome, which uses WebKit like Safari), the on-screen keyboard covers the "¿Qué cambia en el horario?" text box as soon as the admin starts editing opening hours, so the admin types without seeing the text. The detail dialog is a bottom sheet in the browser's top layer, so it does not move when the keyboard opens, and the browser cannot scroll it into view as it does with fields on the page. The owner found it after the `add-store-page` check in `dev`, and wants it fixed before admin mode reaches the store page (`edit-hours-on-store-page`), which will put the same editor in another sheet.

## What Changes

- **The detail dialog follows the visible area.** While the on-screen keyboard is open, the bottom sheet rests on top of the keyboard instead of behind it, and its height is limited to the part of the screen that is still visible. When the keyboard closes, the sheet returns to the bottom of the screen. From the `sm` width, where the dialog is centered, it is centered in the visible area.
- **The focused field stays in view.** When the keyboard opens or the visible area changes, the dialog scrolls its own content so the field that has the focus is visible.
- **The key dialog too.** "Clave de administrador" is centered on the screen, and on a small phone the keyboard can cover its field. It is centered in the visible area in the same way.
- **One reusable piece.** The measure of the keyboard is a small hook that any dialog can use, so `edit-hours-on-store-page` reuses it for the store page's "Información del negocio" sheet.
- **Owner decision (2026-12-05):** a separate change, before `edit-hours-on-store-page`.

Visitors see no change: the detail dialog has no text field outside admin mode.

## Out of scope

- The store page's dialogs: none of them has a text field yet. `edit-hours-on-store-page` applies the hook there.
- The directory's search box: it is on the page, not in a dialog, so the browser already scrolls it into view.
- `interactive-widget=resizes-content` in the viewport tag. It would make Android shrink the whole page with the keyboard, which changes every screen, and WebKit ignores it. The visible-area measure works on Android, iOS, and desktop alike (design D-1).
- Any change to the editor's content, texts, or flow.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `business-editing`: adds "Editing dialogs and the on-screen keyboard". "Admin mode" and "Opening hours edit flow" do not change.

## Impact

- **Frontend only:** `BusinessDetailDialog.tsx` and `AdminKeyDialog.tsx`, a pure module that computes the keyboard's height from the visual viewport, and a hook that follows it. Their tests.
- **No backend, API, infrastructure, or dependency change.** `window.visualViewport` is part of every supported browser.
- **Check in `dev`** on an iPhone with Chrome and Safari, and on Android with Chrome.
