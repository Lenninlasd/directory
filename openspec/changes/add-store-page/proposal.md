# Proposal: Add a read-only store page

## Why

`add-catalog-api` publishes catalogs and serves them at `GET /businesses/{id}/catalog`, but no screen shows them, so a resident still cannot see what a business sells or what it costs. The owner explored the look in the playground's "Tienda" mock-up and wants it in the product, starting with a read-only version: the catalog is shown, and nothing can be ordered yet.

## What Changes

- **A store page for each business with a published catalog**, at `/negocios/{id}`, organized like a delivery app, as the playground store does since commit `50f12e9`:
  - a header with the name, the number of products and categories, the currency, and the invitation to order by WhatsApp;
  - a summary of the business in a left column (on phones, under the header): category and store type, address, the hours of today, the description with "Más", and an "Información del negocio" button;
  - under the summary, the list of categories, headed by "Menú" and the hours of today, which stays in view while the summary scrolls away;
  - an "Información del negocio" dialog with the rest of the detail dialog's information: the whole description, the location with its Maps link, the hours of the week, the website, Instagram, and the WhatsApp button;
  - the whole catalog: sections in menu order, sub-sections, products with their sizes, prices, and price notes.
- **The tile decides.** A business with a published catalog no longer opens the detail dialog: its tile is a link to its store page and carries a "Catálogo" label. Every other business keeps the dialog. In admin mode every tile keeps the dialog, so opening hours can still be edited.
- **`hasCatalog` in `GET /businesses`.** The list needs to know which businesses have a catalog before a tile is opened, so the API adds one boolean field. It is the only backend change.
- **Navigation without a router package.** The browser's History API switches between the directory and the store page. Going back restores the directory's search, category, scroll position, and focus. A store page address opened directly, or reloaded, works.
- **The look of the playground store, read-only.** Warm paper, an editorial serif for titles, thin rules between products, numbered sections, a round label that turns slowly, and a category bar that follows the visible section: tabs on phones, the left column on wider screens. The steppers, the cart, the order total, the order message, and the cart's right column are not included. The visitor writes the order in the WhatsApp chat (Owner decision F).
- **Two self-hosted fonts**, Fraunces and Instrument Sans, under the SIL Open Font License. They are served from the site, never from Google, so no visitor data reaches a third party.
- **Deliberate exclusions change** in three specs:
  - `directory`: "A page or URL per business" now applies only to businesses without a catalog. "Extended business attributes" no longer says the directory hides products and prices.
  - `business-catalog`: "Showing the catalog on the directory screens" is removed. The admin catalog editor stays excluded.
  - `infrastructure`: "Routing for more than one page" is removed.

Out of scope, each for its own change:

- **Ordering:** a cart, quantities, totals, or an order sent by WhatsApp. This change is read-only, and the WhatsApp button keeps the directory's greeting.
- **More business pages:** a page for businesses without a catalog, readable addresses (slugs), and keeping the directory's search or category in the URL.
- **Searching or filtering inside a catalog.**
- **Photos of products, drops, "Agotado", and stock.** They stay in the business-catalog exclusions.
- **Admin on the store page:** a catalog editor, or editing hours from the page.
- **Caching:** `cache-public-reads` is a separate idea. If it lands, it has to keep `hasCatalog` fresh after a publish (design, risks).

## Decisions for the owner

These shape the specs. Each has the recommended option, and the design lists the alternatives.

| # | Question | Recommended |
|---|---|---|
| A | How does the list know which businesses have a catalog? | A `hasCatalog` field in `GET /businesses`. Discarded: asking for the catalog when a tile is opened (a wait on every tap), or always opening the dialog with a "Ver catálogo" link (the owner asked for no dialog). |
| B | The address of the page | `/negocios/{id}`. Discarded: `/tienda/{id}`, which collides with the "En tienda" badge, a hash address (`#/negocios/{id}`), and slugs, which need a data change. |
| C | Where does the dialog's information go for a business with a catalog? | **Revised on 2026-12-03:** a summary in the left column, above the categories, and the rest in an "Información del negocio" dialog, as delivery apps do and as the playground store shows (commit `50f12e9`). Discarded: a right column with all the information (the first version of this change), which the owner replaced with this organization. |
| D | Admin mode | Every tile keeps opening the dialog, which holds the hours editor. The store page has no admin controls. |
| E | Fonts | Self-hosted Fraunces and Instrument Sans. Discarded: Google Fonts (sends visitors' addresses to Google), a font package (a new dependency), and system fonts (lose the look the owner chose). |
| F | The header's texts about ordering by WhatsApp, in a read-only page | **Settled by the owner on 2026-12-03:** kept as in the playground ("Pedidos en línea", "Elige con calma, arma tu pedido y envíalo por WhatsApp.", and the round label), since a store has its WhatsApp number. A business without a valid number shows the header without them. |

## Capabilities

### New Capabilities

None. The store page is part of the public directory, so its requirements go into `directory`.

### Modified Capabilities

- `directory`: "Business list API" (adds `hasCatalog`), "Business tile" (a catalog tile is a link with a label), "Business detail dialog" (opens only for businesses without a catalog, or in admin mode), "Deliberate exclusions" (three rows change, two rows are added). New requirements for the store page: address, leaving the page, layout, header, business summary, information dialog, catalog display, prices, category bar, states, read-only, look, accessibility, and interface text.
- `business-catalog`: "Deliberate exclusions" (the directory now shows the catalog).
- `infrastructure`: "Frontend hosting" (a store page address serves the app) and "Deliberate exclusions" (routing for more than one page).

## Impact

- **Backend:** one column in the business list query (`EXISTS` over `products`), one field in the response, and their tests. No migration, route, or IAM change.
- **Frontend:** a small routing module, the catalog API function and its query hook, a new `features/store/` folder, the tile and `App` changes, store design tokens, two font files with their licenses, and tests.
- **Hosting:** none. Cloudflare Pages already serves `index.html` for addresses with no file while the build has no top-level `404.html`. A task checks this in `dev`.
- **Dependencies:** no package. The two fonts are recorded in `docs/dependencies.md` as approved assets.
- **Data:** none. Catalogs keep arriving through the import, publish, and promotion of `business-catalog`.
