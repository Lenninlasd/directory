# Tasks: Add the catalog API

These tasks start only after the owner approves the whole change in chat and the approval is recorded in `.openspec.yaml`. `add-catalog-storage`, which they need, was archived on 2026-12-02.

**How to work each task:**

- Write the tests first, and confirm they fail for the right reason before writing the code.
- A task that adds or changes behavior ends with `pnpm -r lint`, `pnpm -r typecheck`, `pnpm -r test`, and `pnpm spec:validate` passing. Then the agent stops and reports, and the human commits.
- No test calls AWS, Anthropic, or reads a real menu. Tests use invented menus only, such as "Limonada" at `8.000`, "Café" at `2,50 €`, or "Sopa del día" with `Precio del día`.
- No real menu, product, or price is written to any file of this repository, including `infra/README.md` and test output (infrastructure spec, "Catalog data loading").

## 1. Catalog rules (domain)

- [x] 1.1 Port the price reading of `catalog-lab/src/catalog_lab/prices.py` to `backend/src/domain/catalogPrice.ts`: read a price text in `COP` or `EUR`, and tell whether a price is unlikely (business-catalog spec, "Reading a price text"; design D-4).
  - Tests first, in `backend/test/domain/catalogPrice.test.ts`: every row of the spec's tables, and every case of `catalog-lab/tests/test_prices.py`, each named with its PRICE id (risk R-2).
  - Verify: the tests pass, and the module imports nothing from Express, Lambda, or the database.
- [x] 1.2 Add the draft product and its field rules to `backend/src/domain/catalogItem.ts`, shared by the file and the product route (business-catalog spec, "Catalog file" and "Price note"; design D-2, D-5).
  - Tests first, in `backend/test/domain/catalogItem.test.ts`:
    - texts of 120 and 121 characters after trimming, and descriptions of 500 and 501;
    - a text that is only spaces;
    - a text with spaces around it is stored trimmed, and a text of 120 accented letters or emoji is valid, since length is counted in Unicode characters;
    - prices `0`, `9999999999.99`, `10000000000`, `-1`, `1.005`, `NaN`, and a string;
    - a product from the file with no price gets its price text as its note, and one with a price gets none;
    - a product with both a price and a price note is invalid.
  - Verify: the tests pass.
- [x] 1.3 Add `backend/src/domain/catalogDoubts.ts`: the doubts of a list of products, whether a draft can be published, and the positions that block it (business-catalog spec, "Price doubts" and "Reading the draft", scenario "Can it be published"; design D-3).
  - Tests first, in `backend/test/domain/catalogDoubts.test.ts`:
    - every rule of the doubts table, and their order;
    - `half_name` with a priced neighbor in the same category, and none with a neighbor in another category or an excluded neighbor, even when the product past the excluded one has a price;
    - an edited product has no `mismatch`, `unverified`, or `no_source`;
    - excluded products never block, and a draft with everything excluded cannot be published;
    - the spec's scenarios "A price that matches its text" and "A conversion mistake".
  - Verify: the tests pass.
- [x] 1.4 Add `backend/src/domain/catalogFingerprint.ts`: the content fingerprint of a list of published products (business-catalog spec, "Content fingerprint"; design D-8).
  - Tests first, in `backend/test/domain/catalogFingerprint.test.ts`:
    - the spec's scenario "A known catalog", with its exact list and hash;
    - a change in each field, in the order, or in the set of products changes the hash;
    - different ids give the same hash;
    - a price given as `"2500.0"` instead of `"2500.00"` is refused, since only the database's text with two decimals is accepted.
  - Verify: the tests pass, and the module uses only `node:crypto`.
- [x] 1.5 Add the catalog file check to `backend/src/import/catalogFile.ts`. It returns the draft products in file order, the currency, and the record values, or every problem with the product's position and field, never the value (business-catalog spec, "Catalog file" and "All or nothing for catalogs").
  - Tests first, in `backend/test/import/catalogFile.test.ts`:
    - one test per scenario of "Catalog file";
    - a file with three invalid products lists all three;
    - nested categories (`Bebidas / Frías`) and products under a `null` category;
    - a problem message with no value in it.
  - Verify: the tests pass.

## 2. Repository

