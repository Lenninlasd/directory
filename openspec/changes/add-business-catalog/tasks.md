# Tasks: Store business catalogs

These tasks start only after the owner approves the whole change in chat and the approval is recorded in `.openspec.yaml`.

**How to work each task:**

- Write the tests first, and confirm they fail for the right reason before writing the code.
- A task that adds or changes behavior ends with `pnpm -r lint`, `pnpm -r typecheck`, `pnpm -r test`, and `pnpm spec:validate` passing. Then the agent stops and reports, and the human commits.
- No test calls AWS, Anthropic, or reads a real menu. Tests use invented menus only, such as "Limonada" at `8.000` or "Café" at `2,50 €`.
- No real menu, product, or price is written to any file of this repository, including `infra/README.md` and test output (infrastructure spec, "Catalog data loading").

## 1. Database

- [ ] 1.1 Add the three migrations of design D-3: `006_create_catalog_imports.sql`, `007_create_catalog_imports_open_draft_index.sql`, and `008_create_products.sql`, one statement each (design D-1, D-2).
  - First check `CREATE UNIQUE INDEX … WHERE` and `jsonb_array_elements … WITH ORDINALITY` against the PostgreSQL 17 manual, and confirm Aurora PostgreSQL 17.11 compatibility. Record both in design.md, "Documentation checked".
  - `catalog_imports`: `business_id` references `businesses`, and `CHECK` constraints cover `status`, `source_kind`, `currency`, the SHA-256 format, and `jsonb_typeof(items) = 'array'`. `revision` is `INTEGER NOT NULL DEFAULT 0`.
  - `products`: `business_id` and `import_id` are foreign keys, `price` is `NUMERIC(12,2) NULL CHECK (price >= 0)`, and `currency` has the same `CHECK`.
  - Tests first, in `backend/test/migrations/runMigrations.test.ts`: each file holds one statement, and the columns, constraints, and partial unique index are present. No column stores the menu file.
  - Verify: the tests pass.

## 2. Catalog rules (domain)

- [ ] 2.1 Port the price reading of `catalog-lab/src/catalog_lab/prices.py` to `backend/src/domain/catalogPrice.ts`: read a price text in `COP` or `EUR`, and tell whether a price is unlikely (business-catalog spec, "Reading a price text"; design D-5).
  - Tests first, in `backend/test/domain/catalogPrice.test.ts`: every row of the spec's tables, and every case of `catalog-lab/tests/test_prices.py`, each named with its PRICE id (risk R-2).
  - Verify: the tests pass, and the module imports nothing from Express, Lambda, or the database.
- [ ] 2.2 Add the field rules shared by the file and the product route to `backend/src/domain/catalogItem.ts` (business-catalog spec, "Catalog file", first scenario; design D-6).
  - Tests first, in `backend/test/domain/catalogItem.test.ts`: the edges of each rule.
    - Texts of 120 and 121 characters after trimming, and descriptions of 500 and 501.
    - A text that is only spaces.
    - Prices `0`, `9999999999.99`, `10000000000`, `-1`, `1.005`, `NaN`, and a string.
    - `null` where it is allowed and where it is not.
  - Verify: the tests pass.
- [ ] 2.3 Add `backend/src/domain/catalogDoubts.ts`: the doubts of a list of items, whether a draft can be published, and the positions that block it (business-catalog spec, "Price doubts" and "Reading the draft", scenario "Can it be published"; design D-4).
  - Tests first, in `backend/test/domain/catalogDoubts.test.ts`:
    - Every rule of the doubts table, and the order of the doubts.
    - `half_name` with a priced neighbor in the same category, and none with a neighbor in another category or an excluded neighbor.
    - An edited item has no `mismatch`, `unverified`, or `no_source`.
    - Excluded items never block, and a draft with everything excluded cannot be published.
    - The spec's scenarios "A price that matches its text" and "A conversion mistake".
  - Verify: the tests pass.
- [ ] 2.4 Add the catalog file check to `backend/src/import/catalogFile.ts`: it returns the items in file order, the currency, and the record values, or every problem with the product's position and field, never the value (business-catalog spec, "Catalog file" and "All or nothing for catalogs").
  - Tests first, in `backend/test/import/catalogFile.test.ts`: one test per scenario of "Catalog file", a file with three invalid products listing all three, nested categories (`Bebidas / Frías`), products under a `null` category, and a problem message with no value in it.
  - Verify: the tests pass.

## 3. Repository

- [ ] 3.1 Add the draft queries to `backend/src/repositories/catalogRepository.ts` (design D-7, D-8):
  - open a draft: discard the open one and insert the new one, given an `Execute` inside a transaction;
  - read the active business with its draft's revision and length;
  - read the draft's items as one row per product, with `WITH ORDINALITY`;
  - save one product with `jsonb_set`.
  - Every value is a named string parameter, cast in SQL, and every id comes from the caller, never from the body.
  - Tests first, in `backend/test/repositories/catalogRepository.test.ts`, with a fake `Execute`, as `businessRepository.test.ts` does:
    - the SQL and parameters of each query;
    - records turned into items, with `price` from text to number (design D-10);
    - a record with an unexpected value throws;
    - saving keeps `priceText`, sets `edited`, and adds 1 to `revision`.
  - Verify: the tests pass.
