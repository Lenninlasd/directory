# Approved Dependencies

The one register of the packages, tools, and services this project may use, in addition to the fixed stack of `docs/constitution.md` principle 1. AGENTS.md hard boundary 5 sets the rule: a new entry needs the owner's approval first, and is added here in the same change, with the date.

Version ranges live in each `package.json` and exact versions in `pnpm-lock.yaml`. This file records what is approved and why.

## npm packages

| Package | Where | Why | Approved |
|---|---|---|---|
| `express`, `serverless-http` | backend | Express on Lambda; `serverless-http` converts API Gateway events | 2026-10-23 to 2026-10-24, spec 001 section 8a |
| `@aws-sdk/client-rds-data` | backend | Queries Aurora through the RDS Data API (archived spec 002, I-4) | 2026-10-23 to 2026-10-24, spec 001 section 8a |
| `typescript`, `eslint`, `typescript-eslint`, `vitest` | root, backend, frontend (dev) | Strict typing, the `lint` script, and one shared test runner | 2026-10-23 to 2026-10-24, spec 001 section 8a |
| `vite`, `@vitejs/plugin-react` | frontend (dev) | Build and dev server | 2026-10-23 to 2026-10-24, spec 001 section 8a |
| `tailwindcss`, `@tailwindcss/vite` | frontend (dev) | Styling | 2026-10-23 to 2026-10-24, spec 001 section 8a |
| `@tanstack/react-query` | frontend | Server state | 2026-10-23 to 2026-10-24, spec 001 section 8a |
| `@tanstack/react-router` | frontend | Routes the directory (`/`) and the store page (`/store/{id}`), with typed parameters and links that open in a new tab. Routes are defined in code, so no router plugin or CLI is installed (add-store-page, design D-2 and D-3). | 2026-12-04, owner in chat |
| `react`, `react-dom` | frontend | The UI library of the fixed stack | 2026-10-23 to 2026-10-24, spec 001 section 8a |
| `jsdom`, `@testing-library/react`, `@testing-library/jest-dom` | frontend (dev) | Component and hook tests and readable DOM assertions | 2026-10-23 to 2026-10-24, spec 001 section 8a |
| `@testing-library/user-event` | frontend (dev) | Realistic user interaction in tests. Approved but **not installed**: tests use `fireEvent` instead (archived plan 003, D-11). | 2026-10-23 to 2026-10-24, spec 001 section 8a |
| `@testing-library/dom` | frontend (dev) | Required peer dependency of `@testing-library/react` | 2026-10-29, spec 001 section 8a (001-T9) |
| `@types/node`, `@types/express`, `@types/react`, `@types/react-dom` | backend, frontend (dev) | Type definitions for strict TypeScript | 2026-10-23 to 2026-10-24, spec 001 section 8a |
| `eslint-plugin-react-hooks` | root (dev) | Lint rules for correct hook usage, applied to `frontend/` only. At the root next to `eslint`, because the shared `eslint.config.mjs` imports it. | 2026-10-29, spec 001 section 8a (001-T9) |
| `esbuild` | backend (dev) | Bundles the Lambda, run through `pnpm exec` by the SAM makefile builder | 2026-10-24, spec 002 section 9 |
| `@fission-ai/openspec` | root (dev), exact version `1.16.1` | The OpenSpec CLI: validates specs and changes, and merges a finished change into the current specs (adopt-openspec, design D-1). Sends anonymous usage statistics unless turned off; see AGENTS.md. | 2026-11-10, owner in chat |
| `@anthropic-ai/sdk` | backend | The official SDK for the Claude API, which interprets opening hours requests (edit-opening-hours-with-natural-language, design D-17) | 2026-11-11, owner in chat |
| `@aws-sdk/client-ssm` | backend | Reads the admin key and the Anthropic API key from SSM Parameter Store. Kept on the same version as `@aws-sdk/client-rds-data`, so both share their internal packages (edit-opening-hours-with-natural-language, design D-17) | 2026-11-11, owner in chat |
| `zod` | backend | Defines each tool of the directory assistant once: the JSON Schema sent to Claude, the validation of its input, and its TypeScript type (add-directory-assistant, design D-12). Version 4.6.7 was already in the lockfile through development tools | 2026-12-06, owner in chat |
| `pg` | backend | The PostgreSQL driver: one connection over TLS for each statement or transaction, for the Lambdas and the scripts. Replaces `@aws-sdk/client-rds-data` (move-database-to-neon, design D-1) | 2026-12-19, owner in chat |
| `@types/pg` | backend (dev) | Type definitions of `pg`, which strict TypeScript requires to import it (move-database-to-neon, design D-1) | 2026-12-19, owner in chat |

