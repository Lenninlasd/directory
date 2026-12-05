# Proposal: Add a store page with ordering by WhatsApp

## Why

`add-catalog-api` publishes catalogs and serves them at `GET /businesses/{id}/catalog`, but no screen shows them, so a resident still cannot see what a business sells or what it costs, nor order from it without typing the order by hand. The owner explored the store in the playground's "Tienda" mock-up and wants it in the product with everything its design has: the catalog, the quantities, the cart, the total, and the order sent by WhatsApp. Only drops ("tandas") and "Agotado" wait, because the catalog has no data for them yet.

## What Changes

- **A store page for each business with a published catalog**, at `/store/{id}`, organized like a delivery app, as the playground store does since commit `50f12e9`:
  - a header with the name, the number of products and categories, the currency, and the invitation to order by WhatsApp;
  - a summary of the business in a left column (on phones, under the header): category and store type, address, the hours of today, the description with "Más", and an "Información del negocio" button;
  - under the summary, the list of categories, headed by "Menú" and the hours of today, which stays in view while the summary scrolls away;
  - an "Información del negocio" dialog with the rest of the detail dialog's information: the whole description, the location with its Maps link, the hours of the week, the website, Instagram, and the WhatsApp button;
  - the whole catalog: sections in menu order, sub-sections, products with their sizes, prices, and price notes.
- **Ordering by WhatsApp, as in the playground.** Each product and size has a round "+" that turns into "− n +". The order ("Tu pedido") is a right column on wide screens, and a bar with "Ver pedido" and the total that opens a side panel on phones and tablets. The order can change quantities, remove a line, or be emptied with "Vaciar", and shows the total, with "+ lo que falta consultar" when a product has no price. "Enviar pedido por WhatsApp" opens a chat with the business's number and the order written as a list. The order is kept in the browser tab, per business, so going back to the directory or reloading does not lose it. A business without a valid WhatsApp number shows its catalog with no way to order.
- **The tile decides.** A business with a published catalog no longer opens the detail dialog: its tile is a link to its store page and carries a "Catálogo" label. Every other business keeps the dialog. In admin mode every tile keeps the dialog, so opening hours can still be edited.
- **`hasCatalog` in `GET /businesses`.** The list needs to know which businesses have a catalog before a tile is opened, so the API adds one boolean field. It is the only backend change.
- **Navigation with TanStack Router.** `@tanstack/react-router`, approved by the owner on 2026-12-04, switches between the directory and the store page with two routes defined in code. Going back restores the directory's search, category, scroll position, and focus. A store page address opened directly, or reloaded, works.
- **The look of the playground store.** Warm paper, an editorial serif for titles, thin rules between products, numbered sections, a category bar that follows the visible section (tabs on phones, the left column on wider screens), and the playground's dark brown buttons for ordering.
- **Two self-hosted fonts**, Fraunces and Instrument Sans, under the SIL Open Font License. They are served from the site, never from Google, so no visitor data reaches a third party.
- **"WhatsApp contact" distinguishes contact from ordering.** The contact buttons keep the greeting and the official glyph on WhatsApp green. The order buttons of the store page send the order and use the store's dark brown, with the word "WhatsApp" and no glyph (Owner decision I).
- **Deliberate exclusions change** in three specs:
  - `directory`: "A page or URL per business" now applies only to businesses without a catalog. "Extended business attributes" no longer says the directory hides products and prices. "Embedded maps, directions, choosing a delivery address" now names the store page's Maps link too. Two rows are added: what ordering still leaves out (online payment, order tracking, and orders received or stored by the site), and searching or filtering inside a catalog.
  - `business-catalog`: "Showing the catalog on the directory screens" is removed. The admin catalog editor stays excluded, and so do drops and "Agotado".
  - `infrastructure`: "Routing for more than one page" is removed.

Out of scope, each for its own change:

- **Drops ("tandas") and "Agotado".** The playground shows both, but the catalog stores neither: they need a migration, the catalog file, the import, and admin routes first. They stay in the business-catalog exclusions (Owner decision G).
- **More than a WhatsApp message:** online payment, a delivery address, order tracking, or orders received or stored by the site.
- **More business pages:** a page for businesses without a catalog, readable addresses (slugs), and keeping the directory's search or category in the URL.
- **Searching or filtering inside a catalog.**
- **Photos of products.** They stay in the business-catalog exclusions.
- **Admin on the store page:** a catalog editor, or editing hours from the page.
- **Caching:** `cache-public-reads` is a separate idea. If it lands, it has to keep `hasCatalog` fresh after a publish (design, risks).

