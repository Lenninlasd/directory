# Proposal: Finish the MVP rollout

## Why

The directory runs in `dev`, but nobody can use it yet, because `prod` has not been created. These are the last two open tasks of the archived spec 002, carried over by `adopt-openspec` so they are not buried in the archive.

## What Changes

- Create and deploy the `prod` environment from the existing template (milestone M5 of the archived tasks 001).
- Publish the `prod` site at `https://alamedapp.pages.dev`, a name for visitors, instead of `alameda-prod.pages.dev` (added on 2026-12-19). Every other `prod` resource keeps `prod` in its name.
- Store the connection string of the Neon database of `prod` in SSM before the first `prod` deploy (follow-up of `move-database-to-neon`, added on 2026-12-19). `prod` opens on the Free plan of Neon, not on Launch as that change planned (owner's choice, 2026-12-19).
- Load the real businesses into `prod` with the import command of `import-businesses`, using the file the owner reviewed in `dev`. Nothing is committed.
- Create the two `prod` secret parameters of `edit-opening-hours-with-natural-language` before the first `prod` deploy, and check opening hours editing in `prod` (moved from that change's task 6.5 on 2026-11-14).
- Create the private bucket for the product photos of `prod` and connect it to its Pages project before the first `prod` deploy (follow-up of `add-product-photos`, added on 2026-12-18).
- Prepare the directory assistant in `prod`: its Voyage AI key before the first deploy, and the embeddings of the businesses after their import (follow-up of `add-directory-assistant`, added on 2026-12-18).

**Out of scope:**

- Promoting any catalog to `prod`. The catalogs of `dev` are the owner's tests (owner's choice, 2026-12-19). So `prod` opens with no store page, and its assistant answers about businesses, not about products or prices.
- Any change to the directory behavior, the API, or the template.
- The name shown on the page, which stays "Directorio de Alameda del Río".
- A custom domain. It stays in "Deliberate exclusions", since `alamedapp.pages.dev` is a default address of Cloudflare Pages. Nothing from that table is added.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `infrastructure`:
  - "Environments": the Pages project of `prod` is the one resource whose name does not say its environment.
  - "Database capacity and cost": `prod` may run on a plan with a monthly allowance of compute, and stop if it runs out.
  - "Managed database": the data of `prod` can be restored to the last 6 hours instead of the last 7 days.

Everything else is already described by `openspec/specs/infrastructure/spec.md` ("Retired Aurora cluster", "Deployment process", "Business data loading", "Photo storage"), `openspec/specs/directory/spec.md` ("Business list API", "Business order"), `openspec/specs/business-editing/spec.md`, and `openspec/specs/business-import/spec.md`.

## Impact

- **Infrastructure:** a new `prod` stack, with no Aurora cluster, the `alamedapp` Cloudflare Pages project, and the `alameda-prod-photos` R2 bucket. Four `prod` SSM parameters, created by hand.
- **Costs:** none from Neon while both projects stay on Free. Anthropic and Voyage AI API spending for `prod` edits and for the assistant.
- **Data:** none committed. The file is imported from outside the repository.
- **Code:** the name of the Pages project in `infra/deploy.sh`, and the `prod` URL in `infra/samconfig.toml`.
- **Documentation:** `infra/README.md` and `docs/dependencies.md`.
