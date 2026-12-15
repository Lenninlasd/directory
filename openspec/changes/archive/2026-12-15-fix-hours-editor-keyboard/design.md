# Design: Keep the hours editor above the on-screen keyboard

## Context

The on-screen keyboard shrinks only the visual viewport (`window.visualViewport`). Fixed elements and `dvh` do not react to it, so the detail dialog, a bottom sheet with `max-h-[92dvh]`, stays behind the keyboard.

Checked: Tailwind CSS 4.3.3 compiles the classes below; `VisualViewport` on MDN (page modified 2026-08-12) is available in every current browser.

## Decisions

| Id | Decision | Alternatives discarded |
|---|---|---|
| D-1 | **A hook, `useVisibleArea()`**, in `frontend/src/useVisibleArea.ts`. It follows the `resize` and `scroll` events of `visualViewport` with `useSyncExternalStore`, and returns a style with `--visible-bottom` (`innerHeight − offsetTop − height`) and `--visible-height`. It returns `undefined` when less than 100 px is covered, which is a browser bar and not a keyboard, when the page is zoomed (`scale` is not 1), or without `visualViewport`. | `interactive-widget=resizes-content` in the viewport tag: iOS ignores it. |
| D-2 | **The detail dialog uses that style**, with today's values as fallbacks: `bottom-(--visible-bottom,0px)` on the `<dialog>`, and `max-h-[calc(var(--visible-height,100dvh)*0.92)]` on it and on its inner wrapper. When `--visible-height` changes while the text box has the focus, the dialog calls `scrollIntoView({ block: 'nearest' })` on it. The text box has a scroll margin of 16 px (`scroll-my-4`), so its border, which is drawn by the element around it, is in view too. | Computing the scroll by hand: more code for what the browser does. |
| D-3 | **`text-base` on the text box and on the key field**, so iOS does not zoom. The key field needs it too, since the page can stay zoomed when the editor opens after it, and D-1 does nothing on a zoomed page. The text box goes from `max-h-36` to `max-h-42`, to keep its six lines, and from `min-h-16` to `min-h-24`, three lines, so the placeholder fits on a phone even when the browser does not count it in the height of the box. | `maximum-scale=1` in the viewport tag: it can take pinch zoom away from people who need it. |
| D-4 | **The detail dialog does not render its WhatsApp area while `useVisibleArea()` returns a style**, that is, while the keyboard is open. The area is outside the scrolling element and takes about 80 px, which a small phone needs for the text box. | Leaving it: five or six lines may not fit. Moving it into the scrolling element: visitors would lose the button that is always in view. |

## Risks

- **Tests cannot show the real keyboard.** jsdom has no `visualViewport`, so the tests use a stand-in, and the result is checked on an iPhone (task 1.4). That check also shows whether `innerHeight` keeps its value with the keyboard open on iOS, which D-1 needs.
- **On a small phone, six lines may not fit at once.** The line being written stays in view.

## Check in `dev`

Done on 2026-12-15 by the owner on an iPhone, with commit `aed482b` deployed to `dev`: the editor works well with the on-screen keyboard in Safari and in Chrome. An earlier check in Chrome, against the local server, found the text box cut at the bottom and its placeholder cut at the third line. The scroll margin (D-2) and the minimum height (D-3) fixed both before the deploy.
