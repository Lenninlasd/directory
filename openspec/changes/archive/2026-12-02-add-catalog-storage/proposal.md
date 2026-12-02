# Proposal: Add catalog storage

> **Status: approved by the owner in chat on 2026-12-02**, together with the spec delta, `design.md`, and `tasks.md`.

## Why

The store of `docs/ideas/prompt-first-store.md` needs products and prices in the database before anything else: drops, reservations, and changes by prompt all act on a product. Today `catalog-lab` turns real menus into products, but its answers only reach the playground mock-up. This change adds only the tables that will hold them, so the data model is reviewed and deployed on its own. The commands and routes that use the tables come in `add-catalog-api`, which depends on this change (Owner decision F).

## What Changes

- **Four migrations** that create three tables and one index, following the staging pattern: what the model read is reviewed in one table and only then copied to the table the public reads.
  - `catalog_imports` records each imported menu, like `business_imports` records each business import: the business, its status (draft, published, or discarded), the menu's kind and SHA-256, the model and prompt version, the currency, a revision number, the fingerprint of the published content, the import it was promoted from, and its times.
  - A unique index allows at most one open draft per business.
  - `catalog_import_items` is the staging table: one row per product the model read, with what the review needs (the price text, whether it is excluded, whether the admin saved it). Its rows stay after publishing, as the record of what was reviewed.
  - `products` is the live catalog, like `businesses`: one row per published product, with no review columns.
- **Database rules** for what no code may break, on draft and published products alike: a price is never negative, a product with a price has no price note, the currency is `COP` or `EUR`, a published import always has its content fingerprint, and no column can hold the menu file.
- **Nothing reads or writes the tables yet.** The deployed backend, the API, the frontend, and the Lambda's IAM role do not change.

Out of scope, in `add-catalog-api`:

- The catalog file, the import and promote commands, the price rules, the doubts, and how the content fingerprint is computed.
- The admin routes and the public catalog route.
- The changes to "Deliberate exclusions" in the directory spec.

Out of scope for both changes: screens, reading files in AWS, drops, reservations, "Agotado", and changes by prompt.

## Owner decisions

Settled in chat on 2026-12-01, and revised on 2026-12-02.

| # | Question | Decision |
|---|---|---|
| A | Include euros? | Yes, `COP` and `EUR`. The test menus of `catalog-lab` are from Spain. |
| B | How is the catalog stored? | **Revised on 2026-12-02:** a staging table for the draft (`catalog_import_items`) and a separate live table (`products`), with `catalog_imports` as the record of each import. Discarded: the draft as a JSONB document, chosen on 2026-12-01, because the database could not check it and long menus could pass the Data API's 64 KB row limit. Also discarded: one `products` table with a draft flag, because every query would have to remember the flag, and a foreign key could not tell a draft product from a published one. |
| D | What happens to published products when a new menu is published? | They are all replaced, with new ids. |
| F | One change or two? | Two. This one has only the storage, and `add-catalog-api` has the rest. |
| G | What does a product with no price show? | The menu's own words, such as "Precio del día", as a price note. A product with a price has no price note. |
| H | How does `prod` get what was reviewed in `dev`? | **Added on 2026-12-02:** by promotion. A command copies the catalog published in `dev` to `prod`, and both environments store a fingerprint of the published content (`content_sha256`) so they can be compared. `prod` never gets a draft. |

Decisions C and E concern only the API and are recorded in `add-catalog-api`.

## Capabilities

### New Capabilities

None. The catalog's behavior is the `business-catalog` capability of `add-catalog-api`.

### Modified Capabilities

- `infrastructure`: a new requirement, "Catalog storage", for the tables and their rules in each environment's database.

## Impact

- **Database:** migrations `006` to `009`. The tables are new and nothing uses them, so the deployed backend is not affected (infrastructure spec, "Database migrations").
- **Code, API, AWS resources, dependencies, cost:** none.
- **Branch:** `add-catalog-storage`, which starts from `archive-import-businesses`. If that branch is merged first, this one is rebased on `main` with no change to the delta.
