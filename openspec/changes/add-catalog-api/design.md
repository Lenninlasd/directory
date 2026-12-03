# Design: Add the catalog API

## Context

- **Motivation and owner decisions:** see proposal.md. The behavior is in the business-catalog spec and the two deltas. The tables and their rules are in `add-catalog-storage` (its design D-1 to D-10, and the infrastructure requirement "Catalog storage"):
  - `catalog_imports` records each import, with its status, revision, `content_sha256`, and `promoted_from`;
  - `catalog_import_items` is the staging table, with the review columns;
  - `products` is the live catalog.
- **What `catalog-lab` produces.** Each answer of the model is an `Extraction`: `is_menu`, `currency` (`COP`, `EUR`, or `null`), and `categories`, each with `name` and `products` (`name`, `variant`, `price_text`, `price`, `description`), in `catalog-lab/src/catalog_lab/schema.py`. The answers are saved in a run's `results.jsonl`. The "Catalog file" of the spec is the same extraction in camelCase, plus the model, the prompt version, and the menu's kind and SHA-256.
- **The price rules.** `catalog-lab/src/catalog_lab/prices.py` (76 lines) reads a price text in pesos or euros, and its tests are PRICE-1 to PRICE-11 of `catalog-lab/SPEC.md`. `score.py` turns the result into the warnings `unverified`, `mismatch`, `unlikely`, `no_source`, and `no_currency`, and finds `half_name` entries. "Reading a price text" and "Price doubts" in the spec copy those rules, without `no_currency`.
- **The backend today.**
  - `app.ts` mounts each editing route as: log line, admin key check, JSON body of at most 4 KB, handler (`http/editingRequest.ts`).
  - `db/dataApi.ts` sends only string parameters and reads records in the Data API's JSON format. `inTransaction` uses `BeginTransaction`, which only the developer's credentials may call. The Lambda role has `rds-data:ExecuteStatement` alone (`infra/template.yaml`).
  - `scripts/import-businesses.ts` is the model for both commands: arguments, dry run, `--apply`, the `prod` confirmation, and stack settings read with the AWS CLI through `migrate.ts`. It already reads two stacks in one run: the `dev` stack, to compare SHA-256 values before a `prod` import.
  - The HTTP API's CORS allows `GET`, `POST`, and `PUT` with the `authorization` and `content-type` headers.
- **Documentation checked on 2026-12-01:**
  - RDS Data API, "Limitations": a response is at most 1 MiB, and one row of a result at most 64 KB. With one row per product, no row comes near the row limit. `ExecuteStatement`: `sql` is at most 65,536 characters.
  - RDS Data API, `ResultSetOptions`: `decimalReturnType` defaults to `STRING`, so a `numeric(12,2)` value comes back as text with two decimals, such as `"2500.00"`.
  - PostgreSQL 17 manual, section 7.8.4: the data-modifying statements of one `WITH` run on the same snapshot, in an order that is not defined, and see each other's results only through `RETURNING`. Aurora PostgreSQL 17.11 is compatible with PostgreSQL 17.11.
- **Documentation checked on 2026-12-02, task 2.1** (PostgreSQL 17 manual):
  - Section 9.16, `jsonb_to_recordset ( jsonb ) → setof record` "expands the top-level JSON array of objects to a set of rows", whose structure the query defines with an `AS` clause. Keys are matched to column names, other keys are ignored, a missing key gives `NULL`, and "a JSON null value is converted to an SQL null in all cases". Any other value goes through the column type's input conversion, so a JSON number such as `9.5` becomes `numeric` `9.50`.
    - The manual does not say whether the rows keep the order of the array, nor whether keys are matched case-sensitively. So each product carries its `position` in the JSON, and the keys are written exactly as the column names, in lowercase.
  - `INSERT` (SQL Commands): the rows may come from "a query (`SELECT` statement)", and `RETURNING` returns values "based on each row actually inserted". Section 7.8.4: an `INSERT … RETURNING` may be a sub-statement of `WITH`, "`RETURNING` data is the only way to communicate changes between different `WITH` sub-statements", and a data-modifying sub-statement that nothing reads "will be executed nonetheless". This last point is why D-6 and D-7 make each part read the `RETURNING` of the import's update.

## Goals / Non-Goals

**Goals:**

- One file per menu goes from `catalog-lab` to a published catalog in `dev` with one command and a few admin requests, and then to `prod` with one more command.
- The money rules are code, tested with the same cases as `catalog-lab`, and a price that code cannot check is never published unseen.
- `prod` publishes exactly what was reviewed in `dev`, and anyone can check it by comparing two fingerprints.
- The Lambda keeps its IAM role and its 10-second limit.