- [ ] 3.2 Add the publish statement and the public read to the same repository (design D-9, D-10).
  - Publish is one statement with a `WITH` clause, matching the draft on business, status, and revision. It returns how many products were published, or no row when the revision did not match.
  - The public read is one statement that tells "no active business" from "active with no catalog", with products ordered by `position`.
  - Tests first, in the same test file: the statement is a single `WITH` statement with the revision parameter, an empty result means `draft_changed`, prices come back as numbers, and the public read never selects `price_text`, `items`, or any private column of `businesses`.
  - Verify: the tests pass.

## 4. Import command

- [ ] 4.1 Add `backend/scripts/import-catalog.ts` (business-catalog spec, "Catalog import command", "All or nothing for catalogs", "One open draft per business", and "Import record for catalogs"; design D-12).
  - Arguments `<dev|prod> <business-id> <file> [--apply]`. The dry run prints counts only. `--apply` writes in one transaction. `prod` asks for `prod` to be typed.
  - Reuse `readStackSettingsWithAwsCli`, `createDataApi`, and the confirmation prompt of `import-businesses.ts`, injected as dependencies like `ImportDependencies`.
  - Tests first, in `backend/test/scripts/importCatalog.test.ts`, with fake dependencies:
    - one test per scenario of "Catalog import command";
    - a refused file writes nothing;
    - a database failure rolls back and exits non-zero;
    - the output never holds a product name, price, price text, or description of the invented file.
  - Document the command in `infra/README.md`, next to the business import, with an invented example.
  - Verify: the tests pass, and the documented command prints its usage when run with no arguments.

## 5. API

- [ ] 5.1 Add `GET /businesses/{id}/catalog` (business-catalog spec, "Public catalog"; design D-11).
  - Add `backend/src/services/catalogService.ts` and `backend/src/http/catalogHandlers.ts`, the route in `app.ts`, the wiring in `handlers/lambda.ts`, and the `HttpApi` event in `infra/template.yaml`.
  - Tests first:
    - The service, in `backend/test/services/catalogService.test.ts`: a malformed id never reaches the repository.
    - The route, in `backend/test/app.catalog.test.ts`, as `app.openingHours.test.ts` does: one test per scenario. A product has exactly six fields, and the logs hold no request data.
  - Verify: the tests pass, and `sam validate --lint` passes on `infra/template.yaml`.
- [ ] 5.2 Add `GET /businesses/{id}/catalog/draft` (business-catalog spec, "Admin catalog routes" and "Reading the draft").
  - The route runs, in order: its log line, the admin key check, and its handler. `EditingOutcome` gains `published` and `conflict`.
  - Tests first, in `backend/test/app.catalog.test.ts` and the service test:
    - every scenario of "Admin catalog routes";
    - the body of "A draft with a doubt";
    - `canPublish`;
    - the log line holds no key, header, or product value.
  - Verify: the tests pass, and so does the existing opening hours route test, unchanged.
- [ ] 5.3 Add `PUT /businesses/{id}/catalog/draft/items/{position}` (business-catalog spec, "Saving a draft product"; design D-8).
  - Tests first:
    - every scenario of the requirement;
    - positions `-1`, `1.5`, `abc`, and the length of the draft;
    - a body with a seventh field, or without `excluded`;
    - a body over 4 KB gets `invalid_item`;
    - `not_found` and `no_draft` are told apart.
  - Verify: the tests pass.
- [ ] 5.4 Add `POST /businesses/{id}/catalog/draft/publish` (business-catalog spec, "Publishing a catalog"; design D-9).
  - Tests first:
    - every scenario of the requirement;
    - `doubtful_prices` lists only products that are not excluded;
    - the doubts are checked on the draft read at the sent revision;
    - the response matches "Public catalog".
  - Verify: the tests pass, and `infra/template.yaml` has the three admin events. `sam validate --lint` passes, and the stack still has exactly the routes of "Backend deployment" (infrastructure delta).

## 6. Check in dev

- [ ] 6.1 Deploy `dev` with `infra/deploy.sh dev`. Migrations `006` to `008` apply, and `GET /businesses` answers as before.
  - Verify: `schema_migrations` lists the three files. `GET /businesses/{id}/catalog` for a seed business answers `{ "currency": null, "products": [] }`. `GET /businesses` returns the same body as before the deploy.
- [ ] 6.2 Run the whole flow in `dev` with two files kept outside the repository:
  - a file of 300 invented products with long descriptions (risk R-3);
  - one real menu's file written by hand, or exported by `catalog-lab` if its exporter exists (risk R-6).
  - For each file: a dry run, `--apply`, reading the draft, saving a product with a corrected price, excluding one, publishing with a stale revision (`draft_changed`), publishing with the current one, and reading `GET /businesses/{id}/catalog`.
  - Verify: each response matches the spec. Record in design.md the date, the counts, and the size of the largest draft read, with no product values. If the 300-product import fails, follow risk R-3 before going on.

## Workflow follow-up

- When every task is done and the owner says so, archive the change in the same pull request, as its last commit: `pnpm exec openspec archive add-business-catalog --yes`, then `pnpm spec:validate`.
