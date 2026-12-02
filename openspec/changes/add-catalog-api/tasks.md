# Tasks: Add the catalog API

These tasks start only after the owner approves the whole change in chat and the approval is recorded in `.openspec.yaml`, and after `add-catalog-storage` is archived.

**How to work each task:**

- Write the tests first, and confirm they fail for the right reason before writing the code.
- A task that adds or changes behavior ends with `pnpm -r lint`, `pnpm -r typecheck`, `pnpm -r test`, and `pnpm spec:validate` passing. Then the agent stops and reports, and the human commits.
- No test calls AWS, Anthropic, or reads a real menu. Tests use invented menus only, such as "Limonada" at `8.000`, "Café" at `2,50 €`, or "Sopa del día" with `Precio del día`.
- No real menu, product, or price is written to any file of this repository, including `infra/README.md` and test output (infrastructure spec, "Catalog data loading").

## 1. Catalog rules (domain)

- [ ] 1.1 Port the price reading of `catalog-lab/src/catalog_lab/prices.py` to `backend/src/domain/catalogPrice.ts`: read a price text in `COP` or `EUR`, and tell whether a price is unlikely (business-catalog spec, "Reading a price text"; design D-4).
  - Tests first, in `backend/test/domain/catalogPrice.test.ts`: every row of the spec's tables, and every case of `catalog-lab/tests/test_prices.py`, each named with its PRICE id (risk R-2).
  - Verify: the tests pass, and the module imports nothing from Express, Lambda, or the database.
- [ ] 1.2 Add the draft product and its field rules to `backend/src/domain/catalogItem.ts`, shared by the file and the product route (business-catalog spec, "Catalog file" and "Price note"; design D-1, D-2, D-5).
  - Tests first, in `backend/test/domain/catalogItem.test.ts`:
    - texts of 120 and 121 characters after trimming, and descriptions of 500 and 501;
    - a text that is only spaces;
    - prices `0`, `9999999999.99`, `10000000000`, `-1`, `1.005`, `NaN`, and a string;
    - a product from the file with no price gets its price text as its note, and one with a price gets none;
    - a product with both a price and a price note is invalid.
  - Verify: the tests pass.
- [ ] 1.3 Add `backend/src/domain/catalogDoubts.ts`: the doubts of a list of products, whether a draft can be published, and the positions that block it (business-catalog spec, "Price doubts" and "Reading the draft", scenario "Can it be published"; design D-3).
  - Tests first, in `backend/test/domain/catalogDoubts.test.ts`:
    - every rule of the doubts table, and their order;
    - `half_name` with a priced neighbor in the same category, and none with a neighbor in another category or an excluded neighbor;
    - an edited product has no `mismatch`, `unverified`, or `no_source`;
    - excluded products never block, and a draft with everything excluded cannot be published;
    - the spec's scenarios "A price that matches its text" and "A conversion mistake".
  - Verify: the tests pass.
- [ ] 1.4 Add the catalog file check to `backend/src/import/catalogFile.ts`. It returns the draft products in file order, the currency, and the record values, or every problem with the product's position and field, never the value (business-catalog spec, "Catalog file" and "All or nothing for catalogs").
  - Tests first, in `backend/test/import/catalogFile.test.ts`:
    - one test per scenario of "Catalog file";
    - a file with three invalid products lists all three;
    - nested categories (`Bebidas / Frías`) and products under a `null` category;
    - a problem message with no value in it.
  - Verify: the tests pass.

## 2. Repository

- [ ] 2.1 Add the draft queries to `backend/src/repositories/catalogRepository.ts` (design D-6, D-7).
  - Check `jsonb_array_elements … WITH ORDINALITY` and `jsonb_set` against the PostgreSQL 17 manual first, and record it in design.md, "Documentation checked".
  - The queries:
    - open a draft: discard the open one and insert the new one, given an `Execute` inside a transaction;
    - read the active business with its draft's revision and length;
    - read the draft's products, one row each;
    - save one product with `jsonb_set`.
  - Every value is a named string parameter, cast in SQL, and every id comes from the caller, never from the body.
  - Tests first, in `backend/test/repositories/catalogRepository.test.ts`, with a fake `Execute` as in `businessRepository.test.ts`:
    - the SQL and parameters of each query;
    - records turned into products, with `price` from text to number (design D-9);
    - a record with an unexpected value throws;
    - saving keeps `priceText`, sets `edited`, and adds 1 to `revision`.
  - Verify: the tests pass.
- [ ] 2.2 Add the publish statement and the public read to the same repository (design D-8, D-9).
  - Publish is one statement with a `WITH` clause, matching the draft on business, status, and revision, and copying `priceNote` to `price_note`. It returns how many products were published, or no row when the revision did not match.
  - The public read is one statement that tells "no active business" from "active with no catalog", with products ordered by `position`.
  - Tests first, in the same test file:
    - the publish statement is a single `WITH` statement with the revision parameter, and an empty result means `draft_changed`;
    - prices come back as numbers;
    - the public read selects `price_note`, and never `items` or any private column of `businesses`.
  - Verify: the tests pass.