- [x] 2.1 Add the draft queries to `backend/src/repositories/catalogRepository.ts` (design D-1, D-6).
  - Check `jsonb_to_recordset` and `INSERT … SELECT … RETURNING` against the PostgreSQL 17 manual first, and record it in design.md, "Documentation checked".
  - The queries:
    - open a draft, given an `Execute` inside a transaction, as two statements in this order: discard the open draft, then insert the import record and its products in one `WITH` statement (design D-1);
    - read the active business with its draft's revision and number of products;
    - read the draft's products, ordered by position;
    - save one product and add 1 to the revision, in one statement where the product's update reads the `RETURNING` of the revision's update (design D-6).
  - Every value is a named string parameter, cast in SQL, and every id comes from the caller, never from the body.
  - Tests first, in `backend/test/repositories/catalogRepository.test.ts`, with a fake `Execute` as in `businessRepository.test.ts`:
    - the SQL and parameters of each query;
    - records turned into products, with `price` kept as text for the fingerprint and turned into a number for responses (design D-12);
    - a record with an unexpected value throws;
    - opening a draft sends the discard first, as its own statement, then the insert;
    - saving keeps `price_text`, sets `edited`, and adds 1 to `revision` in the same statement, and the product's update reads the `RETURNING` of the import's update;
    - saving tells whether a product was saved, so the service can answer `no_draft`.
  - Verify: the tests pass.
- [x] 2.2 Add the publish statement and the public read to the same repository (design D-7, D-12).
  - Publish is one statement with a `WITH` clause, matching the draft on business, status, and revision, storing `content_sha256`, and copying the staging rows that are not excluded. The deletion and the insertion read the `RETURNING` of the import's update. It returns how many products were published, or no row when the revision did not match.
  - The public read is one statement that tells "no active business" from "active with no catalog", with products ordered by `position`.
  - Tests first, in the same test file:
    - the publish statement is a single `WITH` statement with the revision and fingerprint parameters, and an empty result means `draft_changed`;
    - the deletion and the insertion read the `RETURNING` of the import's update, so a revision that does not match touches no product;
    - prices come back as numbers in the public read;
    - the public read selects `price_note`, and never touches `catalog_import_items` or any private column of `businesses`.
  - Verify: the tests pass.

## 3. Commands

- [x] 3.1 Add `backend/scripts/import-catalog.ts`, for `dev` only (business-catalog spec, "Catalog import command", "All or nothing for catalogs", "One open draft per business", and "Import record for catalogs"; design D-11).
  - Arguments `dev <business-id> <file> [--apply]`. The dry run prints only the business's name, counts, and whether an open draft would be replaced, and `--apply` writes in one transaction. `prod` is refused before anything is read.
  - Reuse `readStackSettingsWithAwsCli` and `createDataApi`, injected as dependencies like `ImportDependencies`.
  - Tests first, in `backend/test/scripts/importCatalog.test.ts`, with fake dependencies:
    - one test per scenario of "Catalog import command";
    - a refused file writes nothing;
    - a database failure rolls back and exits non-zero;
    - the output never holds a product name, price, price text, price note, or description of the invented file.
  - Verify: the tests pass, and the command prints its usage when run with no arguments.
- [x] 3.2 Add `backend/scripts/promote-catalog.ts` (business-catalog spec, "Catalog promotion"; design D-9, D-10).
  - Arguments `<google-place-id> [--apply]`. It reads both stacks, compares fingerprints, asks for `prod` to be typed, writes in one `prod` transaction, reads the products back, and recomputes the fingerprint.
  - Reuse the confirmation prompt of `import-businesses.ts`, with fake `dev` and `prod` databases in the tests.
  - Tests first, in `backend/test/scripts/promoteCatalog.test.ts`:
    - one test per scenario of "Catalog promotion";
    - a fingerprint that differs after writing rolls back, and `prod` is as it was;
    - the `prod` import record copies the `dev` values and sets `promoted_from`;
    - the output never holds a product name, price, price note, or description.
  - Document both commands in `infra/README.md`, next to the business import, as one flow: import into `dev`, review and publish there, then promote. Use an invented example.
  - Verify: the tests pass, and both documented commands print their usage when run with no arguments.

## 4. API