## Decisions for the owner

These shape the specs. Each has the recommended option, and the design lists the alternatives.

| # | Question | Recommended |
|---|---|---|
| A | How does the list know which businesses have a catalog? | A `hasCatalog` field in `GET /businesses`. Discarded: asking for the catalog when a tile is opened (a wait on every tap), or always opening the dialog with a "Ver catálogo" link (the owner asked for no dialog). |
| B | The address of the page | **Settled by the owner on 2026-12-03:** `/store/{id}`, in English like the code and the API. Discarded: `/negocios/{id}` (the first version of this change), `/tienda/{id}`, which collides with the "En tienda" badge, a hash address (`#/store/{id}`), and slugs, which need a data change. |
| C | Where does the dialog's information go for a business with a catalog? | **Revised on 2026-12-03:** a summary in the left column, above the categories, and the rest in an "Información del negocio" dialog, as delivery apps do and as the playground store shows (commit `50f12e9`). Discarded: a right column with all the information (the first version of this change), which the owner replaced with this organization. The right column now holds the order (decision G). |
| D | Admin mode | Every tile keeps opening the dialog, which holds the hours editor. The store page has no admin controls. |
| E | Fonts | Self-hosted Fraunces and Instrument Sans. Discarded: Google Fonts (sends visitors' addresses to Google), a font package (a new dependency), and system fonts (lose the look the owner chose). |
| F | The header's texts about ordering by WhatsApp | **Settled by the owner on 2026-12-03:** kept as in the playground ("Pedidos en línea", "Elige con calma, arma tu pedido y envíalo por WhatsApp."), since a store has its WhatsApp number. **Revised on 2026-12-04:** the playground's round label is left out; it only repeats the subtitle as decoration. A business without a valid number shows the header without them, and no way to order. |
| G | How much of the playground store | **Settled by the owner on 2026-12-03:** everything its design has, ordering included: quantities, the order column and side panel, the total, and the order message. Drops and "Agotado" stay out, since the catalog has no data for them. Discarded: a read-only page (the first version of this change), and adding drops and "Agotado" here (a backend change of its own). |
| H | What happens to the order when the visitor leaves the page | **Settled by the owner on 2026-12-03:** it is kept in the browser tab (`sessionStorage`), per business, so going back or reloading keeps it, and closing the tab clears it. Discarded: memory only, as the playground (lost on the way back), and `localStorage` (an order would come back days later). |
| I | The look of "Enviar pedido por WhatsApp" | **Settled by the owner on 2026-12-03:** the playground's dark brown button, with no glyph. "Official glyph" now applies to the contact buttons only. Discarded: the official green with the glyph, which breaks the look of the order column. |

## Capabilities

### New Capabilities

None. The store page is part of the public directory, so its requirements go into `directory`.

### Modified Capabilities

- `directory`: "Business list API" (adds `hasCatalog`), "Business tile" (a catalog tile is a link with a label), "Business detail dialog" (opens only for businesses without a catalog, or in admin mode), "WhatsApp contact" (contact buttons and order buttons), "Interface text" (the tile's accessible name now names the tiles that open the dialog), "Deliberate exclusions" (three rows change and two are added). New requirements for the store page: address, leaving the page, layout, header, business summary, information dialog, catalog display, prices, category bar, states, quantities, order panel, order message, order memory, look, accessibility, and interface text.
- `business-catalog`: "Deliberate exclusions" (the directory now shows the catalog and orders from it).
- `infrastructure`: "Frontend hosting" (a store page address serves the app) and "Deliberate exclusions" (routing for more than one page).

## Impact

- **Backend:** one column in the business list query (`EXISTS` over `products`), one field in the response, and their tests. No migration, route, or IAM change.
- **Frontend:** a route tree with TanStack Router, the catalog API function and its query hook, a new `features/store/` folder with the order's pure modules and components, an optional text for `buildWhatsappUrl`, the tile and `App` changes, store design tokens, two font files with their licenses, and tests.
- **Hosting:** none. Cloudflare Pages already serves `index.html` for addresses with no file while the build has no top-level `404.html`. A task checks this in `dev`.
- **Dependencies:** one package, `@tanstack/react-router` (MIT), recorded in `docs/dependencies.md`. The two fonts are recorded in `docs/dependencies.md` as approved assets.
- **Data:** none. Catalogs keep arriving through the import, publish, and promotion of `business-catalog`. The site stores no order: the order lives in the visitor's tab and leaves only as a WhatsApp message the visitor sends.
