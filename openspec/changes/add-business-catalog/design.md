# Design: Store business catalogs

## Context

- **Motivation and owner decisions:** see proposal.md, "Why" and "Owner decisions" A to E. The behavior is in the business-catalog spec and the two deltas.
- **What `catalog-lab` produces.** Each answer of the model is an `Extraction`: `is_menu`, `currency` (`COP`, `EUR`, or `null`), and `categories`, each with `name` and `products` (`name`, `variant`, `price_text`, `price`, `description`), in `catalog-lab/src/catalog_lab/schema.py`. The answers are saved in a run's `results.jsonl`. Its `scripts/export_front.py` already turns them into files for the playground. The "Catalog file" of the spec is the same extraction in camelCase, plus the model, the prompt version, and the menu's kind and SHA-256.
- **The price rules.** `catalog-lab/src/catalog_lab/prices.py` (76 lines) reads a price text in pesos or euros, and its tests are PRICE-1 to PRICE-11 of `catalog-lab/SPEC.md`. `score.py` turns the result into the warnings `unverified`, `mismatch`, `unlikely`, `no_source`, and `no_currency`, and finds `half_name` entries. "Reading a price text" and "Price doubts" in the spec copy those rules.
- **The backend today.**
  - `app.ts` mounts each editing route as: log line, admin key check, JSON body of at most 4 KB, handler (`http/editingRequest.ts`).
  - `db/dataApi.ts` sends only string parameters and reads records in the Data API's JSON format. `inTransaction` uses `BeginTransaction`, which only the developer's credentials may call: the Lambda role has `rds-data:ExecuteStatement` alone (`infra/template.yaml`).
  - `scripts/import-businesses.ts` is the model for the new command: arguments, dry run, `--apply`, `prod` confirmation, stack settings read with the AWS CLI through `migrate.ts`.
  - `runMigrations` allows one statement per migration file (archived plan 002, P-11). The engine is Aurora PostgreSQL `17.11`.
  - The HTTP API's CORS allows `GET`, `POST`, and `PUT` with the `authorization` and `content-type` headers.
- **Documentation checked on 2026-12-01:**
  - RDS Data API, "Limitations": a response is at most 1 MiB, **one row of a result is at most 64 KB**, and a JSON-formatted result at most 10 MB. `ExecuteStatement`: `sql` is at most 65,536 characters.
  - RDS Data API, `ResultSetOptions`: `decimalReturnType` defaults to `STRING`, so a `numeric` value comes back as text. AWS recommends keeping that default for money.
  - PostgreSQL 17 manual, section 7.8.4: the data-modifying statements of one `WITH` run on the same snapshot and see each other's results only through `RETURNING`. Updating the same row twice in one statement is not supported. Aurora PostgreSQL 17.11 is compatible with PostgreSQL 17.11.
  - Still to check while writing the migrations (task 1.1): `CREATE UNIQUE INDEX … WHERE` and `jsonb_array_elements … WITH ORDINALITY` in the PostgreSQL 17 manual.

## Goals / Non-Goals

**Goals:**

- One file per menu goes from `catalog-lab` to a published catalog with two kinds of action: one command, then a few admin requests.
- The money rules are code, tested with the same cases as `catalog-lab`, and a price that code cannot check is never published unseen.
- The Lambda keeps its IAM role and its 10-second limit.

**Non-Goals:**

- Sharing code with `catalog-lab`. It is Python, separate, and throwaway, so its rules are ported and the two may drift (risk R-1).
- Any change to `GET /businesses` or the frontend.

## Decisions

