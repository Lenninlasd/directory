# Design: Add catalog storage

> **Status: approved by the owner in chat on 2026-12-02**, together with `proposal.md`, the spec delta, and `tasks.md`.

## Context

- **Motivation and owner decisions:** see proposal.md. The rules are in the "Catalog storage" delta. How the tables are written and read is the design of `add-catalog-api`.
- **What will fill the tables.** `catalog-lab` returns, per menu, a currency and categories of products with `name`, `variant`, `price_text`, `price`, and `description` (`catalog-lab/src/catalog_lab/schema.py`). `add-catalog-api` stores them for review in `dev`, publishes them there, and promotes the published catalog to `prod`.
- **The pattern it follows.** The business tables pair an entity table that the public reads (`businesses`) with a record of each load (`business_imports`, with the file's SHA-256 and no business values). The catalog keeps that pair (`products` and `catalog_imports`) and adds a staging table between them, because a menu is reviewed and corrected before it is published, and businesses are not.
- **The migration tooling.** `runMigrations` allows one statement per file (archived plan 002, P-11) and records each file in `schema_migrations`. Migrations run from the developer's machine through the RDS Data API, right after the stack update (infrastructure spec, "Database migrations"). The engine is Aurora PostgreSQL `17.11`. The last migration is `005_create_business_imports.sql`.
- **Documentation checked on 2026-12-01:**
  - RDS Data API, "Limitations": one row of a result is at most 64 KB, and a response at most 1 MiB. With one row per product, no row comes near that limit.
  - RDS Data API, `ResultSetOptions`: `decimalReturnType` defaults to `STRING`, so a `numeric` value comes back as text, as AWS recommends for money.
  - PostgreSQL 17 manual, section 7.8.4: the data-modifying statements of one `WITH` run on the same snapshot, in an order that is not defined. This matters for D-7.
- **Documentation checked on 2026-12-02, task 1.1** (PostgreSQL 17 manual). The engine is `aurora-postgresql` `17.11` (`infra/template.yaml`). "Amazon Aurora PostgreSQL updates" lists it as compatible with PostgreSQL 17.11, as checked for `import-businesses` on 2026-11-22, and no limitation was found on these constructs.
  - `CREATE INDEX` (SQL Commands): the synopsis ends with `[ WHERE predicate ]`, "the constraint expression for a partial index", and the page names the use of `WHERE` with `UNIQUE` "to enforce uniqueness over a subset of a table". This supports D-3.
  - Section 5.5.1, "Check Constraints": "A check constraint can also refer to several columns", written as a table constraint. This supports the two-column checks of D-5 and D-8.
  - Section 5.5.3, "Unique Constraints": a unique constraint on a group of columns is a table constraint with the columns separated by commas. Two `NULL`s are not equal by default, which does not matter here because `import_id` and `position` are `NOT NULL` (D-6).
  - Section 8.1.2, "Arbitrary Precision Numbers":
    - A value with more fractional digits than the declared scale is **rounded**, not refused: `1.005` is stored as `1.01`. A value with more than 12 − 2 = 10 digits left of the point raises an error.
    - So the database keeps every price to two decimals, but it cannot refuse a third one. `add-catalog-api` must refuse it in code before writing, as its field rules already require.
    - A column with a declared scale "will coerce input values to that scale". The page does not state how such a value is printed. That a `NUMERIC(12,2)` value reads back as text with two decimals, such as `2500.00`, which `add-catalog-api`'s fingerprint relies on, is to be observed in `dev` in task 2.1.

## Goals / Non-Goals

**Goals:**

- The data model of the catalog is reviewed and deployed before any code depends on it.
- Products under review and published products never share a table, so a query cannot show a draft by mistake, and a later foreign key to `products` always points to something published.
- The rules that protect money, the single draft, and the published fingerprint live in the database, so every later writer follows them.

**Non-Goals:**

- How the content fingerprint is computed. The database stores it and requires it for a published import. `add-catalog-api` defines its canonical form.
- Indexes for queries that do not exist yet, beyond the keys and the open draft index.

## Decisions

| # | Decision | Alternatives discarded and why |
|---|---|---|
| D-1 | **Three tables, staging pattern** (Owner decision B, revised). `catalog_imports` is the record of each import. `catalog_import_items` holds the products under review. `products` holds the published catalog. Publishing copies the items that are not excluded from staging to `products`. | (a) The draft as JSONB in `catalog_imports`: the database could not check it, a long menu could pass the 64 KB row limit, and the product would have two shapes, JSON and columns. (b) One `products` table with an `is_draft` flag: every query, now and later, would have to filter it, a foreign key from a future drop could point to a draft, and the review columns would sit in the live catalog. |
| D-2 | **Four migrations,** one statement each: `006_create_catalog_imports.sql`, `007_create_catalog_imports_open_draft_index.sql`, `008_create_catalog_import_items.sql`, and `009_create_products.sql`. | One file with several statements: `runMigrations` refuses it. |
| D-3 | **One open draft per business in the database:** `CREATE UNIQUE INDEX … ON catalog_imports (business_id) WHERE status = 'draft'`. | (a) A check in code only: two imports at the same time could both open a draft. (b) An `EXCLUDE` constraint inside `CREATE TABLE`: the same result with a construct the team has not used. |
| D-4 | **Money as `price NUMERIC(12,2) NULL CHECK (price >= 0)`** in both product tables. `NULL` is an unknown price, `0` is free. The currency is `currency TEXT NOT NULL CHECK (currency IN ('COP', 'EUR'))` on `catalog_imports` and on each row of `products`. Staging rows take it from their import, since a menu has one currency. | (a) `DOUBLE PRECISION`, as `catalog-lab` uses: inexact for money. (b) Integer cents: each currency would need its own scale, and the SQL would be harder to read. (c) The currency only on the import, also for `products`: every read of a published price would need a join to know what it means. |
| D-5 | **`price_note TEXT NULL`** with `CHECK (price IS NULL OR price_note IS NULL)` in both product tables (Owner decision G). It keeps the menu's words for a product with no price, such as "Precio del día". | (a) Publishing the price text of every product: for a priced product it repeats the price, and it is the model's copy, not a checked value. (b) No note: a customer would see no price and no reason. |
| D-6 | **Review columns only in staging:** `price_text TEXT NULL`, `excluded BOOLEAN NOT NULL DEFAULT false`, and `edited BOOLEAN NOT NULL DEFAULT false` exist in `catalog_import_items` and not in `products`. `UNIQUE (import_id, position)` keeps one product per position, and `position` is `CHECK (position >= 0)`. | The same columns in both tables: the live catalog would carry fields that mean nothing after publishing. |
| D-7 | **No unique constraint on `products (business_id, position)`.** Publishing deletes the old rows and inserts the new ones in one statement, whose parts run in an undefined order (PostgreSQL 17, section 7.8.4). A non-deferrable unique constraint could then see an old row and a new one with the same position at once. The order is kept by the single writer, which `add-catalog-api` tests. | (a) A deferrable unique constraint: it adds a construct only one statement needs. (b) Updating rows in place: publishing replaces the catalog (Owner decision D), so in-place updates would need matching, which is a later change. |
| D-8 | **Promotion and its fingerprint** (Owner decision H). `content_sha256 TEXT NULL` with the same format check as `source_sha256`, and `CHECK (status <> 'published' OR content_sha256 IS NOT NULL)`, so no import is published without it. `promoted_from UUID NULL` stores the `dev` import a `prod` import was copied from. It is not a foreign key, since that row is in another database. A promoted import keeps the source kind, SHA-256, model, and prompt version of the original, so `prod` knows where its catalog came from. | (a) A `promoted` value for `source_kind`: it would hide the original menu's kind and SHA-256 in `prod`. (b) A fingerprint per product row: it cannot tell two catalogs apart when one lacks a product or has another order. |
| D-9 | **Foreign keys without `ON DELETE CASCADE`.** Businesses are deactivated, never deleted (business-import spec), and an import is never deleted while its items or products point to it. | Cascading deletes: a mistaken delete would remove a published catalog silently. |
| D-10 | **`imported_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP` and `published_at TIMESTAMPTZ NULL`,** as in migrations `001` and `005`. | |

## Risks / Trade-offs

- **R-1** [Publishing copies rows, so a product exists twice, in staging and in `products`] → That is the record of what was reviewed. The copies are small, and deleting old imports can be added later if needed.
- **R-2** [The order of `products` is not protected by a unique constraint (D-7)] → `add-catalog-api` writes it in one statement from `catalog_import_items`, where `UNIQUE (import_id, position)` already holds, and tests the order of the public read.
- **R-3** [The tables are deployed before anything uses them] → They are empty and invisible to visitors. Their rules are tested by the migration tests and checked in `dev` (task 2.1).
- **R-4** [`add-catalog-api` may need another column] → It adds a migration of its own, compatible with these (infrastructure spec, "Database migrations").

## Migration Plan

1. Merge. `infra/deploy.sh dev` updates the stack, with no resource change, and applies `006` to `009`.
2. In `dev`, check the tables and their rules (task 2.1).
3. `prod` receives the migrations with its first deploy, from `finish-mvp-rollout`, or with the next deploy.

**Rollback:** nothing uses the tables, so a previous backend version keeps working. Dropping them would take a new migration, written only if the catalog is abandoned.

## Checked in dev

On 2026-12-02, task 2.1, from commit `827438c`:

- `infra/deploy.sh dev` found no stack changes and applied `006` to `009`, and `schema_migrations` lists the four files.
- Each check ran in its own Data API transaction, which was always rolled back, with invented values for a seed business:
  - Two controls were accepted: a valid import with a staging row, and a valid import with a product.
  - Each of these was refused, by the expected constraint:

    | Check | Constraint |
    |---|---|
    | a second draft for the same business | `catalog_imports_one_open_draft` |
    | a published import without `content_sha256` | `catalog_imports_check` |
    | a negative price in staging | `catalog_import_items_price_check` |
    | a price with a price note in staging | `catalog_import_items_check` |
    | two staging rows with one position | `catalog_import_items_import_id_position_key` |
    | a negative price in `products` | `products_price_check` |
    | a price with a price note in `products` | `products_check` |
    | the currency `USD` in `products` | `products_currency_check` |

- A `NUMERIC(12,2)` value reads back through the Data API as text with two decimals, both as the column and as `price::text`: `2500` as `"2500.00"` and `9.5` as `"9.50"`. `1.005` is stored as `"1.01"`, which confirms the rounding found in task 1.1.
- The three tables are empty afterwards, and `GET /businesses` returns the same body, byte for byte, as before the deploy.
