# Design: Add the catalog API

## Context

- **Motivation and owner decisions:** see proposal.md. The behavior is in the business-catalog spec and the two deltas. The tables and their rules are in `add-catalog-storage` (design D-1 to D-8 there, infrastructure spec "Catalog storage").
- **What `catalog-lab` produces.** Each answer of the model is an `Extraction`: `is_menu`, `currency` (`COP`, `EUR`, or `null`), and `categories`, each with `name` and `products` (`name`, `variant`, `price_text`, `price`, `description`), in `catalog-lab/src/catalog_lab/schema.py`. The answers are saved in a run's `results.jsonl`. The "Catalog file" of the spec is the same extraction in camelCase, plus the model, the prompt version, and the menu's kind and SHA-256.
- **The price rules.** `catalog-lab/src/catalog_lab/prices.py` (76 lines) reads a price text in pesos or euros, and its tests are PRICE-1 to PRICE-11 of `catalog-lab/SPEC.md`. `score.py` turns the result into the warnings `unverified`, `mismatch`, `unlikely`, `no_source`, and `no_currency`, and finds `half_name` entries. "Reading a price text" and "Price doubts" in the spec copy those rules, without `no_currency`.
- **The backend today.**
  - `app.ts` mounts each editing route as: log line, admin key check, JSON body of at most 4 KB, handler (`http/editingRequest.ts`).
  - `db/dataApi.ts` sends only string parameters and reads records in the Data API's JSON format. `inTransaction` uses `BeginTransaction`, which only the developer's credentials may call. The Lambda role has `rds-data:ExecuteStatement` alone (`infra/template.yaml`).
  - `scripts/import-businesses.ts` is the model for the new command: arguments, dry run, `--apply`, the `prod` confirmation, and stack settings read with the AWS CLI through `migrate.ts`.
  - The HTTP API's CORS allows `GET`, `POST`, and `PUT` with the `authorization` and `content-type` headers.
- **Documentation checked on 2026-12-01:**
  - RDS Data API, "Limitations": a response is at most 1 MiB, **one row of a result is at most 64 KB**, and a JSON-formatted result at most 10 MB. `ExecuteStatement`: `sql` is at most 65,536 characters.
  - RDS Data API, `ResultSetOptions`: `decimalReturnType` defaults to `STRING`, so a `numeric` value comes back as text.
  - PostgreSQL 17 manual, section 7.8.4: the data-modifying statements of one `WITH` run on the same snapshot and see each other's results only through `RETURNING`. Updating the same row twice in one statement is not supported. Aurora PostgreSQL 17.11 is compatible with PostgreSQL 17.11.
  - Still to check (task 2.1): `jsonb_array_elements … WITH ORDINALITY` and `jsonb_set` in the PostgreSQL 17 manual.

## Goals / Non-Goals

**Goals:**

- One file per menu goes from `catalog-lab` to a published catalog with two kinds of action: one command, then a few admin requests.
- The money rules are code, tested with the same cases as `catalog-lab`, and a price that code cannot check is never published unseen.
- The Lambda keeps its IAM role and its 10-second limit.

**Non-Goals:**

- Sharing code with `catalog-lab`. It is Python, separate, and throwaway, so its rules are ported and the two may drift (risk R-1).
- Any change to `GET /businesses`, the frontend, or the tables of `add-catalog-storage`.

## Decisions

