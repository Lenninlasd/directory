# Proposal: Product availability

## Why

Businesses that sell bread, desserts, or eggs run out of a product during the day, but the store page lets residents order any product of the catalog at any time. Changing the catalog means importing, reviewing, publishing in `dev`, and promoting to `prod`, which is far too slow for "se acabó el pan de bono". The owner wants the simplest fix: a flag per product that the team turns off and on (answers of 2026-12-06).

## What Changes

- **A flag per published product: available or not.** It is available by default and stays as the admin leaves it: no expiry, no quantities, no stock counting.
- **The visitor sees it.** An unavailable product stays in its place in the catalog, grayed, with the label "Agotado", and its "+" does nothing. A line of the order whose product became unavailable stays in the order panel marked "Agotado", with its "−" and remove button, but it is left out of the count, the total, and the WhatsApp message, under the notice "Los productos agotados no se incluyen en tu pedido."
- **A switch per product in the store page's admin mode.** `edit-hours-on-store-page` makes a catalog tile in `/?admin` open its store page in admin mode. There, each product row gets a switch "Disponible". Turning it stores the change at once, with the admin key, as the hours editor does. Outside admin mode nothing changes.
- **API.** `GET /businesses/{id}/catalog` adds `available` to each product. A new editing route, `PUT /businesses/{id}/products/{productId}/availability`, sets it. A migration adds a column with `true` as its default.
- **Publishing again resets it.** Publishing or promoting a catalog writes new product rows, so every product starts available again. The flag is not catalog content: it is not part of the content fingerprint, so promotion still compares only what was reviewed.
- **Deliberate exclusions.** "Agotado" leaves the business-catalog exclusions table; stock quantities, drops, and reservations stay in it.

## Out of scope

- Stock quantities, counting units down when an order is sent (orders go through WhatsApp, so the server never learns what was sold), "quedan pocas", drops, and reservations.
- Availability that expires by itself ("agotado por hoy"), or a time to come back.
- Hiding unavailable products, or moving them to the end of their section.
- Keeping availability across a publish or a promotion: product ids are not kept across publishes (business-catalog spec, "Deliberate exclusions").
- Businesses changing their own products: business owner accounts stay excluded.
- Opening and closing the whole store: `add-store-open-status` proposes it.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `business-catalog`: "Public catalog" (adds `available`), "Deliberate exclusions" ("Agotado" leaves the table), and a new requirement, "Product availability update" (the route).
- `directory`: "Store page order message" (only available lines), and a new requirement, "Unavailable products" (how the catalog and the order show them).
- `business-editing`: "Admin mode" (the version of `edit-hours-on-store-page`, plus the switches on the store page's rows), and a new requirement, "Product availability switch".
- `infrastructure`: "Backend deployment" (the new route) and "Catalog storage" (the new column of `products`).

## Impact

- **Backend:** migration `010_add_product_available.sql`, the public catalog query and service, a new service and handler for the route, `app.ts`, and `infra/template.yaml` (the route's `HttpApi` event). Publishing, promotion, and the fingerprint do not change.
- **Frontend:** the `CatalogProduct` type, the product row, the quantity control, the order lines, summary, message, and panel, a switch component with its API function and mutation, and `strings.ts`.
- **Depends on `edit-hours-on-store-page`**, which itself depends on `fix-hours-editor-keyboard`. Both must be archived first: this change uses its admin mode on the store page (`useAdminMode`, `?admin` kept by the tiles and the back link) and its key flow, and its "Admin mode" delta starts from that change's version. The owner chose this order on 2026-12-06 so admins reach the switches from the directory, as they reach the hours.
- **Independent of `add-store-open-status`**, which also starts from `main`. Both modify "Backend deployment" of infrastructure, add migration `010`, and add a disabled "+" to `QuantityControl`; whichever comes second adapts (design, "Risks / Trade-offs").
- No new dependency.
