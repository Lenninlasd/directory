# Tasks: Keep the hours editor above the on-screen keyboard

These tasks start only after the owner approves the whole change in chat and the approval is recorded in `.openspec.yaml`.

**How to work each task:**

- Write the tests first, and confirm they fail for the right reason before writing the code.
- A task that adds or changes behavior ends with `pnpm -r lint`, `pnpm -r typecheck`, `pnpm -r test`, and `pnpm spec:validate` passing. Then the agent stops and reports, and the human commits.
- jsdom has no `window.visualViewport`. Tests stub it with `vi.stubGlobal` as an `EventTarget` with `height`, `offsetTop`, and `scale`, and restore it with `vi.unstubAllGlobals()`.

## 1. The visible area

- [ ] 1.1 Add `visibleArea` and `revealOffset` to `frontend/src/visibleArea.ts` (business-editing spec, "Editing dialogs and the on-screen keyboard"; design D-1, D-4, D-5).
  - Tests first, in `frontend/test/visibleArea.test.ts`:
    - `visibleArea`: `null` with no keyboard, and with a difference under 1 px; `{ top: 0, bottom: 300, height: 468 }` for a layout height of 768 and a visual height of 468; `top` and `bottom` with an `offsetTop` of 100; sub-pixel values rounded; never a negative `bottom`; `null` while `scale` is not 1;
    - `revealOffset`: 0 for an element inside the container, a positive offset for one below it and a negative one for one above it, each with the 16 px margin, and the top edge first for an element taller than the container.
  - Verify: the tests pass; the module imports no React.

- [ ] 1.2 Add `useVisibleArea(scrollContainerRef)` in `frontend/src/useVisibleArea.ts` (design D-2, D-5).
  - Tests first, in `frontend/test/useVisibleArea.test.tsx`, with a small test component:
    - with no `visualViewport`, and with a visible area equal to the layout viewport, it returns no style;
    - a `resize` or `scroll` event with the keyboard open gives the three variables in pixels, and closing the keyboard removes them;
    - an event that changes no value causes no render;
    - when the visible area changes and the focused element is inside the container, the container's `scrollTop` changes by `revealOffset`; with the focus outside it, it does not change;
    - the listeners are removed on unmount.
  - Verify: the tests pass, with no React warning in the output.

## 2. The dialogs

- [ ] 2.1 Use `useVisibleArea` in `BusinessDetailDialog` and `AdminKeyDialog`, with the classes of design D-3 (business-editing spec, "Editing dialogs and the on-screen keyboard").
  - Tests first:
    - `frontend/test/features/businesses/BusinessDetailDialog.test.tsx`: in admin mode with the editor open, a `visualViewport` with the keyboard open gives the dialog the three variables, and the text box is revealed in the scroll container; with no keyboard the dialog has no inline style and keeps `max-h` with the `100dvh` fallback;
    - the same file, the key dialog: with the keyboard open it gets `--visible-top` and `--visible-bottom`;
    - every existing dialog and editor test passes unchanged.
  - Verify: the tests pass; with the browser's device toolbar at 375 × 667 and no keyboard, both dialogs look as before.

## 3. Check in `dev`

- [ ] 3.1 Deploy to `dev` with `infra/deploy.sh dev`, open the directory with `?admin`, and check by hand on an iPhone with Chrome and with Safari, on Android with Chrome, and on desktop:
  - "Editar con IA" opens the panel, the keyboard opens, and the sheet rests on it with the text box visible while typing six lines;
  - with the keyboard open, the proposal, a message, and "Guardar" can be reached by scrolling the dialog;
  - closing the keyboard returns the sheet to the bottom, at its usual height;
  - the key dialog, after forgetting the key (a new tab), shows its field and "Continuar" above the keyboard;
  - on a tablet, the centered dialog stays centered in the visible area; on desktop nothing changes;
  - pinch zoom with the dialog open does not move it.
  - Verify: the results are written under "Check in dev" in `design.md`, with any problem fixed in the task it belongs to before this one is ticked.

## Workflow follow-up

- When the owner says so, archive with `pnpm exec openspec archive fix-hours-editor-keyboard --yes`, run `pnpm spec:validate`, and commit it as `[fix-hours-editor-keyboard] Archive change`, the last commit of the pull request.
- `edit-hours-on-store-page` applies `useVisibleArea` to the store page's "Información del negocio" sheet (design, "Risks / Trade-offs").
