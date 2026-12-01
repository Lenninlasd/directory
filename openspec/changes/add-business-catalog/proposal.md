# Proposal: Store business catalogs

## Why

The store of `docs/ideas/prompt-first-store.md` needs products and prices in the database before anything else: drops, reservations, and changes by prompt all act on a product. Today `catalog-lab` turns real menus into products, but its answers only reach the playground mock-up, which keeps them in the browser. This change gives them a home in Aurora, with the review the idea requires ("the AI proposes, code validates, the owner confirms"), and serves the published catalog through the API. It is backend only.

## What Changes

- **A catalog file and an import command.** `catalog-lab` exports one menu's extraction as a JSON file kept outside the repository. A local command, run like `import-businesses`, checks it and stores it as the **draft** catalog of one business, through the RDS Data API with the developer's credentials. Without `--apply` it is a dry run. Importing again replaces an open draft.
- **Code validates every price.** The backend reads each price's source text again with the price rules of `catalog-lab` (`prices.py`), ported to TypeScript. From that it computes the **doubts** of each product, such as a missing price, a number that does not match its text, or a price that looks unlikely. The doubts in the file are never trusted.
- **Three admin routes**, behind the existing admin key:
  - read the draft with its doubts;
  - replace one product of the draft, or exclude it from publishing;
  - publish the draft.
- **Publishing** is refused while a price is doubtful (`mismatch`, `unverified`, `no_source`). A product with no price is published without one: unknown stays empty, never invented. Publishing replaces the whole published catalog of the business.
- **One public route**, `GET /businesses/{id}/catalog`, which returns the published products of an active business, in menu order, with the catalog's currency.
- **Two currencies**, `COP` and `EUR` (Owner decision A). The test menus of `catalog-lab` are from Spain, and the directory in `prod` uses pesos.
- **A migration** with two tables:
  - `catalog_imports` keeps each imported menu, with its products as one JSONB document while it is a draft.
  - `products` holds the published catalog as one row per product.
- **Deliberate exclusions (directory spec):** products and prices leave "Extended business attributes" for the API only. The directory screens still do not show them. Catalog drafts join the exception in "Managing businesses".
- **Nothing changes for `GET /businesses`**, the frontend, the Lambda's IAM role, or the AWS resources other than four routes.

Out of scope, each for its own change:

- Any screen: the directory does not show catalogs, and admin mode has no catalog editor. The playground mock-up may call the `dev` API, outside the SDD workflow.
- Reading files in AWS: uploads, S3, queues, and calling the model from the Lambda (step 7 of the idea).
- Drops, reservations, "Agotado", and changes by prompt (steps 3 to 5).
- Keeping product ids across publishes (Owner decision D).
- Adding a product through the API. A product that the extraction missed is added to the file, which is imported again.
- Owner accounts. The admin key stays the only way to edit.

## Owner decisions

Settled in chat on 2026-12-01.

| # | Question | Decision |
|---|---|---|
| A | Include euros? | Yes, `COP` and `EUR`. |
| B | How is the catalog stored? | The draft as a JSONB document, the published catalog as rows. Discarded: three tables with a row per draft product, and one JSONB document for everything. |
| C | How does the admin review and publish, with no screen yet? | Admin HTTP routes. Discarded: only terminal commands. |
| D | What happens to published products when a new menu is imported? | Publishing replaces them all, with new ids. Nothing points to a product yet. Discarded: matching by name to keep ids, which belongs to the change that adds drops. |
| E | What blocks publishing? | Only doubtful prices. Discarded: every doubt, including a missing price, and nothing at all. |

Decision E listed `no_currency` among the doubtful prices. A catalog file with no currency is refused, so that doubt cannot happen here. `no_source`, a price with no text to check it against, takes its place, because code cannot check that price either. To be confirmed by the owner.

## Capabilities

### New Capabilities

- `business-catalog`: the catalog file and its import command, the price rules and doubts, the draft and its admin routes, publishing, the public catalog route, and its exclusions.

### Modified Capabilities

- `directory`: "Deliberate exclusions". Products and prices are served by the catalog API but not shown on the screen, and catalog drafts are managed through admin routes.
- `infrastructure`: "Backend deployment" lists the four new routes. "Business data loading" says how catalog data is loaded and that no catalog value is committed.

## Dependencies

- **`catalog-lab` exports the catalog file.** It is a separate project outside the SDD workflow. It needs a small export script that writes the format of "Catalog file" (business-catalog spec) from a run's `results.jsonl`, like its `scripts/export_front.py`. Until it exists, the command is tested with invented files and checked in `dev` with a file written by hand (task 6.2).
- **The branch starts from `archive-import-businesses`.** The deltas are written against the specs archived there. If that branch is merged first, this one is rebased on `main` with no change to the deltas.

## Impact

- **Database:** migration `006` creates `catalog_imports` and `products`. Both are new, so the deployed backend is not affected (infrastructure spec, "Database migrations").
- **API:** four new routes in `infra/template.yaml` and `backend/src/app.ts`. `GET /businesses` does not change.
- **Code:** new modules in `backend/src/` for the catalog domain, service, repository, and handlers, and `backend/scripts/import-catalog.ts`. They reuse the admin key, the editing log line, and the Data API module.
- **Data:** no catalog value is committed. Tests use invented menus.
- **Dependencies:** none new.
- **Cost:** none new. The model runs in `catalog-lab`, paid as today.