## Tools and services outside the lockfile

| Tool or service | Where | Why | Approved |
|---|---|---|---|
| AWS SAM CLI | developer machine | Builds and deploys the template | 2026-10-24, spec 002 section 9 |
| AWS CLI | developer machine | Authentication, stack outputs, Data API checks | 2026-10-24, spec 002 section 9 |
| GitHub Actions | `.github/workflows/` | CI for pull requests | 2026-10-24, spec 002 section 9 |
| Cloudflare account (free plan) | external service | Hosts the frontend | 2026-11-02, spec 002 section 9 |
| Cloudflare R2 (free tier) | external service, one private bucket per environment (`alameda-dev-photos`, `alameda-prod-photos`) | Stores the product photos, named by the SHA-256 of their content (add-product-photos, design D-1, D-2) | 2026-12-16, owner in chat (add-product-photos, Owner decision A) |
| Cloudflare Pages Functions | `frontend/functions/`, deployed with the site by `infra/deploy.sh` | `GET /photos/{name}` serves a photo from R2 through Cloudflare's cache, and `POST /photos` stores a photo sent in admin mode in `dev` (add-product-photos, design D-4, D-21) | 2026-12-16, owner in chat (add-product-photos) |
| Wrangler CLI `4.151.1` | developer machine, run as `pnpm dlx wrangler@4.151.1`, not in `package.json` | Creates the Pages project and deploys the built frontend. Creates the photo buckets, and `promote-catalog` runs it to copy photos to `prod` (add-product-photos, design D-8) | 2026-11-02, spec 002 section 9. Photos: 2026-12-16, owner in chat |
| Anthropic API (Claude Haiku 5.5, Claude Sonnet 5.5) | external paid service, called by the backend | Haiku interprets opening hours requests written in Spanish (edit-opening-hours-with-natural-language). Sonnet writes the answers of the directory assistant (add-directory-assistant, design D-12). | Haiku: 2026-11-11, owner in chat. Sonnet: 2026-12-08, owner in chat |
| pgvector `0.8.2` (PostgreSQL extension `vector`) | Aurora PostgreSQL 17.11, created by migration `011` | Stores the embeddings of businesses and products in their own rows and computes the cosine distance of the hybrid search (add-directory-assistant, design D-1) | 2026-12-08, owner in chat |
| `unaccent` `1.1` (PostgreSQL extension) | Aurora PostgreSQL 17.11, created by migration `012` | Makes the word search and the category filter ignore accents (add-directory-assistant, design D-4) | 2026-12-08, owner in chat |
| Voyage AI (`voyage-4`, 1024 dimensions) | external service with free tokens, called by the backend with Node's `fetch`, no SDK package | Embeds the text of businesses and published products, and what the visitor types (add-directory-assistant, design D-6). The account does not opt out of training, so Voyage AI may use the text it receives to train its models (proposal, owner decision) | 2026-12-08, owner in chat |
| Neon (PostgreSQL 18) | external service, one project per environment (`alameda-dev`, `alameda-prod`). Free plan, and Launch (paid by use) before the first `prod` deploy | The database of the directory. It stores all the business data, private fields included (move-database-to-neon, design D-8) | 2026-12-19, owner in chat |

Tools outside the lockfile are documented with their required version in `infra/README.md`.

## Fonts

Font files kept in the repository and served by the site itself, never loaded from a font service. Each folder keeps the license file of each font.

| Font | License | Folder | Why | Approved |
|---|---|---|---|---|
| Fraunces (variable, axes `opsz` and `wght`, roman, latin subset, WOFF2) | SIL Open Font License 1.1 | `frontend/src/assets/fonts/` (`Fraunces-OFL.txt`) | The serif of the store page: business name, section headings, and product names (add-store-page, Owner decision E, design D-11) | 2026-12-04, owner in chat |
| Instrument Sans (variable, axis `wght`, latin subset, WOFF2) | SIL Open Font License 1.1 | `frontend/src/assets/fonts/` (`InstrumentSans-OFL.txt`) | The sans serif of the rest of the store page text (add-store-page, Owner decision E, design D-11) | 2026-12-04, owner in chat |

## Sources

The entries up to 2026-11-02 come from section 8a of the archived spec 001 and section 9 of the archived spec 002, in `openspec/changes/archive/`.