**Non-Goals:**

- Sharing code with `catalog-lab`. It is Python, separate, and throwaway, so its rules are ported and the two may drift (risk R-1).
- Any change to `GET /businesses`, the frontend, or the tables of `add-catalog-storage`.

## Decisions

| # | Decision | Alternatives discarded and why |
|---|---|---|
| D-1 | **The draft is rows of `catalog_import_items`** (Owner decision B, revised). The import command runs two statements in one transaction, in this order. First, an `UPDATE` marks the business's open draft as `discarded`, if there is one. Then one `WITH` statement inserts the import record and, with the id its `RETURNING` gives, all products of the file with `INSERT … SELECT FROM jsonb_to_recordset(CAST(:items AS jsonb))`. The JSON travels only as the parameter, since `dataApi.ts` sends strings. | (a) One `INSERT` per product: up to 300 calls in one transaction, each a network round trip. (b) Discarding and inserting in one statement: its parts run in no defined order (PostgreSQL 17, section 7.8.4), so the new draft could be inserted while the old one is still open, and `catalog_imports_one_open_draft` would refuse it. |
| D-2 | **The price note is filled on import** with the price text of a product whose price is `null`, and the admin may correct it (Owner decision G). The database refuses a product with both (`add-catalog-storage`, D-5). | Showing the price text of every product: for a priced product it repeats the price, and it is the model's copy, not a checked value. |
| D-3 | **Doubts are computed when read, never stored.** The repository returns the stored rows, and the domain module computes the doubts of the whole list on every read of the draft and before publishing. | Storing doubts: `half_name` depends on the neighbors, so saving one product could leave a stale doubt on another. |
| D-4 | **Ported price rules in `backend/src/domain/catalogPrice.ts` and `catalogDoubts.ts`,** with no framework imports. Amounts are compared in cents (`Math.round(amount * 100)`), as `catalog-lab` rounds before comparing. The tests copy the PRICE cases of `catalog-lab/SPEC.md` and the doubt rules of `score.py`. | (a) Trusting the doubts in the file: the model's side would decide what is checked. (b) Calling Python from the command: a second runtime for one function. |
| D-5 | **Field rules in one module,** `catalogItem.ts`, used by the file check and by the product route, so the file and the admin follow the same limits. A text is trimmed, stored trimmed, and its length counted in Unicode characters (`[...text].length`), as `domain/description.ts` does. The longest product body stays under the 4 KB limit of `readJsonBody`: 120 + 120 + 120 + 120 + 500 characters, at most 4 bytes each, plus the keys. A text full of characters that JSON escapes, such as quotes or control characters, could pass 4 KB and get `invalid_item`. No menu text comes near that, so it is accepted. | (a) Separate rules per entry point: they would drift. (b) Storing texts as sent: `" Limonada"` and `"Limonada"` would look the same and give different fingerprints. |
| D-6 | **Saving a product is one statement on two tables.** Its `WITH` clause adds 1 to the import's `revision`, only while the import is an open draft, and returns the import's id. The update of the row of `catalog_import_items` at that position reads that `RETURNING`, so it changes nothing when the revision was not added. It keeps `price_text` and sets `edited`. The service checks from the cheapest, as `openingHoursService.ts` does: the body, then the business, the open draft, and the position. It reads the business, the draft's revision, and its length in one statement to tell `not_found` from `no_draft`. If the draft is published or replaced before the statement runs, the statement changes nothing and the service answers `no_draft`. Otherwise it reads the draft again to answer. | (a) Two statements: a failure between them would leave a saved product with an old revision, and the Lambda cannot open a transaction. (b) Two parts that do not read each other: the parts of one `WITH` run in no defined order (PostgreSQL 17, section 7.8.4), so a product of a draft published at the same moment could still change, and the record of what was reviewed would no longer match what was published. |
| D-7 | **Publishing is one statement.** A `WITH` clause updates the import to `published` with its `content_sha256`, only while it is an open draft and its `revision` equals the one sent, and returns the import's id and business. The deletion of the business's products and the insertion of the staging rows that are not excluded, keeping their positions, both read that `RETURNING`, so they change nothing when the revision did not match. The deletion does not see the inserted rows, since every part runs on the same snapshot. The service computes the doubts and the fingerprint from the rows it read at that revision, so what was checked and fingerprinted is what is published. It checks the sent revision against the one it read before it looks at the doubts, so a stale request gets `draft_changed`, never the doubts of a revision the admin did not review. If no row is updated, the service answers `draft_changed`. | (a) Giving the Lambda `BeginTransaction` and its siblings: it changes the IAM role for something one statement already does atomically. It is reconsidered when several operations must be applied together (`docs/ideas/prompt-first-store.md`, "The catalog path"). (b) Deleting and inserting without reading the update's `RETURNING`: they would run even when the revision did not match, and the public catalog would change while the response says `draft_changed`. |
| D-8 | **The content fingerprint** is computed by `backend/src/domain/catalogFingerprint.ts` from rows read from the database, never from a request body. It follows the canonical form of the spec: one list per product, with fields in a fixed order and the price as the database's text with two decimals, serialized with `JSON.stringify` and hashed with `node:crypto`. The spec's example is a test with its exact hash. Positions keep the gaps left by excluded products, the same in `dev` and `prod`. The public response has no positions, so a stored fingerprint is checked against the rows of `products`, never against the public response. | (a) A JSON object per product: the order of its keys depends on how it was built. (b) The price as a JavaScript number: `2500.00` would become `2500`, and the result would depend on how each language prints decimals. (c) Hashing ids: they differ between environments. |
| D-9 | **The promotion command** is `node backend/scripts/promote-catalog.ts <google-place-id> [--apply]` (Owner decision H). It reads the settings of both stacks with `readStackSettingsWithAwsCli`, and from `dev` the latest published import of the business and its products. In `prod`, after the person types `prod`, it runs one transaction. The transaction inserts a published import that copies the `dev` import's source kind, menu SHA-256, model, prompt version, currency, and `content_sha256`, with `promoted_from` set to its id. Then it deletes the business's products, inserts the `dev` products, reads them back, and recomputes the fingerprint. A mismatch rolls back. | (a) Importing and reviewing again in `prod`: the admin's corrections would be lost, and nothing would prove both are equal. (b) Comparing only the imported file's SHA-256, as businesses do: it misses the corrections made in review. (c) Copying database snapshots: it would carry `dev` test data and couple the environments. |
| D-10 | **The business is matched across environments by `google_place_id`,** which the business import gives every real business. `dev` seed rows have none, so they cannot be promoted, and they do not exist in `prod` anyway. | The business UUID: it differs between environments. |
| D-11 | **`import-catalog` works only on `dev`:** `node backend/scripts/import-catalog.ts dev <business-id> <file> [--apply]`. `prod` is refused with a message that points to `promote-catalog`. The `dev` argument stays explicit, so the command reads like `import-businesses`. It prints the business's name so the person can see it is the right one. | (a) Allowing `prod` imports: two ways into `prod`, one of them unreviewed in `dev`. (b) No environment argument: a reader could not tell which database a command writes to. |
| D-12 | **Prices travel as text from the database.** The SQL casts `price::text`, which the fingerprint uses as is, and the repository turns it into a number for the JSON response, such as `8000` or `9.5`. | `decimalReturnType` `DOUBLE_OR_LONG`: AWS warns about precision loss. |
| D-13 | **Routes and handlers.** `http/catalogHandlers.ts` maps service outcomes to responses, as `openingHoursHandlers.ts` does. The three admin routes reuse `logEditingRequest` and `requireAdminKey`, and the `PUT` and `POST` routes also reuse `readJsonBody`, since the `GET` has no body. `EditingOutcome` gains `read`, `published`, and `conflict`: when a handler sets no outcome, `outcomeFromStatus` logs a `200` as `invalid`. The public route has no log line except failures, like `GET /businesses`. The admin routes are deployed to `prod` too, where no draft exists, so they answer `no_draft`. | (a) A separate admin router: the order of middlewares would be repeated. (b) Leaving the admin routes out of `prod`: two templates, against "One template for both" of the infrastructure spec. |

