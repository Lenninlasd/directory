# Tasks: Add catalog storage

These tasks start only after the owner approves the whole change in chat and the approval is recorded in `.openspec.yaml`.

**How to work each task:**

- Write the tests first, and confirm they fail for the right reason before writing the code.
- A task that adds or changes behavior ends with `pnpm -r lint`, `pnpm -r typecheck`, `pnpm -r test`, and `pnpm spec:validate` passing. Then the agent stops and reports, and the human commits.
- No test calls AWS. No real menu, product, or price is written to any file of this repository.

## 1. Migrations

- [ ] 1.1 Check `CREATE UNIQUE INDEX … WHERE`, `CHECK` with `jsonb_typeof`, and `NUMERIC(12,2)` against the PostgreSQL 17 manual, and confirm Aurora PostgreSQL 17.11 compatibility. Record the sections and the date in design.md, "Documentation checked".
  - Verify: design.md names each section checked, and nothing contradicts decisions D-3 to D-6.
- [ ] 1.2 Add `backend/migrations/006_create_catalog_imports.sql`: one `CREATE TABLE catalog_imports` with the columns and constraints of design D-4, D-6, D-7, and D-8 ("Catalog storage", first scenario).
  - Tests first, in `backend/test/migrations/runMigrations.test.ts`:
    - the file holds one statement;
    - each column with its type and nullability;
    - the `CHECK` constraints of status, kind, currency, SHA-256, and `jsonb_typeof(items)`;
    - the foreign key to `businesses` without `ON DELETE CASCADE`;
    - no column for the menu file.
  - Verify: the tests pass.
- [ ] 1.3 Add `backend/migrations/007_create_catalog_imports_open_draft_index.sql`: the partial unique index of design D-3 ("Catalog storage", scenario "One open draft per business").
  - Tests first, in the same test file: one statement, `UNIQUE`, on `business_id`, with `WHERE status = 'draft'`.
  - Verify: the tests pass.
- [ ] 1.4 Add `backend/migrations/008_create_products.sql`: one `CREATE TABLE products` with the columns and constraints of design D-4, D-5, and D-7.
  - Tests first, in the same test file:
    - one statement;
    - each column with its type and nullability;
    - `price >= 0`;
    - the currency `CHECK`;
    - `price IS NULL OR price_note IS NULL`;
    - foreign keys to `businesses` and `catalog_imports` without `ON DELETE CASCADE`.
  - Verify: the tests pass, and the existing test that every migration file holds one statement passes unchanged.

## 2. Check in dev

- [ ] 2.1 Deploy `dev` with `infra/deploy.sh dev`, then check the rules in the database with the AWS CLI (`aws rds-data execute-statement`), using invented values for a seed business. Remove what the check writes.
  - The checks:
    - a second draft for the same business is refused;
    - a negative price, the currency `USD`, and a product with both a price and a price note are refused;
    - `items` that is not a JSON list is refused.
  - Verify:
    - `schema_migrations` lists `006` to `008`;
    - each check fails with the expected constraint;
    - both tables are empty afterwards;
    - `GET /businesses` returns the same body as before the deploy.
  - Record the date and the result in design.md, with no values.

## Workflow follow-up

- When every task is done and the owner says so, archive the change in the same pull request, as its last commit: `pnpm exec openspec archive add-catalog-storage --yes`, then `pnpm spec:validate`.
- `add-catalog-api` starts its tasks after this change is archived.
