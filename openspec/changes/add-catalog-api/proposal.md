# Proposal: Add the catalog API

## Why

`add-catalog-storage` creates the tables for business catalogs, but nothing fills or reads them. This change brings a menu from `catalog-lab` into those tables with the review the store idea requires ("the AI proposes, code validates, the owner confirms"), and serves the published catalog through the API. It is backend only, and it depends on `add-catalog-storage` (Owner decision F).

## What Changes

- **A catalog file and an import command.** `catalog-lab` exports one menu's extraction as a JSON file kept outside the repository. A local command, run like `import-businesses`, checks the file and stores it as the **draft** of one business, through the RDS Data API with the developer's credentials. Without `--apply` it is a dry run. Importing again replaces an open draft.
- **Code validates every price.** The backend reads each price's source text again with the price rules of `catalog-lab` (`prices.py`), ported to TypeScript. From that it computes each product's **doubts**: a missing price, a number that does not match its text, a price that looks unlikely, and others. The doubts in the file are never used.
- **A price note** (Owner decision G). A product with no price keeps the menu's own words about its price, such as "Precio del día" or "Según temporada". It is shown in the draft and in the public catalog, and the admin can correct it.
- **Three admin routes**, behind the existing admin key:
  - read the draft with its doubts;
  - replace one product of the draft, or exclude it from publishing;
  - publish the draft.
- **Publishing** is refused while a price cannot be checked (`mismatch`, `unverified`, `no_source`; Owner decision E). Saving a product as admin clears those doubts, because a person then typed its price. A product with no price is published without one, with its price note. Publishing replaces the whole published catalog of the business.
- **One public route**, `GET /businesses/{id}/catalog`, which returns the published products of an active business in menu order, with the currency.
- **Deliberate exclusions (directory spec):** products and prices leave "Extended business attributes", since the API now serves them, but the directory screens still do not show them. Catalog drafts join the exception in "Managing businesses".
- **No change to** `GET /businesses`, the frontend, the Lambda's IAM role, or the AWS resources other than four routes.

Out of scope, each for its own change:

- Any screen: the directory does not show catalogs, and admin mode has no catalog editor. The playground mock-up may call the `dev` API, outside the SDD workflow.
- Reading files in AWS: uploads, S3, queues, and calling the model from the Lambda (step 7 of the idea).
- Drops, reservations, "Agotado", and changes by prompt (steps 3 to 5).
- Keeping product ids across publishes (Owner decision D).
- Adding a product through the API. A product the extraction missed is added to the file, which is imported again.
- Owner accounts. The admin key stays the only way to edit.

## Owner decisions

Settled in chat on 2026-12-01. Decisions A, B, D, F, and G are also recorded in `add-catalog-storage`.

| # | Question | Decision |
|---|---|---|
| A | Include euros? | Yes, `COP` and `EUR`. |
| B | How is the catalog stored? | The draft as a JSONB document, the published catalog as rows. |
| C | How does the admin review and publish, with no screen yet? | Admin HTTP routes. Discarded: only terminal commands. |
| D | What happens to published products when a new menu is published? | They are all replaced, with new ids. Discarded: matching by name to keep ids, which belongs to the change that adds drops. |
| E | What blocks publishing? | Prices that code cannot check: `mismatch`, `unverified`, and `no_source`. `no_source` replaced `no_currency`, which cannot happen because a file with no currency is refused. Discarded: every doubt, including a missing price, and nothing at all. |
| F | One change or two? | Two: `add-catalog-storage` with the tables, then this one. |
| G | What does a product with no price show? | Its price note, the menu's words, such as "Precio del día". Discarded: only `null`, which leaves the customer with no reason. |

## Capabilities

### New Capabilities

- `business-catalog`: the catalog file and its import command, the price rules, the doubts, the price note, the draft and its admin routes, publishing, the public catalog route, and its exclusions.

### Modified Capabilities

- `directory`: "Deliberate exclusions". Products and prices are served by the catalog API but not shown on the screen, and catalog drafts are managed through admin routes.
- `infrastructure`: "Backend deployment" lists the four new routes. A new requirement, "Catalog data loading", says how catalogs reach the tables of "Catalog storage" and that no catalog value is committed.

## Dependencies

- **`add-catalog-storage` is merged and archived first.** Its tables and its "Catalog storage" requirement are what this change writes to and refers to.
- **`catalog-lab` exports the catalog file.** It is a separate project outside the SDD workflow, and it needs a small export script that writes the format of "Catalog file" from a run's `results.jsonl`, like its `scripts/export_front.py`. Until that script exists, the command is tested with invented files and checked in `dev` with a file written by hand (task 5.2).

## Impact

- **API:** four new routes in `infra/template.yaml` and `backend/src/app.ts`. `GET /businesses` does not change.
- **Code:** new modules in `backend/src/` for the catalog domain, service, repository, and handlers, and `backend/scripts/import-catalog.ts`. They reuse the admin key, the editing log line, and the Data API module.
- **Database:** no migration. It uses the tables of `add-catalog-storage`.
- **Data:** no catalog value is committed. Tests use invented menus.
- **Dependencies:** none new.
- **Cost:** none new. The model runs in `catalog-lab`, paid as today.
- **Branch:** `add-catalog-api`, started from `add-catalog-storage`.