## Risks / Trade-offs

- **R-1** [The ported price rules drift from `catalog-lab`] → The tests carry the PRICE ids of `catalog-lab/SPEC.md`. A rule changed there is changed here in its own change, with the same case added to both.
- **R-2** [Regular expressions behave differently in JavaScript and Python, for example `\b` and accented letters] → Every case of `catalog-lab/tests/test_prices.py` becomes a test, and the port uses the `u` flag. The words that may stand next to an amount are ASCII.
- **R-3** [A 300-product file passes the request size the Data API accepts for one parameter, or its draft, read whole, passes the 1 MiB a Data API response may hold] → Task 5.2 imports a file of 300 invented products into `dev`, with every text at its longest and with accented letters, then reads and publishes its draft. If the import fails, the command inserts the products in parts within its transaction. If the read fails, the repository reads the draft in parts by position. Neither changes the spec.
- **R-4** [A price misread from an image passes every rule, since the copied text is misread too] → Only the admin's review against the menu catches it. The draft keeps the price text next to the price for that reason, and a screen for it is a later change.
- **R-5** [Publishing gives new ids, so a link to a product would break] → Nothing links to a product yet, and keeping ids belongs to the change that adds drops (Owner decision D).
- **R-6** [A business published in `dev` and never promoted shows a different catalog in each environment] → The promotion dry run prints both fingerprints, so the difference is visible. Promoting is a step of the documented flow in `infra/README.md`.
- **R-7** [Promotion cannot be run for real until `prod` exists] → It is covered by tests with fake `dev` and `prod` databases. The first real run is a follow-up step, after `finish-mvp-rollout` creates `prod`.
- **R-8** [The catalog file has no exporter yet, and the admin routes have no screen] → The command is tested with invented files, and the flow is checked in `dev` with requests typed by hand (task 5.2). The playground can call the `dev` API.

