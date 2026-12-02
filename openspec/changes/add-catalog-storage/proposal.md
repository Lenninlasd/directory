# Proposal: Add catalog storage

## Why

The store of `docs/ideas/prompt-first-store.md` needs products and prices in the database before anything else: drops, reservations, and changes by prompt all act on a product. Today `catalog-lab` turns real menus into products, but its answers only reach the playground mock-up. This change adds only the tables that will hold them, so the data model is reviewed and deployed on its own. The command and routes that use the tables come in `add-catalog-api`, which depends on this change (Owner decision F).

## What Changes

- **Three migrations** that create two tables and one index:
  - `catalog_imports` keeps each imported menu: the business, its status (draft, published, or discarded), the menu's kind and SHA-256, the model and prompt version, the currency, the products as one JSONB list while it is a draft, a revision number, and its times.
  - A unique index allows at most one open draft per business.
  - `products` holds the published catalog, one row per product: position, category, name, variant, price, price note, currency, and description.
- **Database rules** for what no code may break: a price is never negative, the currency is `COP` or `EUR`, a product with a price has no price note, and no column can hold the menu file.
- **Nothing reads or writes the tables yet.** The deployed backend, the API, the frontend, and the Lambda's IAM role do not change.

Out of scope, in `add-catalog-api`:

- The import command, the catalog file, the price rules, and the doubts.
- The admin routes and the public catalog route.
- The changes to "Deliberate exclusions" in the directory spec.

Out of scope for both changes: screens, reading files in AWS, drops, reservations, "Agotado", and changes by prompt.

## Owner decisions

Settled in chat on 2026-12-01.

| # | Question | Decision |
|---|---|---|
| A | Include euros? | Yes, `COP` and `EUR`. The test menus of `catalog-lab` are from Spain. |
| B | How is the catalog stored? | The draft as a JSONB document, the published catalog as rows. Discarded: three tables with a row per draft product, and one JSONB document for everything. |
| D | What happens to published products when a new menu is published? | They are all replaced, with new ids. |
| F | One change or two? | Two. This one has only the storage, and `add-catalog-api` has the API. |
| G | What does a product with no price show? | The menu's own words, such as "Precio del día", as a price note. A product with a price has no price note. |

Decisions C and E concern only the API and are recorded in `add-catalog-api`.

## Capabilities

### New Capabilities

None. The catalog's behavior is the `business-catalog` capability of `add-catalog-api`.

### Modified Capabilities

- `infrastructure`: a new requirement, "Catalog storage", for the tables and their rules in each environment's database.

## Impact

- **Database:** migrations `006` to `008`. Both tables are new and nothing uses them, so the deployed backend is not affected (infrastructure spec, "Database migrations").
- **Code, API, AWS resources, dependencies, cost:** none.
- **Branch:** `add-catalog-storage`, which starts from `archive-import-businesses`. If that branch is merged first, this one is rebased on `main` with no change to the delta.
