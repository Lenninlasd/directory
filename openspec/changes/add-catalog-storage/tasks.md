# Tasks: Add catalog storage

These tasks start only after the owner approves the whole change in chat and the approval is recorded in `.openspec.yaml`.

**How to work each task:**

- Write the tests first, and confirm they fail for the right reason before writing the code.
- A task that adds or changes behavior ends with `pnpm -r lint`, `pnpm -r typecheck`, `pnpm -r test`, and `pnpm spec:validate` passing. Then the agent stops and reports, and the human commits.
- No test calls AWS. No real menu, product, or price is written to any file of this repository.

## 1. Migrations

- [x] 1.1 Check the constructs the migrations use against the PostgreSQL 17 manual, and confirm Aurora PostgreSQL 17.11 compatibility:
  - `CREATE UNIQUE INDEX … WHERE`;
  - a table-level `UNIQUE` on two columns;
  - a `CHECK` that spans two columns;
  - `NUMERIC(12,2)`.
  - Record the sections and the date in design.md, "Documentation checked".
  - Verify: design.md names each section checked, and nothing contradicts decisions D-3 to D-8.
- [x] 1.2 Add `backend/migrations/006_create_catalog_imports.sql`: one `CREATE TABLE catalog_imports` with the columns and constraints of design D-4, D-8, D-9, and D-10 ("Catalog storage", first scenario).
  - Tests first, in `backend/test/migrations/runMigrations.test.ts`:
    - the file holds one statement;
    - each column with its type and nullability, including `content_sha256` and `promoted_from`;
    - the `CHECK` constraints of status, kind, currency, both SHA-256 formats, and "published needs `content_sha256`";
    - the foreign key to `businesses` without `ON DELETE CASCADE`;
    - no column for the menu file and no `items` column.
  - Verify: the tests pass.
- [ ] 1.3 Add `backend/migrations/007_create_catalog_imports_open_draft_index.sql`: the partial unique index of design D-3 ("Catalog storage", scenario "One open draft per business").
  - Tests first, in the same test file: one statement, `UNIQUE`, on `business_id`, with `WHERE status = 'draft'`.
  - Verify: the tests pass.
- [ ] 1.4 Add `backend/migrations/008_create_catalog_import_items.sql`: one `CREATE TABLE catalog_import_items` with the columns and constraints of design D-4, D-5, D-6, and D-9.
  - Tests first, in the same test file:
    - one statement;
    - each column with its type, nullability, and defaults;
    - `UNIQUE (import_id, position)` and `position >= 0`;
    - `price >= 0` and `price IS NULL OR price_note IS NULL`;
    - the foreign key to `catalog_imports` without `ON DELETE CASCADE`.
  - Verify: the tests pass.
- [ ] 1.5 Add `backend/migrations/009_create_products.sql`: one `CREATE TABLE products` with the columns and constraints of design D-4, D-5, D-7, and D-9.
  - Tests first, in the same test file:
    - one statement;
    - each column with its type and nullability;
    - `price >= 0`, the currency `CHECK`, and `price IS NULL OR price_note IS NULL`;
    - no `price_text`, `excluded`, or `edited` column, and no unique constraint on `position` (design D-7);
    - foreign keys to `businesses` and `catalog_imports` without `ON DELETE CASCADE`.
  - Verify: the tests pass, and the existing test that every migration file holds one statement passes unchanged.

## 2. Check in dev

- [ ] 2.1 Deploy `dev` with `infra/deploy.sh dev`, then check the rules in the database with the AWS CLI (`aws rds-data execute-statement`), using invented values for a seed business. Remove what the check writes.
  - The checks. Each of these is refused:
    - a second draft for the same business;
    - a published import without `content_sha256`;
    - a negative price, and a product with both a price and a price note, in both product tables;
    - the currency `USD` in `products`;
    - two staging rows with the same position in one import.
  - Verify:
    - `schema_migrations` lists `006` to `009`;
    - each check fails with the expected constraint;
    - the three tables are empty afterwards;
    - `GET /businesses` returns the same body as before the deploy.
  - Record the date and the result in design.md, with no values.

## Workflow follow-up

- When every task is done and the owner says so, archive the change in the same pull request, as its last commit: `pnpm exec openspec archive add-catalog-storage --yes`, then `pnpm spec:validate`.
- `add-catalog-api` starts its tasks after this change is archived.