## Migration Plan

1. `add-catalog-storage` is deployed and archived, so the tables exist in `dev`.
2. Merge. `infra/deploy.sh dev` updates the stack with the four routes. There is no migration.
3. In `dev`: import one file, read the draft, save a product, and publish (task 5.2).
4. Once `prod` exists: deploy it, and promote one catalog (Workflow follow-up in tasks.md).

**Rollback:** deploying the previous backend version removes the routes. The tables and their data stay, as `add-catalog-storage` left them.

## Check in dev (task 5.2)

**Invented file, 2026-12-03** (risk R-3). The file held 300 invented products in 10 categories, in `COP`. Every category name, name, variant, and price text had 120 characters, and every description 500, full of accented letters. One product was the exception, with no texts, so it had the doubt `half_name`. The file was 320,854 bytes. It was imported into the seed business `00000000-0000-4000-8000-000000000001`.

| Step | Result |
|---|---|
| Dry run | 300 products, 3 that block publishing (positions 7, 15, 30), nothing written |
| `--apply`, then `--apply` again | Both passed, in about 3 s each. The first draft became `discarded`, and one open draft with 300 products remained (D-1) |
| Read the draft | `200`, 356,303 bytes, `revision` 0, `canPublish` false. So R-3 did not happen: neither the import nor the read needed to be split |
| Save three products: a corrected price, a price note, an exclusion | Each `200`, the revision rose to 1, 2, and 3, and `canPublish` became true after the third |
| Publish with revision 2 | `409 draft_changed`, and `GET /businesses/{id}/catalog` was byte-identical before and after (D-7) |
| Publish with revision 3 | `200`, 299 products, the response equal to `GET /businesses/{id}/catalog`, without the excluded product, and the products with no price kept their notes |
| Fingerprint | The stored `content_sha256` equals the fingerprint recomputed from the business's 299 rows of `products`, read with the Data API (D-8) |
| Promotion dry run | Not run: `alameda-prod` does not exist yet (R-7), and seed businesses have no place id (D-10) |

**Real menu, 2026-12-03** (risk R-8). The file was written by hand, kept outside the repository, and held one real business's menu: 132 products, in `COP`, 44,768 bytes. It had no product with no price, so it was imported from a private copy where one product had its price removed and the price text `Precio del día`. Every other price text matched its price, so the dry run found no other doubt.

| Step | Result |
|---|---|
| Dry run | 132 products, 1 `missing_price`, nothing that blocks publishing |
| `--apply`, then `--apply` again | The first draft became `discarded`, and one open draft remained (D-1) |
| Read the draft | `200`, 44,718 bytes, `revision` 0, `canPublish` true |
| Save three products | A product saved with its own price, since no price needed correcting; the product with no price given the note `Según temporada`; one product excluded. Each `200`, and the revision rose to 3 |
| Publish with revision 2 | `409 draft_changed`, and the public catalog was byte-identical before and after (D-7) |
| Publish with revision 3 | `200`, 131 products in file order, the response equal to `GET /businesses/{id}/catalog`, without the excluded product. The product with no price was published with a `null` price and its note |
| Fingerprint | The stored `content_sha256` equals the fingerprint recomputed from the business's 131 rows of `products` (D-8) |
| Promotion dry run | Not run: `alameda-prod` does not exist yet (R-7) |

The largest import was the invented one, 320,854 bytes, and the largest response its draft, 356,303 bytes.
