# Proposal: Finish the MVP rollout

## Why

The directory runs in `dev`, but nobody can use it yet: `prod` has not been created and the database holds only sample rows. These are the last two open tasks of the archived spec 002, carried over by `adopt-openspec` so they are not buried in the archive.

## What Changes

- Create and deploy the `prod` environment from the existing template (milestone M5 of the archived tasks 001).
- Load the real businesses into `prod` with the import command of `import-businesses`, using the file the owner reviewed in `dev`. Nothing is committed.
- Create the two `prod` secret parameters of `edit-opening-hours-with-natural-language` before the first `prod` deploy, and check opening hours editing in `prod` (moved from that change's task 6.5 on 2026-11-14).
- Create the private bucket for the product photos of `prod` and connect it to its Pages project before the first `prod` deploy (follow-up of `add-product-photos`, added on 2026-12-18).
- Prepare the directory assistant in `prod`: its Voyage AI key before the first deploy, and the embeddings of the businesses after their import (follow-up of `add-directory-assistant`, added on 2026-12-18).

Out of scope: any change to the directory behavior, the API, or the template. Nothing from the "Deliberate exclusions" requirements is added.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None. The behavior is already described by `openspec/specs/infrastructure/spec.md` (Environments, Deployment process, Private database), `openspec/specs/directory/spec.md` (Business list API, Business order), `openspec/specs/business-editing/spec.md`, and, once `import-businesses` is archived, its `business-import` spec and the revised "Business data loading". The change sets `skip_specs: true`.

## Impact

- **Infrastructure:** a new `prod` stack, the `alameda-prod` Cloudflare Pages project, and the `alameda-prod-photos` R2 bucket. Costs start for `prod` (Aurora keeps a minimum capacity above zero). Three `prod` SSM parameters, created by hand, and Anthropic and Voyage AI API spending for `prod` edits and for the assistant.
- **Data:** none committed. The file is imported from outside the repository.
- **Code:** none, apart from the `prod` URL in `infra/samconfig.toml`.