## 3. Import command

- [ ] 3.1 Add `backend/scripts/import-catalog.ts` (business-catalog spec, "Catalog import command", "All or nothing for catalogs", "One open draft per business", and "Import record for catalogs"; design D-11).
  - Arguments `<dev|prod> <business-id> <file> [--apply]`. The dry run prints counts only, `--apply` writes in one transaction, and `prod` asks for `prod` to be typed.
  - Reuse `readStackSettingsWithAwsCli`, `createDataApi`, and the confirmation prompt of `import-businesses.ts`, injected as dependencies like `ImportDependencies`.
  - Tests first, in `backend/test/scripts/importCatalog.test.ts`, with fake dependencies:
    - one test per scenario of "Catalog import command";
    - a refused file writes nothing;
    - a database failure rolls back and exits non-zero;
    - the output never holds a product name, price, price text, price note, or description of the invented file.
  - Document the command in `infra/README.md`, next to the business import, with an invented example.
  - Verify: the tests pass, and the documented command prints its usage when run with no arguments.

## 4. API

- [ ] 4.1 Add `GET /businesses/{id}/catalog` (business-catalog spec, "Public catalog"; design D-10).
  - Add `backend/src/services/catalogService.ts` and `backend/src/http/catalogHandlers.ts`, the route in `app.ts`, the wiring in `handlers/lambda.ts`, and the `HttpApi` event in `infra/template.yaml`.
  - Tests first:
    - the service, in `backend/test/services/catalogService.test.ts`: a malformed id never reaches the repository;
    - the route, in `backend/test/app.catalog.test.ts` as in `app.openingHours.test.ts`: one test per scenario, a product has exactly seven fields, and the logs hold no request data.
  - Verify: the tests pass, and `sam validate --lint` passes on `infra/template.yaml`.
- [ ] 4.2 Add `GET /businesses/{id}/catalog/draft` (business-catalog spec, "Admin catalog routes" and "Reading the draft").
  - The route runs, in order: its log line, the admin key check, and its handler. `EditingOutcome` gains `published` and `conflict`.
  - Tests first, in `backend/test/app.catalog.test.ts` and the service test:
    - every scenario of "Admin catalog routes";
    - the body of "A draft with a doubt", and `canPublish`;
    - the log line holds no key, header, or product value.
  - Verify: the tests pass, and the existing opening hours route tests pass unchanged.
- [ ] 4.3 Add `PUT /businesses/{id}/catalog/draft/items/{position}` (business-catalog spec, "Saving a draft product"; design D-7).
  - Tests first:
    - every scenario of the requirement, including "Writing a price note";
    - positions `-1`, `1.5`, `abc`, and the length of the draft;
    - a body with an eighth field, or without `excluded`;
    - a body over 4 KB gets `invalid_item`;
    - `not_found` and `no_draft` are told apart.
  - Verify: the tests pass.
- [ ] 4.4 Add `POST /businesses/{id}/catalog/draft/publish` (business-catalog spec, "Publishing a catalog"; design D-8).
  - Tests first:
    - every scenario of the requirement;
    - `doubtful_prices` lists only products that are not excluded;
    - the doubts are checked on the draft read at the sent revision;
    - a product with no price is published with its price note;
    - the response matches "Public catalog".
  - Verify:
    - the tests pass;
    - `infra/template.yaml` has the three admin events, and `sam validate --lint` passes;
    - the stack has exactly the routes of "Backend deployment" (infrastructure delta).

## 5. Check in dev

- [ ] 5.1 Deploy `dev` with `infra/deploy.sh dev`.
  - Verify: `GET /businesses/{id}/catalog` for a seed business answers `{ "currency": null, "products": [] }`, and `GET /businesses` returns the same body as before the deploy.
- [ ] 5.2 Run the whole flow in `dev` with two files kept outside the repository:
  - a file of 300 invented products with long descriptions (risk R-3);
  - one real menu's file, written by hand or exported by `catalog-lab` if its exporter exists (risk R-7), with at least one product with no price.
  - For each file:
    - a dry run, then `--apply`;
    - read the draft;
    - save a product with a corrected price, write a price note, and exclude a product;
    - publish with a stale revision (`draft_changed`), then with the current one;
    - read `GET /businesses/{id}/catalog`.
  - Verify: each response matches the spec. Record in design.md the date, the counts, and the size of the largest draft read, with no product values. If the 300-product import fails, follow risk R-3 before going on.

## Workflow follow-up

- When every task is done and the owner says so, archive the change in the same pull request, as its last commit: `pnpm exec openspec archive add-catalog-api --yes`, then `pnpm spec:validate`.