- [x] 4.1 Add `GET /businesses/{id}/catalog` (business-catalog spec, "Public catalog"; design D-13).
  - Add `backend/src/services/catalogService.ts` and `backend/src/http/catalogHandlers.ts`, the route in `app.ts`, the wiring in `handlers/lambda.ts`, and the `HttpApi` event in `infra/template.yaml`.
  - Tests first:
    - the service, in `backend/test/services/catalogService.test.ts`: a malformed id never reaches the repository;
    - the route, in `backend/test/app.catalog.test.ts` as in `app.openingHours.test.ts`: one test per scenario, a product has exactly seven fields, and the logs hold no request data.
  - Verify: the tests pass, and `sam validate --lint` passes on `infra/template.yaml`.
- [x] 4.2 Add `GET /businesses/{id}/catalog/draft` (business-catalog spec, "Admin catalog routes" and "Reading the draft").
  - The route runs, in order: its log line, the admin key check, and its handler, with no body read. `EditingOutcome` gains `read` (design D-13).
  - Tests first, in `backend/test/app.catalog.test.ts` and the service test:
    - every scenario of "Admin catalog routes";
    - the body of "A draft with a doubt", and `canPublish`;
    - a successful read is logged with the outcome `read`;
    - the log line holds no key, header, or product value.
  - Verify: the tests pass, and the existing opening hours route tests pass unchanged.
- [x] 4.3 Add `PUT /businesses/{id}/catalog/draft/items/{position}` (business-catalog spec, "Saving a draft product"; design D-6).
  - Tests first:
    - every scenario of the requirement, including "Writing a price note";
    - positions `-1`, `1.5`, `abc`, and the number of products;
    - a body with an eighth field, or without `excluded`;
    - a body over 4 KB gets `invalid_item`;
    - `not_found` and `no_draft` are told apart;
    - the order of the checks: an invalid body for an unknown business gets `invalid_item`, and a position outside a business with no draft gets `no_draft`;
    - a draft that is published or replaced between the first read and the save gets `no_draft`, and no product changes.
  - Verify: the tests pass.
- [x] 4.4 Add `POST /businesses/{id}/catalog/draft/publish` (business-catalog spec, "Publishing a catalog"; design D-7, D-8).
  - `EditingOutcome` gains `published` and `conflict` (design D-13).
  - Tests first:
    - every scenario of the requirement, including "Several problems at once";
    - the order of the checks: a stale revision on a draft with everything excluded also gets `draft_changed`;
    - a publish is logged with the outcome `published`, and each `409` with `conflict`;
    - `doubtful_prices` lists only products that are not excluded;
    - the doubts and the fingerprint are computed from the draft read at the sent revision;
    - a product with no price is published with its price note;
    - the response matches "Public catalog".
  - Verify:
    - the tests pass;
    - `infra/template.yaml` has the three admin events, and `sam validate --lint` passes;
    - the stack has exactly the routes of "Backend deployment" (infrastructure delta).

## 5. Check in dev

- [x] 5.1 Deploy `dev` with `infra/deploy.sh dev`.
  - Verify: `GET /businesses/{id}/catalog` for a seed business answers `{ "currency": null, "products": [] }`, and `GET /businesses` returns the same body as before the deploy.
- [x] 5.2 Run the whole `dev` flow with two files kept outside the repository:
  - a file of 300 invented products, with every text at its longest and with accented letters (risk R-3);
  - one real menu's file, written by hand or exported by `catalog-lab` if its exporter exists (risk R-8), with at least one product with no price.
  - For each file:
    - a dry run, then `--apply`, then `--apply` again, which discards the first draft (design D-1);
    - read the draft;
    - save a product with a corrected price, write a price note, and exclude a product;
    - publish with a stale revision (`draft_changed`) and check that `GET /businesses/{id}/catalog` did not change (design D-7), then publish with the current one;
    - read `GET /businesses/{id}/catalog`;
    - check that the stored `content_sha256` equals the fingerprint recomputed from the business's rows of `products`, read with the Data API. The public response has no positions, so it cannot be used (design D-8).
  - Verify: each response matches the spec. Record in design.md the date, the counts, and the largest import's size, with no product values. If the 300-product import fails, follow risk R-3 before going on.
  - Also run `promote-catalog` as a dry run if `prod` exists, and record the two fingerprints it prints.

## Workflow follow-up

- When every task is done and the owner says so, archive the change in the same pull request, as its last commit: `pnpm exec openspec archive add-catalog-api --yes`, then `pnpm spec:validate`.
- After `finish-mvp-rollout` creates `prod` and this change is deployed there, promote one reviewed catalog with `promote-catalog --apply`, and check that the latest published import of that business has the same `content_sha256` in both environments (risk R-7).
