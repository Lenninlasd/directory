# Tasks: Finish the MVP rollout

Tasks 1.1 and 2.1 were carried over from the archived [tasks 002](../archive/2026-10-23-002-infrastructure/tasks.md) with their original ids, and keep their numbers because archived changes cite them. So the task added before them on 2026-12-19 is 0.1. Task 1.1 gained the steps of design D-3 and D-5 to D-7, and task 2.1 was rewritten on 2026-11-22 (design D-4) and gained the embeddings on 2026-12-18 (design D-6). Ids such as AC-1.2 and NFR-4 refer to the archived spec 002; the same ids appear in scenario names of `openspec/specs/infrastructure/spec.md`. How to work an infrastructure task is described at the top of the archived task list.

## 0. Address of the `prod` site

- [x] 0.1 Publish `prod` at `https://alamedapp.pages.dev` (design D-8, infrastructure spec, "Address of the `prod` site"). It is its own commit, because `infra/deploy.sh` refuses uncommitted changes.
  - First create the project, which reserves the name: `pnpm dlx wrangler@4.151.1 pages project create alamedapp --production-branch main`. If the address it prints has a suffix, the name was taken: stop and ask the owner.
  - Checks first: run `infra/deploy.sh` with stand-ins for `git`, `aws`, `sam`, `node`, and `pnpm` that only print their arguments, so nothing is deployed. Before the change, `prod` uploads to `alameda-prod`. After it, `prod` uploads to `alamedapp`, and `dev` still uploads to `alameda-dev`.
  - Change the project name in `infra/deploy.sh`, and `FrontendOrigin` in the `prod` section of `infra/samconfig.toml`.
  - In `infra/README.md`, change the name wherever it describes the Pages project of `prod`, and add the spending notice and the protected branch of design D-7 to "Neon project per environment".
  - Verify: the checks above, `sam validate --lint`, lint, type check, the full test suite, and `pnpm spec:validate` pass. A search for `alameda-prod` finds only the stack, the Neon project, and the photo bucket.
  - Result (2026-12-19): the owner created the project, and Cloudflare gave it `https://alamedapp.pages.dev`, with no suffix. With the stand-ins, `prod` went to `alameda-prod` before the change and goes to `alamedapp` after it, and `dev` goes to `alameda-dev` in both. When an AI agent runs `pages project create` for a new project, Wrangler 4.151.1 tries to create a Worker instead, and here it failed without creating anything. So a person runs it. Deploys to a project that exists are not affected. Later that day the owner chose to open on Free (design D-7), so the spending notice and the protected branch became steps of moving to Launch.

## 1. Production deploy (002-T10)

- [x] 1.1 Deploy `prod`: after the preparation in the points below, run `infra/deploy.sh prod` (confirmation required). Never seed. Covers spec 002 completion criteria 2 and 5; AC-1.2, AC-6.2, NFR-4. Criterion 4, a database that the internet cannot reach, is replaced by "Managed database" of the infrastructure spec.
  - Database, before the deploy (design D-7; `infra/README.md`, "Neon project per environment"). The owner checks the settings of `alameda-prod` in its table and stores its pooled connection string in `/alameda/prod/database-url`. The organization stays on Free. Verify: the parameter is a `SecureString`.
  - Opening hours editing (moved from task 6.5 of `edit-opening-hours-with-natural-language`, design D-3): before the deploy, the owner creates `/alameda/prod/admin-key` and `/alameda/prod/anthropic-api-key` with new values, never the `dev` ones (`infra/README.md`, "Secret parameters"), and sets a monthly spend limit for the `prod` Anthropic key. Verify: the `dev` admin key gets `401` from `prod`, and the `prod` admin key gets `401` from `dev`. `?admin` and a save are tried in task 2.1, once there are businesses.
  - Product photos (design D-5): before the deploy, create the bucket `alameda-prod-photos`, leave it private, and connect it to the `alamedapp` project as `PHOTOS` (`infra/README.md`, "Photo storage per environment"). It stays empty (design D-9). Never store `ADMIN_KEY` in the `alamedapp` project, since that is how `prod` refuses uploads. Verify: in `prod`, `GET /photos/` followed by 64 zeros and `.jpg` answers `404`, and `POST /photos` answers `404`.
  - Directory assistant (design D-6): before the deploy, the owner creates `/alameda/prod/voyage-api-key` with a key used only by `prod` (`infra/README.md`, "Secret parameters") and confirms the limits of "Spending limits of the providers". Check that the account's Lambda quota is 110 or more (`infra/README.md`, "Deploy an environment"); it was 1,000 on 2026-12-19. The assistant is tried in task 2.1, once there are businesses to find.
  - Checks after the deploy, against `prod`: those of "Neon in `dev`" in `infra/README.md`, "Functions, permissions, and database", without the two on the retired cluster; the HTTPS and CORS checks of 002-T7; and that `https://alameda-dev.pages.dev` is not an origin that the API of `prod` allows.
  - Verify: `https://alamedapp.pages.dev` serves the directory over HTTPS, with an empty list. The stack has no resource of type `AWS::RDS::*`, `AWS::EC2::*`, or `AWS::SecretsManager::*`. Neon refuses a connection without TLS and one with a wrong password. Results are recorded in `infra/README.md`.
  - Result (2026-12-19): the owner deployed `prod`, and every check passed ("Production deploy" in `infra/README.md`). Before the deploy, the first admin key of `prod` was the same as that of `dev`, so the owner replaced it. The owner confirmed the limits of Anthropic: US$5 a month, with auto-reload off.

## 2. Initial business data (002-T11)

- [x] 2.1 Import into `prod` the file the owner approved in `dev` (`import-businesses`, task 5.3), as `infra/README.md` describes (design D-4). Starts after task 1.1.
  - First the dry run, `node backend/scripts/import-businesses.ts prod <file>`: it reports that the file matches the last `dev` import, and lists any business whose hours were edited in `dev`.
  - Then `--apply`, typing `prod` to confirm. The owner repeats the listed hours edits in `prod` with `?admin`, which also checks that a save works there. If none is listed, they save one business's hours unchanged.
  - Then recompute the embeddings, so the assistant finds the businesses by meaning (design D-6): `node backend/scripts/embeddings.ts prod`, and again with `--apply`.
  - Never run `promote-catalog` for `prod` (design D-9).
  - Then the first load of the site, spec 001 manual check 5, against the times of "Performance budget" and "First visit after a quiet period" of the infrastructure spec. It is measured here, with the real list.
  - Covers infrastructure spec "Business data loading" and business-import spec "Review in dev before prod".
  - Verify: `GET /businesses` in `prod` lists the imported businesses in "Business order", with no seed rows, no private field, and `hasCatalog` `false` in all of them. The embeddings command writes as many businesses as were imported, and no product. A question to the assistant in `prod` gets a written answer with business cards. Results are recorded with counts only.
  - Result (2026-12-19): the owner imported the 52 businesses and recomputed their embeddings, and every check passed ("Business data in `prod`" in `infra/README.md`). The first load took 3.3 s with a cold Lambda and a sleeping database, and 1.3 s with both awake. The first Anthropic key of `prod` answered every question with an error 400, so the owner replaced it.

## Workflow follow-up

- The first promotion of a catalog to `prod` is not part of this change. When it has photos, record its time per photo then (`add-product-photos` design, "Risks").
- A week after `prod` opens, the owner checks its CU-hours (`infra/README.md`, "Neon project per environment").
- Archive this change when the owner says so, after the three tasks are done.
