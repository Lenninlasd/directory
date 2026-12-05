# Design: Keep the hours editor above the on-screen keyboard

## Context

- `BusinessDetailDialog` is a native modal `<dialog>` in the top layer. Below `sm` it is a bottom sheet (`mx-auto mt-auto mb-0 max-h-[92dvh]`); from `sm` it is centered (`sm:m-auto`). Its content scrolls in an inner `overflow-y-auto` element, and `html` gets `overflow: hidden` while it is open (plan 003 R-5), so the page behind never scrolls.
- `AdminKeyDialog` is a second modal `<dialog>`, centered (`m-auto`, `max-w-sm`), with one text field.
- `OpeningHoursEditor` renders the text box with `autoFocus` and `field-sizing-content`, so it grows as the admin types.
- By default the on-screen keyboard resizes only the visual viewport (MDN, viewport `<meta>`, `interactive-widget`: "`resizes-visual` … This is the default", page modified 2026-09-23). The layout viewport, `dvh`, and the top layer keep their size, so a fixed dialog stays where it was, under the keyboard. The browser's own "scroll the focused field into view" moves the page, which is inert and does not hold the dialog.
- jsdom 30.1.3 has no `window.visualViewport`, so tests provide one.
- Versions checked: Tailwind CSS 4.3.3 (docs "top / right / bottom / left" and "max-height": `top-(<custom-property>)`, `bottom-(<custom-property>)`, and `max-h-(<custom-property>)` set the property to `var(…)`; `max-h-[<value>]` takes any value); `VisualViewport` on MDN (page modified 2026-08-12): properties `height`, `offsetTop`, `scale`, events `resize` and `scroll`, "Baseline widely available … since August 2021". React 19.3.1.

## Goals / Non-Goals

**Goals:**

- Both dialogs sit inside the visible area while the keyboard is open, on iOS (Safari and Chrome, both WebKit), Android, and desktop, with one mechanism.
- No change at all when there is no on-screen keyboard: the dialogs keep today's classes as their defaults.
- A hook the store page's sheet can use in `edit-hours-on-store-page` without changes.

**Non-Goals:**

- Following pinch zoom (D-4).
- Animating the move: the dialogs have no animation (spec 003 NFR-9).

## Decisions

| Id | Decision | Alternatives discarded |
|---|---|---|
| D-1 | **The dialogs follow the visual viewport.** A pure function `visibleArea({ layoutHeight, height, offsetTop, scale })` in `frontend/src/visibleArea.ts` returns `{ top, bottom, height }` in CSS pixels: `top` is `offsetTop`, `bottom` is `layoutHeight − offsetTop − height`, both rounded and never below 0, or `null` when the visible area is the whole layout viewport (a difference under 1 px). `layoutHeight` is `window.innerHeight`. | `interactive-widget=resizes-content` in the viewport tag: Android would shrink every screen with the keyboard, a global change for one dialog, and WebKit, where the bug was seen, does not act on it. The `VirtualKeyboard` API: Chromium only. Moving the dialog with `transform`: the dialog would keep its full height and still be cut off. |
| D-2 | **`useVisibleArea(scrollContainerRef)`** in `frontend/src/useVisibleArea.ts` reads the visual viewport with `useSyncExternalStore`, subscribing to its `resize` and `scroll` events, with the snapshot as a string such as `"120 300 468"`, so React re-renders only when a value changes. It returns the style for the dialog: the CSS variables `--visible-top`, `--visible-bottom`, and `--visible-height`, or no style when `visibleArea` is `null` or `visualViewport` does not exist. | `useEffect` with `useState`: one extra render per event, and the compiler lint rejects setting state in an effect body. A `ResizeObserver`: it does not see the keyboard, which never resizes an element. |
| D-3 | **The dialogs use the variables with today's values as fallbacks.** The detail dialog: `top-(--visible-top,0px) bottom-(--visible-bottom,0px) max-h-[calc(var(--visible-height,100dvh)*0.92)]`, on the `<dialog>` and its inner wrapper. With `top` and `bottom` set, `mt-auto mb-0` puts the sheet on the keyboard, and `sm:m-auto` centers it in the visible area. The key dialog: the same `top` and `bottom`, so `m-auto` centers it there. The style object is the only inline style, since its values change at run time (AGENTS.md, "Styling"). | Percent heights: a fixed element's percentages refer to the whole layout viewport, not to the area between `top` and `bottom`. |
| D-4 | **No adjustment while zoomed.** When `scale` is not 1 (within 0.01), `visibleArea` returns `null`, so the dialog does not chase the visible area while the admin pans a zoomed page. | Following the zoomed area: the dialog would jump on every pan. |
| D-5 | **The focused field is revealed inside the dialog.** When the visible area changes, and the focused element is inside the scroll container, the hook scrolls that container so the element is visible, with 16 px of space, by the amount a pure function `revealOffset(elementRect, containerRect, margin)` returns (in `visibleArea.ts`). It runs in a layout effect, after the new style is applied. | `element.scrollIntoView()`: it also scrolls every ancestor, including the inert page and, on iOS, the visual viewport, which moves the area that was just measured. |
| D-6 | **The text box stays visible while it grows.** `field-sizing-content` makes the box taller as the admin types, which does not change the visible area. The browser keeps the caret visible in the dialog's scroll container by itself, so nothing is added; the check in `dev` confirms it on iOS. | Revealing the field on every input event: extra work for what the browser already does. |

## Risks / Trade-offs

- **[iOS pans the visual viewport after focusing]** → WebKit can scroll the visual viewport (`offsetTop` above 0) after the keyboard opens. D-1 places the dialog with `top` as well as `bottom`, and D-2 listens to `scroll` as well as `resize`, so the dialog follows.
- **[An event per frame while the keyboard animates]** → `resize` fires several times while the keyboard slides in. Each event only re-renders the dialog when a value changes, and the dialog is small. No throttling.
- **[A browser without `visualViewport`]** → The hook returns no style, and the dialogs behave as today.
- **[Untestable in jsdom]** → Tests stub `visualViewport` and element rectangles, so they check the wiring and the arithmetic; the placement itself is checked by hand in `dev` on an iPhone and an Android phone.
- **[The store page's sheet]** → `edit-hours-on-store-page` must apply the same hook to "Información del negocio". Recorded in this change's tasks as a follow-up.

## Migration Plan

1. Deploy to `dev` with `infra/deploy.sh dev` and check by hand (task 3.1).
2. Rollback: deploy the previous frontend. Nothing else changes.
