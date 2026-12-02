# Design: Add catalog storage

## Context

- **Motivation and owner decisions:** see proposal.md. The rules are in the "Catalog storage" delta. How the tables are written and read is the design of `add-catalog-api`.
- **What will fill the tables.** `catalog-lab` returns, per menu, a currency and categories of products with `name`, `variant`, `price_text`, `price`, and `description` (`catalog-lab/src/catalog_lab/schema.py`). `add-catalog-api` stores them as a draft, lets the admin review them, and publishes them.
- **The migration tooling.** `runMigrations` allows one statement per file (archived plan 002, P-11) and records each file in `schema_migrations`. Migrations run from the developer's machine through the RDS Data API, right after the stack update (infrastructure spec, "Database migrations"). The engine is Aurora PostgreSQL `17.11`. The last migration is `005_create_business_imports.sql`.
- **Documentation checked on 2026-12-01:**
  - RDS Data API, "Limitations": one row of a result is at most 64 KB, and a response at most 1 MiB. This shapes how `add-catalog-api` reads the JSONB draft, one row per product, but not the tables.
  - RDS Data API, `ResultSetOptions`: `decimalReturnType` defaults to `STRING`, so a `numeric` value comes back as text, as AWS recommends for money.
  - Still to check while writing the migrations (task 1.1): `CREATE UNIQUE INDEX … WHERE`, `CHECK` with `jsonb_typeof`, and `NUMERIC(12,2)` in the PostgreSQL 17 manual.

## Goals / Non-Goals

**Goals:**

- The data model of the catalog is reviewed and deployed before any code depends on it.
- The rules that protect money and the single draft live in the database, so every later writer follows them.

**Non-Goals:**

- The shape of each product inside the JSONB list. The database checks only that it is a list. `add-catalog-api` defines the shape and validates it in code.
- Indexes for queries that do not exist yet, beyond the foreign keys and the open draft index.

## Decisions

| # | Decision | Alternatives discarded and why |
|---|---|---|
| D-1 | **Two tables** (Owner decision B). `catalog_imports` keeps every applied menu with its products in `items JSONB`. `products` keeps only the published catalog, one row per product. | (a) A third table with one row per draft product: the draft is written once and read whole. (b) One JSONB document for everything: every later change to one product would rewrite the document, and drops could not point to a product with a foreign key. |
| D-2 | **Three migrations,** one statement each: `006_create_catalog_imports.sql`, `007_create_catalog_imports_open_draft_index.sql`, and `008_create_products.sql`. | One file with several statements: `runMigrations` refuses it. |
| D-3 | **One open draft per business in the database:** `CREATE UNIQUE INDEX … ON catalog_imports (business_id) WHERE status = 'draft'`. | (a) A check in code only: two imports at the same time could both open a draft. (b) An `EXCLUDE` constraint inside `CREATE TABLE`: the same result with a construct the team has not used. |
| D-4 | **Money as `price NUMERIC(12,2) NULL CHECK (price >= 0)` plus `currency TEXT NOT NULL CHECK (currency IN ('COP', 'EUR'))`** on every product. `NULL` is an unknown price, `0` is free. | (a) `DOUBLE PRECISION`, as `catalog-lab` uses: inexact for money. (b) Integer cents: each currency would need its own scale, and the SQL would be harder to read. (c) The currency only on the import: every read of a product would need a join to know what its price means. |
| D-5 | **`price_note TEXT NULL`** with `CHECK (price IS NULL OR price_note IS NULL)` (Owner decision G). It keeps the menu's words for a product with no price, such as "Precio del día". | (a) Showing the price text of every product: for a priced product it repeats the price, and it is the model's copy, not a checked value. (b) No note: a customer would see no price and no reason. |
| D-6 | **Constraints for the values that matter now:** status, kind, currency, `source_sha256 ~ '^[0-9a-f]{64}$'` as in `business_imports`, `jsonb_typeof(items) = 'array'`, and `revision INTEGER NOT NULL DEFAULT 0`. Text lengths are checked in code by `add-catalog-api`, like the business fields. | Length `CHECK`s in the database: the business tables have none, and the limits may change with the menus. |
| D-7 | **Foreign keys without `ON DELETE CASCADE`.** Businesses are deactivated, never deleted (business-import spec), and an import is never deleted while a product points to it. | Cascading deletes: a mistaken delete would remove a published catalog silently. |
| D-8 | **`imported_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP` and `published_at TIMESTAMPTZ NULL`,** as in migrations `001` and `005`. | |

## Risks / Trade-offs

- **R-1** [The JSONB shape is not checked by the database] → Only `add-catalog-api` writes it, through one validated module. A broken element would fail the API's read, which is tested.
- **R-2** [The tables are deployed before anything uses them] → They are empty and invisible to visitors. Their rules are tested by the migration tests and checked in `dev` (task 2.1).
- **R-3** [`add-catalog-api` may need another column] → It adds a migration of its own, compatible with this one (infrastructure spec, "Database migrations").

## Migration Plan

1. Merge. `infra/deploy.sh dev` updates the stack, with no resource change, and applies `006` to `008`.
2. In `dev`, check the tables and their rules (task 2.1).
3. `prod` receives the migrations with its first deploy, from `finish-mvp-rollout`, or with the next deploy.

**Rollback:** nothing uses the tables, so a previous backend version keeps working. Dropping them would take a new migration, written only if the catalog is abandoned.