| # | Decision | Alternatives discarded and why |
|---|---|---|
| D-1 | **Two tables** (Owner decision B). `catalog_imports` keeps every applied file: business, status (`draft`, `published`, `discarded`), source kind and SHA-256, model, prompt version, currency, `items` as a JSONB array, `revision`, `imported_at`, and `published_at`. `products` keeps the published catalog: id, business, the import it came from, `position`, `category`, `name`, `variant`, `price numeric(12,2)`, `currency`, and `description`. | (a) A third table with one row per draft product: it adds a table, and the draft is written once and read whole. (b) One JSONB document for everything: every later change to one product would rewrite the document, and drops could not point to a product with a foreign key. |
| D-2 | **One open draft per business, enforced by the database:** a unique index on `catalog_imports (business_id) WHERE status = 'draft'`. The command discards the open draft and inserts the new one in one transaction. | (a) Checking in code only: two imports at the same time could both open a draft. (b) An `EXCLUDE` constraint inside `CREATE TABLE`: it does the same with a construct the team has not used. |
| D-3 | **Three migrations,** since each file holds one statement: `006_create_catalog_imports.sql`, `007_create_catalog_imports_open_draft_index.sql`, and `008_create_products.sql`. `CHECK` constraints cover the status, kind, currency, SHA-256 format, `jsonb_typeof(items) = 'array'`, and `price >= 0`. Both tables are new, so the deployed backend is not affected. | One file with several statements: `runMigrations` refuses it. |
| D-4 | **Doubts are computed when read, never stored.** The repository returns the stored items, and the domain module computes the doubts of the whole list on every read of the draft and before publishing. An item stores `edited` and `excluded`, not doubts. | Storing doubts with each item: `half_name` depends on the neighbors, so saving one product could leave a stale doubt on another. |
| D-5 | **Ported price rules in `backend/src/domain/catalogPrice.ts` and `catalogDoubts.ts`,** with no framework imports. Amounts are compared in cents (`Math.round(amount * 100)`), as `catalog-lab` rounds before comparing. The tests copy the PRICE cases of `catalog-lab/SPEC.md` and the doubt rules of `score.py`. | (a) Trusting the doubts in the file: the model's side would decide what is checked ("the AI proposes, code validates"). (b) Calling Python from the command: a second runtime for one function. |
| D-6 | **Field rules in one module,** `backend/src/domain/catalogItem.ts`, used by the catalog file check and by the product route, so the file and the admin follow the same limits. The longest product body is under the 4 KB limit of `readJsonBody`: 120 + 120 + 120 + 500 characters, at most 4 bytes each, plus the keys. | Separate rules per entry point: they would drift. |
| D-7 | **The draft is read as one row per product:** `jsonb_array_elements(items) WITH ORDINALITY`. A draft of 300 products then never has a 64 KB row, and the response stays far below 1 MiB. The command writes the whole list as one JSON string parameter, cast to `jsonb`. | Reading `items::text` as one value: a long menu with descriptions could pass the 64 KB row limit and fail only in `dev`. |
| D-8 | **Saving a product is one `UPDATE`:** `jsonb_set` on its position, keeping the stored `priceText`, setting `edited`, and adding 1 to `revision`, only while the draft is open and the position exists. The service first reads the business, the draft's revision, and its length to tell `not_found` from `no_draft`. Then it reads the draft again to answer. | Reading, changing, and writing the whole document: two tabs could overwrite each other's products. |
| D-9 | **Publishing is one statement.** A `WITH` clause updates the draft to `published` only when its `revision` equals the one sent, deletes the business's products, and inserts the items that are not excluded, in order. The service checks the doubts on the draft it read at that revision, so what was checked is what is published. If no row is updated, the service answers `draft_changed`. | Giving the Lambda `BeginTransaction` and its siblings: it changes the IAM role and the "Least privilege" scenario for something one statement already does atomically. |
| D-10 | **Prices travel as text from the database.** The SQL casts `price::text`, and the repository turns it into a number for the JSON response. In the response, a price is a JSON number such as `8000` or `9.5`. | (a) `decimalReturnType` `DOUBLE_OR_LONG`: AWS warns about precision loss. (b) Integer cents: euros and pesos would need a scale per currency, and the SQL would be harder to read. |
| D-11 | **Routes and handlers.** `http/catalogHandlers.ts` maps service outcomes to responses, as `openingHoursHandlers.ts` does. The three admin routes reuse `logEditingRequest`, `requireAdminKey`, and `readJsonBody`, and `EditingOutcome` gains `published` and `conflict`. The public route has no log line except failures, like `GET /businesses`. `{position}` becomes the Express parameter `:position`. | A separate admin router: the order of middlewares would be repeated. |
| D-12 | **The command** is `node backend/scripts/import-catalog.ts <dev\|prod> <business-id> <file> [--apply]`. It reuses `readStackSettingsWithAwsCli`, `createDataApi`, and the confirmation prompt of `import-businesses.ts`. The business is named by its UUID, which differs between environments, and the command prints its name so the person can see it is the right one. | (a) The Google place id: `dev` seed rows have none. (b) A business name: names repeat. |
| D-13 | **No `dev` review before `prod` for catalogs.** The draft is reviewed in the environment where it is published, through the admin routes, so the review itself is the gate. `prod` still asks the person to type `prod`. | Comparing with the last `dev` file, as businesses do: business ids differ between environments, and the admin reviews the `prod` draft anyway. |

## Risks / Trade-offs

- **R-1** [The ported price rules drift from `catalog-lab`] → The tests carry the PRICE ids of `catalog-lab/SPEC.md`. A rule changed there is changed here in its own change, with the same case added to both.
- **R-2** [Regular expressions behave differently in JavaScript and Python, for example `\b` and accented letters] → Every case of `catalog-lab/tests/test_prices.py` becomes a test, and the port uses the `u` flag. The words that may stand next to an amount are ASCII.
- **R-3** [A 300-product file passes the request size the Data API accepts for one parameter] → Task 6.2 imports a file of 300 invented products into `dev`. If it fails, the command writes the items in parts within its transaction, with no change to the spec.
- **R-4** [Publishing gives new ids, so a link to a product would break] → Nothing links to a product yet, and keeping ids belongs to the change that adds drops (Owner decision D).
- **R-5** [Old drafts and discarded imports keep products of real menus in the database] → They are in the private database, like the business fields, never in the repository. Deleting old imports can be added later if needed.
- **R-6** [The catalog file has no exporter yet] → `catalog-lab` is outside this workflow (proposal, "Dependencies"). The command is tested with invented files and checked in `dev` with a file written by hand.
- **R-7** [The admin routes have no screen, so reviewing means typing requests] → It is enough to test the flow, and the playground can call the `dev` API. The screen is a separate change.

## Migration Plan

1. Merge with the migrations. `infra/deploy.sh dev` updates the stack with the four routes, then applies `006` to `008`. Nothing reads the new tables before that.
2. In `dev`: import one file, read the draft, save a product, and publish (task 6.2).
3. `prod` receives the same release when `finish-mvp-rollout` creates it, or with the next deploy.

**Rollback:** the previous backend version ignores the new tables, so deploying it again is enough. The tables stay, empty or with their imports. Dropping them would take a new migration, written only if the feature is abandoned.