| # | Decision | Alternatives discarded and why |
|---|---|---|
| D-1 | **The shape of a draft product** in `catalog_imports.items`: `{ category, name, variant, priceText, price, priceNote, description, excluded, edited }`. Its position is its index in the list, which never changes, since products are never added or removed from a draft. Only `backend/src/domain/catalogItem.ts` builds it. | (a) An id per product: the index is already stable. (b) Storing doubts in it: see D-3. |
| D-2 | **The price note is filled on import** with the price text of a product whose price is `null`, and the admin may correct it (Owner decision G). The database refuses a product with both (`add-catalog-storage`, D-5). | Showing the price text of every product: for a priced product it repeats the price, and it is the model's copy, not a checked value. |
| D-3 | **Doubts are computed when read, never stored.** The repository returns the stored items, and the domain module computes the doubts of the whole list on every read of the draft and before publishing. | Storing doubts with each product: `half_name` depends on the neighbors, so saving one product could leave a stale doubt on another. |
| D-4 | **Ported price rules in `backend/src/domain/catalogPrice.ts` and `catalogDoubts.ts`,** with no framework imports. Amounts are compared in cents (`Math.round(amount * 100)`), as `catalog-lab` rounds before comparing. The tests copy the PRICE cases of `catalog-lab/SPEC.md` and the doubt rules of `score.py`. | (a) Trusting the doubts in the file: the model's side would decide what is checked. (b) Calling Python from the command: a second runtime for one function. |
| D-5 | **Field rules in one module,** `catalogItem.ts`, used by the file check and by the product route, so the file and the admin follow the same limits. The longest product body stays under the 4 KB limit of `readJsonBody`: 120 + 120 + 120 + 120 + 500 characters, at most 4 bytes each, plus the keys. | Separate rules per entry point: they would drift. |
| D-6 | **The draft is read as one row per product:** `jsonb_array_elements(items) WITH ORDINALITY`. A 300-product draft then never has a 64 KB row, and the response stays far below 1 MiB. The command writes the whole list as one JSON string parameter, cast to `jsonb`. | Reading `items::text` as one value: a long menu with descriptions could pass the 64 KB row limit and fail only in `dev`. |
| D-7 | **Saving a product is one `UPDATE`:** `jsonb_set` on its position, keeping the stored `priceText`, setting `edited`, and adding 1 to `revision`, only while the draft is open and the position exists. The service first reads the business, the draft's revision, and its length to tell `not_found` from `no_draft`, then reads the draft again to answer. | Reading, changing, and writing the whole document: two tabs could overwrite each other's products. |
| D-8 | **Publishing is one statement.** A `WITH` clause updates the draft to `published` only when its `revision` equals the one sent, deletes the business's products, and inserts the items that are not excluded, in order. The service checks the doubts on the draft it read at that revision, so what was checked is what is published. If no row is updated, the service answers `draft_changed`. | Giving the Lambda `BeginTransaction` and its siblings: it changes the IAM role for something one statement already does atomically. |
| D-9 | **Prices travel as text from the database.** The SQL casts `price::text`, and the repository turns it into a number for the JSON response, such as `8000` or `9.5`. | `decimalReturnType` `DOUBLE_OR_LONG`: AWS warns about precision loss. |
| D-10 | **Routes and handlers.** `http/catalogHandlers.ts` maps service outcomes to responses, as `openingHoursHandlers.ts` does. The three admin routes reuse `logEditingRequest`, `requireAdminKey`, and `readJsonBody`, and `EditingOutcome` gains `published` and `conflict`. The public route has no log line except failures, like `GET /businesses`. | A separate admin router: the order of middlewares would be repeated. |
| D-11 | **The command** is `node backend/scripts/import-catalog.ts <dev\|prod> <business-id> <file> [--apply]`. It reuses `readStackSettingsWithAwsCli`, `createDataApi`, and the confirmation prompt of `import-businesses.ts`. It names the business by its UUID, which differs between environments, and prints the business's name so the person can see it is the right one. | (a) The Google place id: `dev` seed rows have none. (b) A business name: names repeat. |
| D-12 | **No `dev` review before `prod` for catalogs.** The draft is reviewed in the environment where it is published, through the admin routes, so the review itself is the gate. `prod` still asks the person to type `prod`. | Comparing with the last `dev` file, as businesses do: business ids differ between environments, and the admin reviews the `prod` draft anyway. |

## Risks / Trade-offs

- **R-1** [The ported price rules drift from `catalog-lab`] → The tests carry the PRICE ids of `catalog-lab/SPEC.md`. A rule changed there is changed here in its own change, with the same case added to both.
- **R-2** [Regular expressions behave differently in JavaScript and Python, for example `\b` and accented letters] → Every case of `catalog-lab/tests/test_prices.py` becomes a test, and the port uses the `u` flag. The words that may stand next to an amount are ASCII.
- **R-3** [A 300-product file passes the request size the Data API accepts for one parameter] → Task 5.2 imports a file of 300 invented products into `dev`. If it fails, the command writes the items in parts within its transaction, with no change to the spec.
- **R-4** [A price misread from an image passes every rule, since the copied text is misread too] → Only the admin's review against the menu catches it. The draft keeps the price text next to the price for that reason, and a screen for it is a later change.
- **R-5** [Publishing gives new ids, so a link to a product would break] → Nothing links to a product yet, and keeping ids belongs to the change that adds drops (Owner decision D).
- **R-6** [Old drafts and discarded imports keep products of real menus in the database] → They are in the private database, never in the repository. Deleting old imports can be added later if needed.
- **R-7** [The catalog file has no exporter yet, and the admin routes have no screen] → The command is tested with invented files, and the flow is checked in `dev` with requests typed by hand (task 5.2). The playground can call the `dev` API.

## Migration Plan

1. `add-catalog-storage` is deployed and archived, so the tables exist in `dev`.
2. Merge. `infra/deploy.sh dev` updates the stack with the four routes. There is no migration.
3. In `dev`: import one file, read the draft, save a product, and publish (task 5.2).
4. `prod` receives the release with its next deploy.

**Rollback:** deploying the previous backend version removes the routes. The tables and their data stay, as `add-catalog-storage` left them.
