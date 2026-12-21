# Infrastructure and Deployment

Deployment guide for the `infrastructure` spec (`openspec/specs/infrastructure/spec.md`). It was written while the tasks of the archived spec 002 were done (`openspec/changes/archive/2026-10-23-002-infrastructure/tasks.md`); ids such as 002-T5 and AC-7.3 below refer to them.

## Architecture

The frontend is on Cloudflare Pages (002-T7), the backend is in one AWS stack per environment, and the database is one Neon project per environment (move-database-to-neon).

```
                          +-----------------------+
                          |  Browser (Spanish UI) |
                          +-----------+-----------+
                                      | HTTPS
              +-----------------------+----------------------+
              | static files                                 | GET /businesses (CORS)
              v                                              v
   +----------------------+                      +--------------------------+
   | Cloudflare Pages     |                      | API Gateway HTTP API     |
   | alameda-dev, or      |                      | GET /businesses          |
   | alamedapp for `prod` |                      | CORS: FrontendOrigin     |
   | React + Tailwind     |                      +------------+-------------+
   +----------------------+                                   v
                                                 +--------------------------+
                                                 | Lambda `api` (no VPC)    |
                                                 | nodejs24.x, arm64        |
                                                 | 512 MB, timeout 10 s     |
   +----------------------+  AWS SDK, IAM role:  |                          |
   | SSM Parameter Store  |<---------------------|                          |
   | /alameda/<env>/...   |  ssm:GetParameter,   +------------+-------------+
   | connection string    |  kms:Decrypt                      | PostgreSQL over TLS, with the
   | and keys, encrypted  |                                   | server's certificate checked
   +----------+-----------+                                   v
              |                                  +--------------------------+
              |                                  | Neon project             |
              |                                  | alameda-<env>            |
              |                                  | PostgreSQL 18, pooled    |
              |                                  | 0.25 to 1 CU, asleep     |
              |                                  | after 5 idle minutes     |
              |                                  +------------+-------------+
              | connection string,                            ^
              | your own AWS credentials                      | the same kind of connection
   +----------v-----------------------------------------------+-------------+
   | Developer machine                                                      |
   | node backend/scripts/*.ts, infra/deploy.sh, wrangler pages deploy      |
   +------------------------------------------------------------------------+
```

API Gateway, the Lambda functions, and SSM are in AWS `us-east-1`, and so is Neon's compute, in Neon's own AWS account. The functions are not in a VPC, so they reach Neon at its public address. Each statement, or each transaction, opens one connection and closes it, so nothing is kept between requests (design D-2).

The directory assistant has its own path (add-directory-assistant). An HTTP API cannot stream an answer, so it uses a REST API:

```
Browser
  -> API Gateway REST API                  POST /assistant, 1 request per second and bursts of 5, for all visitors
  -> Lambda `assistant` (no VPC)           nodejs24.x, arm64, 512 MB, timeout 40 s, at most 5 runs at once, streams its answer
       -> Voyage AI                        the embedding of the question
       -> Neon PostgreSQL                  the search
       -> Anthropic                        the answer
```

Backend layers, from the request to the database:

```
API Gateway event
  -> handlers/lambda.ts                    serverless-http adapter, reads the connection string from SSM per request
  -> app.ts                                Express: GET /businesses
  -> services/businessService.ts           business rules, framework-free
  -> repositories/businessRepository.ts    parameterized SQL
  -> db/database.ts                        one connection over TLS per statement, with the `pg` driver
  -> Neon PostgreSQL
```

### The retired Aurora cluster of `dev`

Until 2026-12-19 the database was Aurora PostgreSQL 17.11, reached through the RDS Data API. The cluster of `dev` is kept, **unused**, until a later change deletes it (infrastructure spec, "Retired Aurora cluster"). `prod` never has one: in `infra/template.yaml`, the cluster, its VPC, and its two outputs have `Condition: IsDev`.

- No function or script connects to it, and no Lambda role may reach it or its secret.
- Its data is that of 2026-12-19, the day it was copied to Neon.
- It is paused, so only its storage and its secret in Secrets Manager are charged: under US$1 a month, by estimate. A query through the Data API or the RDS query editor wakes it for an hour.
- It is the way back if Neon does not work out: "Going back to Aurora in `dev`", under Rollback.

## Prerequisites

These tools run on the developer machine. They are not in `package.json` or the lockfile (`docs/dependencies.md`). Record the versions you use here.

| Tool | Used for | Install | Version used |
|---|---|---|---|
| Node.js 24 and pnpm | Build and tests | See the root `package.json` (`packageManager`) | Node 24.22.1, pnpm 12.15.0 |
| AWS CLI v2 | Credentials, stack outputs, secret parameters | [AWS CLI install guide](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html), macOS package installer | 2.38.5 |
| AWS SAM CLI | Validate, build, and deploy the template | [SAM CLI install guide](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html), macOS package installer (needs macOS 13 or newer) | 1.170.0 |
| Wrangler (Cloudflare CLI) | Create the Pages project and deploy the frontend | Nothing to install: always run as `pnpm dlx wrangler@4.151.1` (pinned, plan P-14) | 4.151.1 |

### AWS credentials

1. Sign in with `aws login` (browser sign-in with console credentials, temporary credentials, no access keys on disk). Alternatively, use IAM Identity Center with `aws configure sso`. Never commit keys.
2. Check it with `aws sts get-caller-identity`; the account ID it prints must not be written into any file in this repository.
3. Deploys go to `us-east-1`. The profile is chosen with `AWS_PROFILE`, or the default profile is used.

Permissions needed so far (extended by later tasks as resources are added):
- 002-T1: create, update, and delete CloudFormation stacks named `alameda-*`, and use the S3 bucket that SAM creates for deployment artifacts.
- 002-T2, only for the retired Aurora cluster of `dev`: create, update, and delete the VPC, subnets, and security group (`ec2:*Vpc*`, `ec2:*Subnet*`, `ec2:*SecurityGroup*`, `ec2:Describe*`, `ec2:CreateTags`), the DB subnet group, cluster, and instance (`rds:*` on `alameda-*` resources), and the Aurora-managed master secret (`secretsmanager:CreateSecret`, `secretsmanager:TagResource`, `secretsmanager:RotateSecret`, `kms:DescribeKey` on the `aws/secretsmanager` key). Going back to Aurora also needs `rds-data:ExecuteStatement`, `rds-data:BeginTransaction`, `rds-data:CommitTransaction`, and `rds-data:RollbackTransaction` on the cluster, and `secretsmanager:GetSecretValue` on its secret.
- 002-T3: `cloudformation:DescribeStacks` on `alameda-*` stacks, for the stack outputs.
- 002-T4: create, update, and delete the `alameda-*` Lambda function (`lambda:*Function*`, `lambda:*Permission`, `lambda:TagResource`), its role (`iam:CreateRole`, `iam:DeleteRole`, `iam:GetRole`, `iam:PutRolePolicy`, `iam:DeleteRolePolicy`, `iam:GetRolePolicy`, `iam:TagRole`, `iam:PassRole` on `alameda-*` roles), the HTTP API (`apigateway:*` on `/apis*`), and the log group (`logs:CreateLogGroup`, `logs:DeleteLogGroup`, `logs:PutRetentionPolicy`, `logs:TagResource`, `logs:DescribeLogGroups`); for the checks, `lambda:GetFunctionConfiguration`, `iam:ListAttachedRolePolicies`, and `logs:FilterLogEvents`.
- 002-T7: no new AWS permissions (the frontend is on Cloudflare Pages).
- edit-opening-hours-with-natural-language: `ssm:PutParameter` and `ssm:GetParameter` on `arn:aws:ssm:us-east-1:<account>:parameter/alameda/*`, and `kms:Encrypt` and `kms:Decrypt` on the AWS managed key `aws/ssm` (through SSM), to store and read the secret parameters; for the checks, `iam:SimulatePrincipalPolicy` on `alameda-*` roles and `kms:DescribeKey` on `alias/aws/ssm`.
- move-database-to-neon: no new AWS permissions to deploy or to run the scripts. They read the connection string with the `ssm:GetParameter` and `kms:Decrypt` of the line above. For the check of the paused cluster, `cloudwatch:GetMetricStatistics`. In Neon, access to the organization that holds both projects.
- add-directory-assistant: the permissions of 002-T4, for a second function, role, and log group; and `apigateway:*` on `/restapis*`, for the REST API.

### Cloudflare login

1. Create a free Cloudflare account if you do not have one.
2. Run `pnpm dlx wrangler@4.151.1 login`. It opens the browser, you sign in and allow access, and Wrangler keeps the login on your machine (spec 002 section 3). No Cloudflare key goes into any file in this repository.
3. Check it with `pnpm dlx wrangler@4.151.1 whoami`.

## Commands

Run SAM commands from the `infra/` directory. The environment is chosen with `--config-env`:

```
cd infra
sam validate --lint
sam build --config-env dev
sam deploy --config-env dev
```

`sam deploy` asks for confirmation of the change set (`confirm_changeset = true`) before changing anything.

### Deploy an environment (002-T8)

From the repository root, with a clean working tree (everything committed):

```
infra/deploy.sh dev
infra/deploy.sh prod    # asks you to type prod
```

`sam deploy` still shows the change set and waits for `y`. See "Deploy script" under Verification for what each step does.

**Before the first deploy with the assistant** in an environment, do the two one-time steps it needs: the Voyage AI key ("Secret parameters") and the spending limits ("Spending limits of the providers").

The assistant also reserves 5 simultaneous Lambda runs in each environment, and AWS keeps 100 that no function can reserve. So the account's quota must be 110 or more for both environments, or the deploy fails. Check `ConcurrentExecutions` with the command below. A new account may have only 10: ask for more in the Service Quotas console, under AWS Lambda, "Concurrent executions".

```
aws lambda get-account-settings --region us-east-1
```

**After the deploy,** recompute the embeddings if its migrations added the embedding columns (`013` and `014`), or if businesses or catalogs changed ("Embeddings" below):

```
node backend/scripts/embeddings.ts dev --apply
```

### Migrations and seed (002-T3)

Run from the repository root with Node.js 24 (it runs the TypeScript file directly, no build step):

```
node backend/scripts/migrate.ts dev           # apply pending backend/migrations/*.sql
node backend/scripts/migrate.ts dev --seed    # also run backend/seeds/dev_businesses.sql (dev only)
```

The script reads the connection string of the environment from SSM (`/alameda/<env>/database-url`) with the AWS CLI and your credentials, then connects to its Neon database over TLS. It prints each applied file and exits with a non-zero code if a migration fails (that file is rolled back and later files are not run). `--seed` is refused for `prod`. A database that has scaled to zero resumes by itself, so nothing has to be run twice.

Data migrations no longer load business rows: the import below does (infrastructure spec, "Business data loading").

### Import businesses (import-businesses)

Loads the businesses that the pipeline hands off (business-import spec). The file never enters this repository: never copy it here, and never paste a real business value into an issue, a pull request, or this README.

**The file.** `business-pipeline` step 4 writes `output/outscraper/businesses.json` in that repository, where git ignores it. The pipeline overwrites it on every run, so keep a dated copy of each file you import in the private folder next to the decisions file, for example `businesses-2026-11-21.json`. That copy is what a rollback imports again.

**1. Dry run in `dev`.** It checks the whole file, reads `dev`, and prints the plan. It writes nothing:

```
node backend/scripts/import-businesses.ts dev <path-to>/businesses-2026-11-21.json
```

```
Checked <path>: 52 businesses, generated 2026-11-21, SHA-256 <hash>
Plan for dev:
  Added: 52
    <one name per line>
  Changed: 0
  Reactivated: 0
  Deactivated: 0
  Unchanged: 0
  Edited hours kept: 0
Dry run: nothing was written. Run again with --apply to write this plan.
```

The output shows business names and counts only, never a private field.

**2. Apply in `dev`.** The same command with `--apply` writes the plan and the import record in one transaction, then prints `Applied to dev.` Running it again with the same file reports every business as unchanged. Rows without a place id, such as the seed, are never touched.

**3. The owner's review.** The owner checks the businesses in the `dev` directory. A correction is made in the pipeline's decisions file, never here. Then run the pipeline again, keep the new dated copy, and repeat steps 1 and 2. A business that leaves the file is deactivated, never deleted. "Edited hours kept" lists businesses whose hours were changed in admin mode after the previous import. The import keeps those hours.

**4. Apply in `prod`.** `prod` accepts only the exact file last applied to `dev`, compared by SHA-256. Use the same dated copy:

```
node backend/scripts/import-businesses.ts prod <path-to>/businesses-2026-11-21.json          # dry run, asks nothing
node backend/scripts/import-businesses.ts prod <path-to>/businesses-2026-11-21.json --apply  # asks you to type prod
```

The `prod` dry run also prints `The file matches the last import applied to dev.` and lists the businesses whose hours were edited in `dev`. Those edits do not travel, since `prod` receives the file and not the `dev` rows, so repeat them in `prod` admin mode after the import. With `--apply`, a file that differs from the last `dev` import, or a `dev` without imports, is refused before the question:

```
Refused: prod accepts only the file last applied to dev. Import this file into dev and review it first.
```

Any answer other than `prod` prints `Stopped. prod was not changed.`

**5. Recompute the embeddings.** After each apply, run the embeddings command in the same environment ("Embeddings" below), so the directory assistant finds the new and changed businesses by meaning.

**What a refused file looks like.** The whole file is refused if one business breaks a rule, and nothing is written. Each problem names the position, place id, and field, never the value:

```
Business 7 (place id <place-id>), websiteUrl: must be null or a valid https website
Business 12 (place id <place-id>), whatsappNumber: needs private.consentedAt and private.consentChannel (consent rules)
Refused: 2 problems. Nothing was written.
```

Fix them in the pipeline and run it again.

**Errors.** If the database cannot be reached within 5 seconds, the command stops before it writes anything: run it again. If a write fails, the transaction rolls back and the command prints `The import failed and was rolled back. Nothing was written.` with the error name only, since a database message can quote a private value.

### Import, publish, and promote a catalog (add-catalog-api)

Loads one menu's catalog, read by `catalog-lab`, as products of one business (business-catalog spec). A catalog is imported and reviewed in `dev` only, and reaches `prod` only by promotion, so `prod` publishes exactly what was reviewed. The catalog file never enters this repository: never copy it here, and never paste a product, price, or menu of a real business into an issue, a pull request, or this README. The commands print the business's name, counts, positions, field names, and fingerprints only.

The example below uses an invented business with the id `0b9f6c1e-6d0a-4c43-9f43-3a6c1d2e8a10` and the place id `EXAMPLE_PLACE_ID_1`. Use the business's `id` from `GET /businesses`, and its place id from the pipeline's file.

**1. Dry run in `dev`.** It checks the whole file, reads the business in `dev`, and prints the summary. It writes nothing. `import-catalog` accepts `dev` only, and refuses `prod` before it reads anything:

```
node backend/scripts/import-catalog.ts dev 0b9f6c1e-6d0a-4c43-9f43-3a6c1d2e8a10 <path-to>/menu.json
```

```
Business: Panadería Ejemplo
Products: 42
Products keeping a published photo: 12
Doubts: half_name 1, missing_price 3, no_source 0, unverified 1, mismatch 2, unlikely 2
Products that block publishing: 3 (positions 7, 15, 30)
Open draft: none
Dry run: nothing was written. Run again with --apply to open this draft.
```

A refused file lists every problem with the product's position, from 0, and the field, never the value, and writes nothing:

```
Product at position 7, price: must be null or a number from 0 to 9999999999.99 with at most two decimals
Refused: 1 problem. Nothing was written.
```

**Photos of a new menu (add-product-photos, design D-25).** A catalog file has no photos: they are added from the store page. So that a new menu does not lose them, the import gives each product the photo of the business's published product with exactly the same category and name, and the dry run counts them in `Products keeping a published photo`. The size does not matter: a photo of "Napoleón" goes to every size of "Napoleón" in that category, also a new one. A product keeps no photo when its name or category changed in any way, even an accent or a capital letter, or when the business never published. Add those again from the store page after publishing. A file with a `photo` field is refused like any other unknown field.

**2. Apply in `dev`.** The same command with `--apply` discards the business's open draft, if there is one, and opens a new one in one transaction. It prints the same summary and `Applied to dev: a draft with 42 products is open for review.` The published catalog does not change until the draft is published.

**3. Review and publish in `dev`.** The admin routes take the `dev` admin key (see "Secret parameters"):

```
curl -s "$API_URL/businesses/$BUSINESS_ID/catalog/draft" -H "Authorization: Bearer $ADMIN_KEY"
```

Each product of the draft shows its price text from the menu next to its price, and its doubts. Compare the doubtful ones with the menu, and save each correction with its position. A saved product loses `mismatch`, `unverified`, and `no_source`. Use `"excluded": true` to leave a product out of the catalog:

```
curl -s -X PUT "$API_URL/businesses/$BUSINESS_ID/catalog/draft/items/7" -H "Authorization: Bearer $ADMIN_KEY" \
  -H "content-type: application/json" \
  -d '{"category":"Bebidas","name":"Limonada","variant":null,"price":8000,"priceNote":null,"description":null,"excluded":false}'
```

When the draft's `canPublish` is `true`, publish it with the `revision` you reviewed. If the draft changed since, the answer is `409 {"error":"draft_changed"}`: read it again first.

```
curl -s -X POST "$API_URL/businesses/$BUSINESS_ID/catalog/draft/publish" -H "Authorization: Bearer $ADMIN_KEY" \
  -H "content-type: application/json" -d '{"revision":4}'
```

**4. Promote to `prod`.** `promote-catalog` names the business by its place id, since its `id` differs in each environment. The dry run prints both fingerprints and writes nothing:

```
node backend/scripts/promote-catalog.ts EXAMPLE_PLACE_ID_1           # dry run, asks nothing
node backend/scripts/promote-catalog.ts EXAMPLE_PLACE_ID_1 --apply   # asks you to type prod
```

```
Business: Panadería Ejemplo
Products in dev: 41
dev fingerprint:  <64 hexadecimal characters>
prod fingerprint: none
Photos to copy to prod: 12
Dry run: nothing was written. Run again with --apply to promote this catalog to prod.
```

With `--apply` and `prod` typed, it writes the `dev` products in one `prod` transaction, reads them back, and commits only when their fingerprint is the `dev` one. It then prints `Promoted to prod: 41 products, fingerprint <hash>.` Otherwise it prints `The promotion was rolled back: ...` and `prod` stays as it was. When both fingerprints are already equal, it prints `prod is up to date: it publishes the same catalog as dev. Nothing was written.` Any answer other than `prod` prints `Stopped. prod was not changed.`

**Photos of the catalog (add-product-photos, design D-8, D-13).** A photo is stored once per environment, so the photos of a catalog travel with it. `Photos to copy to prod` counts the photos of the `dev` catalog that the current `prod` catalog does not use yet, each once. After `prod` is typed, and before the transaction, the command copies them one by one through a temporary folder, which it always deletes. It prints only `Photo 3 of 12`. Each copy runs `pnpm dlx wrangler@4.151.1 r2 object get` from `alameda-dev-photos` and `r2 object put` to `alameda-prod-photos`, so it needs `wrangler login` (see "Cloudflare login") and the `prod` bucket (see "Photo storage per environment"). A download took about 2.6 s on 2026-12-18, so count about 5 s per photo. A photo that cannot be read from `dev`, whose content does not match its name, or that cannot be stored in `prod` stops the command with `The photos could not be copied: <reason>. prod was not changed.` The photos copied before the failure stay in the `prod` bucket, unused, and running the command again copies them again. A catalog without photos copies nothing.

**5. Recompute the embeddings.** Publishing and promoting replace the business's product rows, so the new rows have no embedding. Run the embeddings command in `dev` after publishing there, and in `prod` after promoting ("Embeddings" below).

**Errors.** As with the business import, a database that cannot be reached stops the command before it writes anything, and a failed write rolls back and prints the error name only, since a database message can quote a menu value.

### Give a store a name (add-store-slugs)

A business with a published catalog always has its store page at `/store/{id}`. A store name gives it a second, readable address, such as `https://alamedapp.pages.dev/store/coffe_cake`, and the tiles and the assistant's cards link there (directory spec, "Store page address"; business-catalog spec, "Store name command"). Names are optional: a business has none until you give it one.

**Valid names.** The rules of an Instagram username: 1 to 30 letters from `a` to `z`, digits, periods, or underscores, with no period at the start or the end and no two periods together, such as `coffe_cake`, `coffe.cake`, or `pan2`. No accents, `ñ`, spaces, or hyphens. Capital letters count as small ones: `Coffe_Cake` is stored as `coffe_cake`, and `/store/Coffe_Cake` opens the same page. Each name is unique in its environment, among active and inactive businesses.

**Find the place id.** The command names the business by its Google place id, the only id it has in both environments, as `promote-catalog` does. An imported business has it as the `query_place_id` of its `mapsUrl` in `GET /businesses`, and as `googlePlaceId` in the pipeline's file. A business without a `mapsUrl` can still have one, for example a seed business of `dev` given a place id by hand, whose place id may start with `manual:` instead of being Google's. Its place id is then only in the database: read the `google_place_id` column of `businesses` in the Neon SQL Editor of the environment's project. A business whose `google_place_id` is empty cannot get a name. The dry run prints the business's name, so check it before `--apply`.

```
curl -s "$API_URL/businesses" | jq -r '.businesses[] | select(.hasCatalog) | "\(.name)\t\(.mapsUrl)"'
```

**Set, change, or remove a name.** One environment per run. Without `--apply` it is a dry run that writes nothing. With `--apply`, `prod` asks you to type `prod`. The example uses the invented place id `EXAMPLE_PLACE_ID_1`:

```
node backend/scripts/set-store-name.ts dev EXAMPLE_PLACE_ID_1 Coffe_Cake            # dry run
node backend/scripts/set-store-name.ts dev EXAMPLE_PLACE_ID_1 Coffe_Cake --apply
node backend/scripts/set-store-name.ts prod EXAMPLE_PLACE_ID_1 coffe_cake --apply   # asks you to type prod
node backend/scripts/set-store-name.ts dev EXAMPLE_PLACE_ID_1 --remove --apply      # back to /store/{id} only
```

```
Business: Panadería Ejemplo
Current store name: none
New store name: coffe_cake
Published catalog: yes
Dry run: nothing was written. Run again with --apply to write it.
```

It prints only the business's name and store names. A name in use prints `Refused: the store name coffe_cake belongs to <business>.`, and the same name again prints `<business> already has the store name coffe_cake. Nothing was written.` A business without a published catalog still gets the name, and its store page appears once a catalog is published. Until then `/store/{name}` shows "No encontramos este negocio".

**A changed name breaks the links shared with it.** When a business already has a name, the dry run and the apply print `Warning: the address /store/<old name> will stop working.` After the change, the old address shows "No encontramos este negocio", as any name no business has. `/store/{id}` keeps working whatever happens to the name, so use it where a link must last, such as a printed poster.

**`prod`.** Give a name in `prod` after its catalog is promoted there. The name is not copied by `promote-catalog`: run this command once in each environment.

### Embeddings (add-directory-assistant)

The directory assistant finds businesses and products by meaning, with one embedding in each row (semantic-search spec). This command recomputes every embedding of one environment with Voyage AI. Run it in an environment after every business import, catalog publication, or catalog promotion there, and after the embedding model changes. Until then, new products are found only by their words, and a changed business is found by its previous text.

It needs the Voyage AI key of that environment ("Secret parameters" below), and the migrations up to `014`.

```
node backend/scripts/embeddings.ts dev           # dry run: prints the counts, sends nothing to Voyage AI
node backend/scripts/embeddings.ts dev --apply   # computes and writes every embedding
```

```
Embeddings for dev, with voyage-4:
  Businesses: 52
  Products: 310
Wrote the embeddings of 52 businesses and 310 products in dev.
```

It sends Voyage AI the name, category, and description of every business, and the category, name, variant, and description of every published product: never a price or a private field. It prints counts only. `prod` works the same way, and asks nothing: the command changes only the embedding columns.

To check the result, count the rows with an embedding in the SQL Editor of that environment's Neon project. Both numbers match the command's:

```sql
SELECT (SELECT count(*) FROM businesses WHERE embedding IS NOT NULL) AS businesses,
       (SELECT count(*) FROM products WHERE embedding IS NOT NULL) AS products;
```

**Errors.** If Voyage AI refuses a request, the command prints its HTTP status and stops: `401` is a wrong key, and `429` is the account's rate limit. If a write fails, it prints the error name only, since a database message can quote an embedding. Each batch of up to 128 rows is written in one transaction, so the batches before the failure keep their new embeddings, and running the command again completes every row.

## Rollback (002-T9, spec AC-6.3)

A rollback puts the previous version back. It never undoes a migration.

### Frontend only (fastest)

Cloudflare keeps every deployment (plan C-5). In the Cloudflare dashboard, open the Pages project (`alameda-dev`, or `alamedapp` for `prod`) → **Deployments** → **All deployments** → the three-dot menu on the previous production deployment → **Rollback to this deployment**. It is live in seconds and nothing is rebuilt. The next `infra/deploy.sh` replaces it again.

### Backend, or frontend and backend together

Redeploy the previous commit with the normal deploy script:

```
git log --oneline -5                 # find the last good commit
git switch --detach <commit>
pnpm install --frozen-lockfile       # the packages of that commit
infra/deploy.sh <env>                # same steps as a normal release; prod asks for confirmation
git switch -                         # go back to your branch afterwards
pnpm install --frozen-lockfile       # and to its packages
```

- SAM puts the previous Lambda code and stack settings back.
- A commit from before `[move-database-to-neon 3.1]` reads Aurora, not Neon: see "Going back to Aurora in `dev`" below.
- Migrations already applied stay applied; the previous code works with them because every migration is compatible with the previous and the new backend (spec AC-5.3).
- If `sam deploy` itself fails, CloudFormation rolls the stack back to its last working state automatically; check it with `aws cloudformation describe-stacks --stack-name alameda-<env> --query "Stacks[0].StackStatus"` (`UPDATE_ROLLBACK_COMPLETE`).

### Database

Migrations are forward-only. A bad migration is fixed by a new migration file, released like any other change. Restoring data is not part of a release rollback: for a mistake in the data itself, Neon can restore a project to any moment of its history window, 6 hours on Free and 7 days on Launch ("Neon project per environment" below).

Business data is rolled back by importing the previous dated file, or a corrected one, into `dev` and then `prod` ("Import businesses" above). A business missing from that file is deactivated, not deleted.

### Going back to Aurora in `dev`

Only `dev` has an Aurora cluster. Going back puts all of `dev` at the last commit whose functions and scripts use Aurora, frontend included, with the data of 2026-12-19. What was changed in Neon since then is not there.

```
git switch --detach "$(git log --format=%h --grep='^\[move-database-to-neon 1\.4\]' -1)"
pnpm install --frozen-lockfile
infra/deploy.sh dev
```

The cluster is paused, so the migrations step fails the first time with `resuming after being auto-paused`. Wait about 30 seconds and run `infra/deploy.sh dev` again.

To return to Neon:

```
git switch -
pnpm install --frozen-lockfile
infra/deploy.sh dev
```

Checked on 2026-12-19, without deploying: that commit installs its packages, its template is valid, and `sam build` succeeds.

## One-time manual setup

### Branch protection for `main` (002-T0)

CI runs on every pull request to `main` (`.github/workflows/ci.yml`). To make a failing check block the merge:

1. GitHub repository → **Settings** → **Branches** (or **Rules** → **Rulesets**).
2. Add a rule for `main`: require a pull request before merging, and require the status check **`test`** (the CI job) to pass.

### Cloudflare Pages project per environment (002-T7, spec AC-1.3a)

SAM cannot create Cloudflare resources, so each environment's Pages project is created once by hand, after the Cloudflare login:

```
pnpm dlx wrangler@4.151.1 pages project create alameda-dev --production-branch main
```

1. Note the URL it prints (`https://alameda-dev.pages.dev`, or with a suffix if the name was taken).
2. Put that URL in `FrontendOrigin` in the `dev` section of `infra/samconfig.toml` (`parameter_overrides`), then run `sam deploy --config-env dev` so the API allows it (CORS).
3. The project of `prod` is `alamedapp`, so visitors open `https://alamedapp.pages.dev` (infrastructure spec, "Address of the `prod` site"). Create it the same way, with that name. `infra/deploy.sh` and the `prod` section of `infra/samconfig.toml` already have it.

The address cannot be changed later: Cloudflare only allows deleting the project and creating another ([known issues](https://developers.cloudflare.com/pages/platform/known-issues/)).

### Photo storage per environment (add-product-photos, design D-1, D-7, D-22)

Product photos live in one private Cloudflare R2 bucket per environment, read by the Pages Functions of `frontend/functions/photos/` through the binding `PHOTOS` (infrastructure spec, "Photo storage"). SAM cannot create them, so they are set up once by hand, after the Cloudflare login. No key of R2 exists: the functions use the binding, and the commands use your `wrangler login`.

**1. Enable R2, once for the account.** Cloudflare dashboard → **R2 Object Storage** → enable it. Cloudflare may ask for a payment method even for the free tier (10 GB, 1 million writes, and 10 million reads a month, with free downloads). Until then Wrangler answers `Please enable R2 through the Cloudflare Dashboard. [code: 10042]`.

**2. Create the bucket.**

```
pnpm dlx wrangler@4.151.1 r2 bucket create alameda-dev-photos
```

A new bucket is private. Leave it so: do not turn on its `r2.dev` address and do not connect a custom domain (design D-4).

**3. Connect it to the Pages project.** Dashboard → **Workers & Pages** → `alameda-dev` → **Settings** → **Bindings** → **Add** → **R2 bucket**: variable name `PHOTOS`, bucket `alameda-dev-photos`. It takes effect on the next deployment (`infra/deploy.sh dev`).

**4. Store the admin key of `dev` in the Pages project (`dev` only).** `POST /photos` compares the key a browser sends with this secret (design D-22). Copy the key from SSM without showing it:

```
aws ssm get-parameter --name /alameda/dev/admin-key --with-decryption --query Parameter.Value --output text | pbcopy
```

Then dashboard → `alameda-dev` → **Settings** → **Variables and Secrets** → **Add** → type **Secret** (encrypted), name `ADMIN_KEY`, paste the value, and save. Clear the clipboard afterwards (`pbcopy < /dev/null`). The value never goes into a file, the chat, or the repository. It takes effect on the next deployment.

**`prod`.** When `finish-mvp-rollout` creates it, repeat steps 2 and 3 with the bucket `alameda-prod-photos` and the Pages project `alamedapp`, before the first promotion of a catalog with photos. Skip step 4: without `ADMIN_KEY`, `POST /photos` answers `404`, which is how `prod` refuses uploads.

**Withdrawing a photo.** When a business asks to remove a photo (infrastructure spec, "Withdrawing a photo"):

1. Remove it from its products with `PUT /businesses/{id}/catalog/photo` in `dev`, with the ids of the product's rows and `"photo": null` (business-catalog spec, "Product photo update").
2. Promote the catalog (`promote-catalog`), so `prod` no longer names it.
3. Delete the file from both buckets by its name, which is the `photo` value it had:

   ```
   pnpm dlx wrangler@4.151.1 r2 object delete alameda-dev-photos/<name> --remote
   pnpm dlx wrangler@4.151.1 r2 object delete alameda-prod-photos/<name> --remote
   ```

Copies in Cloudflare's cache and in browsers last 7 days at most (design D-6).

### Neon project per environment (move-database-to-neon, design D-4, D-5, D-8)

The database of each environment is one Neon project (infrastructure spec, "Managed database"). SAM cannot create it, so it is created once by hand in the [Neon console](https://console.neon.tech). Do not run `neon init`, which the console suggests: it writes the password to a `.env` file in this repository and adds packages that are not approved.

**1. Create the project.** One organization holds both projects. The region and the PostgreSQL version are chosen here, so check them before creating it:

| Setting | `alameda-dev` | `alameda-prod` |
|---|---|---|
| Region | AWS US East (N. Virginia), `aws-us-east-1` | The same |
| PostgreSQL version (under **Services** → **Postgres database**) | 18 | 18 |
| Other services | None | None |
| Compute size (**Postgres database** → **Computes** → **Edit**) | 0.25 to 1 CU | 0.25 to 1 CU |
| Scale to zero | After 5 minutes | After 5 minutes |
| History window (**Settings** → **Postgres**) | The plan's default | The plan's default; 7 days once on Launch |

**2. Copy the connection string.** **Connect** → turn on **Connection pooling** → copy the string. Its host has `-pooler` in its name. It holds the password: never paste it into a file, a chat, or an issue.

**3. Store it in SSM.** Run the first command alone, paste the string at the hidden prompt, and press Enter:

```
read -rs DATABASE_URL
```

Then store it. The command replaces the `sslmode=require` that Neon prints, because the backend refuses a string that does not check the server's certificate:

```
aws ssm put-parameter --region us-east-1 --name /alameda/<env>/database-url --type SecureString --overwrite \
  --value "${DATABASE_URL/sslmode=require/sslmode=verify-full}"
unset DATABASE_URL
```

**4. Check it** without showing the value. It prints `SecureString`:

```
aws ssm describe-parameters --region us-east-1 --query "Parameters[].Type" --output text \
  --parameter-filters Key=Name,Values=/alameda/<env>/database-url
```

**Rotating the password.** Neon does not rotate it by itself. Rotate it at once if it may have leaked:

1. Neon console → the project → its branch → **Postgres database** → **Roles** → the role's menu → **Reset password**. New connections with the old password fail from this moment, so do the next step right away.
2. Copy the new pooled string and repeat steps 3 and 4 above. The next request uses it, with no deploy.
3. After a leak, also restart the compute (**Postgres database** → **Computes** → **Restart compute**): a reset does not close the connections that are already open.

**The plan.** Both projects are on **Free** (finish-mvp-rollout, design D-7). Each project has 100 CU-hours a month (about 400 hours awake at 0.25 CU), 1 GB of storage, and 5 GB of transfer, and can be restored to any moment of the last 6 hours. A project that uses up its CU-hours or its transfer stops until the next month, and its site shows the load error.

**Checking the use.** Open `alameda-prod` in the Neon console and look at its CU-hours, a week after `prod` opens and then every month. More than 23 in a week does not last the month.

**Moving to Launch,** if `prod` is running out of hours, has already stopped, or needs more than 6 hours of history:

1. **Billing** → **Change plan** → Launch. It needs a payment method and has no monthly minimum. It moves no data and changes no connection string.
2. `alameda-prod` → **Settings** → **Postgres** → set the history window to 7 days.
3. `alameda-prod` → **Branches** → its default branch → **Protect** (or, in its three-dot menu, **Set as protected**). Neither the branch nor the project can then be deleted by mistake ([protected branches](https://neon.com/docs/guides/protected-branches)).
4. **Billing** → set a monthly [spending limit](https://neon.com/docs/introduction/spending-limits) of US$10 and turn its suspension **off**. It is on by default, and it would stop `prod` until the next month. With it off, Neon only sends an email at 80% and at 100% of the limit.

From then on both projects pay for what they use: on 2026-12-19, US$0.106 per CU-hour and US$0.35 per GB a month.

### Secret parameters (edit-opening-hours-with-natural-language, design D-8; add-directory-assistant)

The editing routes need two secrets per environment, the directory assistant needs the Voyage AI key too, and the database has its connection string ("Neon project per environment" above). CloudFormation cannot create `SecureString` parameters, so each one is stored once by hand from your terminal. Their values never go into a file, the template, or the Lambda environment variables, which hold only the parameter names (`DATABASE_URL_PARAMETER`, `ADMIN_KEY_PARAMETER`, `ANTHROPIC_API_KEY_PARAMETER`, `VOYAGE_API_KEY_PARAMETER`).

| Parameter | Holds |
|---|---|
| `/alameda/<env>/admin-key` | The admin key of that environment: 32 random bytes in base64 |
| `/alameda/<env>/anthropic-api-key` | An Anthropic API key used only by that environment |
| `/alameda/<env>/voyage-api-key` | A Voyage AI API key used only by that environment (add-directory-assistant) |
| `/alameda/<env>/database-url` | The pooled connection string of that environment's Neon project, with its password (move-database-to-neon) |

All use the AWS managed key `aws/ssm` (the default for `--type SecureString`). `dev` and `prod` always have **different** values, so a `dev` key is rejected by `prod`.

**Admin key.** Generate it and store it in one step, so it never appears on screen or in your shell history:

```
aws ssm put-parameter --name /alameda/<env>/admin-key --type SecureString --overwrite \
  --value "$(openssl rand -base64 32)"
```

When you need the key to enter it in the browser (`?admin`), read it back and copy it:

```
aws ssm get-parameter --name /alameda/<env>/admin-key --with-decryption --query Parameter.Value --output text | pbcopy
```

**Anthropic API key.** Create a key for that environment in the Anthropic Console (**Settings** → **API keys**), copy it, then paste it at the hidden prompt (`read -rs` shows nothing and keeps it out of the history):

```
read -rs ANTHROPIC_KEY
aws ssm put-parameter --name /alameda/<env>/anthropic-api-key --type SecureString --overwrite \
  --value "$ANTHROPIC_KEY"
unset ANTHROPIC_KEY
```

**Voyage AI API key.** Create a key for that environment in the Voyage AI dashboard (**API keys**), copy it, then paste it at the hidden prompt:

```
read -rs VOYAGE_KEY
aws ssm put-parameter --name /alameda/<env>/voyage-api-key --type SecureString --overwrite \
  --value "$VOYAGE_KEY"
unset VOYAGE_KEY
```

The embeddings command reads it with your own credentials, and the assistant's Lambda reads it with its role.

**Rotating a key.** Run the same `put-parameter` command again; `--overwrite` replaces the value. Nothing caches it, so the next request uses the new value, with no deploy (design D-8). After rotating the admin key, the browser gets a `401` on its next request, forgets the old key, and asks for the new one. The admin key of `dev` has a second copy, the secret `ADMIN_KEY` of the `alameda-dev` Pages project (see "Photo storage per environment"): replace it too, then run `infra/deploy.sh dev` so the photo function reads it. Until both copies match, one of the two steps of a photo upload answers `401` (add-product-photos, design risks). For the Anthropic key, create the new key first, store it, check one interpretation (see Verification), and only then delete the old key in the Console.

### Spending limits of the providers (add-directory-assistant)

Anyone can ask the assistant, so a bot can spend the Anthropic credits. There is no captcha: these limits are the most it can spend.

**Anthropic: US$5 a month.** Do both in the [Claude Console](https://platform.claude.com), signed in with the account that owns the keys:

1. **Spend limits** (`platform.claude.com/spending/spend-limits`): set **Monthly spend limit** to US$5. It covers every key of the account, in `dev` and in `prod`.
2. **Billing** (`platform.claude.com/settings/billing`): under **Credit balance**, choose **Manage auto-reload** and turn it off, so an empty balance is never refilled by itself.

US$5 pays for about 550 to 1,300 questions with Claude Sonnet 5.5. Once it is spent, the assistant shows the businesses its search found, with a notice and no written answer, and the interpretation of opening hours fails too, since it uses the same account. The limit starts again on the first day of the month. If the prepaid balance is what ran out, add credits.

**Voyage AI: no limit to set.** On 2026-12-11 its documentation described none. The first 200 million tokens are free, and a question uses a few dozen.

## Verification

### CI (002-T0, spec AC-8.1, AC-8.2)

| Check | Expected | Result |
|---|---|---|
| Pull request with a deliberately failing test | Check `test` fails and the merge is blocked | Pending |
| Same pull request after the fix | Check `test` passes | Pending |
| Workflow has no AWS credentials and no deploy step | `ci.yml` only installs, lints, type checks, and tests | Pending |

### Template skeleton (002-T1, spec AC-1.1, AC-1.2, AC-1.3)

| Check | Expected | Result |
|---|---|---|
| `cd infra && sam validate --lint` | Passes with no errors | Passed (2026-10-25) |
| `infra/samconfig.toml` has no account ID or access key | `grep -E '[0-9]{12}\|AKIA' infra/samconfig.toml` finds nothing | Passed (2026-10-24) |
| Both environments use the same template, only parameters differ | `dev` and `prod` sections differ only in stack name, `Environment`, and tags | Passed (2026-10-24, by diffing the two sections) |
| `cd infra && sam deploy --config-env dev` | Creates stack `alameda-dev` with the placeholder resource and output `Environment = dev` | Passed (2026-10-26): `CREATE_COMPLETE`, tags `Project=alameda` and `Environment=dev`, output `Environment = dev` |

### Aurora cluster with the Data API (002-T2, spec AC-3.1 to AC-3.5, NFR-3)

**Replaced by Neon on 2026-12-19** (move-database-to-neon). These results are history. The cluster still exists in `dev`, but do not run the `rds-data` check: it wakes it.

Engine version: Aurora PostgreSQL 17.11, the latest 17.x in `us-east-1` on 2026-10-26 (`aws rds describe-db-engine-versions --engine aurora-postgresql`), with Serverless v2 minimum capacity 0 (auto-pause). The Data API needs 17.4 or newer (plan V-4).

Set these variables first (stack outputs, no values are written to the repository):

```
CLUSTER_ARN=$(aws cloudformation describe-stacks --stack-name alameda-dev --query "Stacks[0].Outputs[?OutputKey=='ClusterArn'].OutputValue" --output text)
SECRET_ARN=$(aws cloudformation describe-stacks --stack-name alameda-dev --query "Stacks[0].Outputs[?OutputKey=='SecretArn'].OutputValue" --output text)
```

| Check | Expected (`dev`) | Result |
|---|---|---|
| `aws rds describe-db-clusters --db-cluster-identifier alameda-dev-db --query "DBClusters[0].{Engine:Engine,Version:EngineVersion,Encrypted:StorageEncrypted,DataApi:HttpEndpointEnabled,Scaling:ServerlessV2ScalingConfiguration,Backups:BackupRetentionPeriod,DeletionProtection:DeletionProtection,ManagedSecret:MasterUserSecret.SecretStatus}"` | `aurora-postgresql`, `17.11`, encrypted `true`, Data API `true`, scaling 0 to 1 ACU with auto-pause after 3600 s, backups 1 day, deletion protection `false`, managed secret `active` | Passed (2026-10-26) |
| `aws rds describe-db-instances --db-instance-identifier alameda-dev-db-writer --query "DBInstances[0].{Class:DBInstanceClass,Public:PubliclyAccessible}"` | `db.serverless`, public `false` | Passed (2026-10-26) |
| `aws rds-data execute-statement --resource-arn "$CLUSTER_ARN" --secret-arn "$SECRET_ARN" --database alameda --sql "select 1"` | `records` is `[[{"longValue": 1}]]`. If the cluster is paused, the first call fails with `DatabaseResumingException`; retry after about 30 s (plan V-6). | Passed (2026-10-26) |
| `aws cloudformation get-template --stack-name alameda-dev --template-stage Processed` | Cluster and instance have `DeletionPolicy: Delete` in `dev` | Passed (2026-10-26) |
| `prod` values: scaling 0.5 to 2 ACU without auto-pause, backups 7 days, deletion protection `true`, `DeletionPolicy: Retain` | Checked in 002-T10, when `prod` is created (M5) | No longer applies (2026-12-19): `prod` never has an Aurora cluster |

Network isolation (no inbound rules, no internet gateway) is checked under Security checks (002-T6).

### Migration script (002-T3, spec AC-5.1, AC-5.2, AC-5.2a, EC-4)

| Check | Expected | Result |
|---|---|---|
| `node backend/scripts/migrate.ts` with Node.js 24 and no arguments | Prints the usage and exits with code 1 (Node runs the TypeScript file directly, plan P-10) | Passed (2026-10-26) |
| `node backend/scripts/migrate.ts prod --seed` | Refused with exit code 1 before reading the stack | Passed (2026-10-26) |
| `node backend/scripts/migrate.ts dev` | Prints `Applied 001_create_businesses.sql` | Passed (2026-10-26) after the cluster resumed; the first attempt hit the paused cluster and failed as documented |
| Same command again | Prints `No pending migrations` | Passed (2026-10-26) |
| `aws rds-data execute-statement --resource-arn "$CLUSTER_ARN" --secret-arn "$SECRET_ARN" --database alameda --sql "select name from schema_migrations"` | Lists `001_create_businesses.sql` | Passed (2026-10-26); `businesses` exists with 0 rows. Replaced on 2026-12-19: the script now writes to Neon |
| Failure cases (unknown environment, failing migration exits non-zero, stack unreadable) | Covered by `backend/test/scripts/migrate.test.ts` | Passed (2026-10-26): 12 tests, full suite 67 passed |

### API Lambda, HTTP API, CORS, and logs (002-T4, spec AC-2.1 to AC-2.5, NFR-5)

Set this variable first (stack output, no value is written to the repository):

```
API_URL=$(aws cloudformation describe-stacks --stack-name alameda-dev --query "Stacks[0].Outputs[?OutputKey=='ApiUrl'].OutputValue" --output text)
```

| Check | Expected (`dev`) | Result |
|---|---|---|
| `curl -i "$API_URL/businesses"` | `200`, `content-type: application/json`, body `{"businesses":[]}` (no seed yet). If the cluster is paused, the first request returns `500 {"error":"internal_error"}`; retry after about 30 s (plan P-12). | Passed (2026-10-27): first requests returned `500 {"error":"internal_error"}` with `DatabaseResumingException` in the logs (cluster paused, as documented); after the resume `200`, `application/json`, `{"businesses":[]}` |
| `curl -i -H "Origin: https://example.com" "$API_URL/businesses"` | No `access-control-allow-origin` header (no browser origin is allowed until 002-T7 adds the CloudFront origin) | Passed (2026-10-27) |
| `aws logs describe-log-groups --log-group-name-prefix /aws/lambda/alameda-dev-api --query "logGroups[].{Name:logGroupName,Retention:retentionInDays}"` | One group `/aws/lambda/alameda-dev-api`, retention `30` | Passed (2026-10-27) |
| `aws lambda get-function-configuration --function-name alameda-dev-api --query "{Runtime:Runtime,Arch:Architectures,Memory:MemorySize,Timeout:Timeout,Vpc:VpcConfig.SubnetIds,Log:LoggingConfig.LogGroup,Env:keys(Environment.Variables)}"` | `nodejs24.x`, `arm64`, 256 MB, 10 s, no VPC subnets, log group `/aws/lambda/alameda-dev-api`, variables `DATABASE_NAME`, `DATA_API_CLUSTER_ARN`, `DATA_API_SECRET_ARN`, `NODE_OPTIONS` (`--enable-source-maps`) | Passed (2026-10-27) |
| Lambda errors are visible: `aws logs tail /aws/lambda/alameda-dev-api --since 1h` after a request | Request logs appear; a failed request logs `GET /businesses failed` with the error (NFR-5) | Passed (2026-10-27): `ERROR GET /businesses failed DatabaseResumingException: …` visible during the resume |

The role permissions are checked under Security checks (002-T6).

On 2026-12-19 the database moved to Neon and the function got 512 MB. The answers of a paused cluster, the `DATABASE_NAME` and `DATA_API_*` variables, and 256 MB in this table are history: "Neon in `dev`" has the current values.

### Seed data for `dev` (002-T5, spec AC-7.3; spec 001 AC-1.2, AC-2.3, FR-5, EC-4, EC-5, EC-6)

`backend/seeds/dev_businesses.sql` holds invented businesses with fixed ids. Each row covers a case:

| Row | Case |
|---|---|
| Lavandería Burbujas | Inactive, and the newest row: it must not appear (AC-1.2) |
| Uñas y Estilo Caro | Invalid number `0300 123`, returned as `null` (AC-2.3, EC-5) |
| Tutorías de Matemáticas | No number, returned as `null` |
| Distribuidora de Productos Naturales… | Very long name and location (EC-4) |
| Arepas La Mona, Café del Río, cafe del rio | Same `created_at`; the two cafés differ only in accents and case (EC-6) |
| Panadería Doña Rosa, Ferretería El Tornillo | Valid numbers with separators (`+57 300 123 4567`, `+57 (300) 555-0101`), returned as digits |
| Physical store `true` and `false` | Both store types present |

| Check | Expected | Result |
|---|---|---|
| `node backend/scripts/migrate.ts dev --seed` | Prints `No pending migrations` and `Seeded dev_businesses.sql` | Passed (2026-10-27) |
| `curl -s "$API_URL/businesses"` | 8 businesses (no Lavandería Burbujas), in this order: Ferretería El Tornillo, Arepas La Mona, cafe del rio, Café del Río, Uñas y Estilo Caro, Tutorías de Matemáticas, Panadería Doña Rosa, Distribuidora…; `whatsappNumber` is `null` for Uñas y Estilo Caro and Tutorías de Matemáticas | Passed (2026-10-27); separators removed (`573001234567`, `573005550101`) |
| Run the seed again, then the same `curl` | Identical response (the upsert is idempotent) | Passed (2026-10-27): byte-identical responses |

### Security checks (002-T6, spec AC-2.3, AC-3.1, AC-3.2, AC-3.3, NFR-2, completion criterion 4)

The "Least privilege", "Database private", and "Encryption" checks of plan section 8, run against `dev`. `ROLE`, `SG`, `VPC`, and `ENDPOINT` come from the commands in the first column; no values are written to the repository.

On 2026-12-19 the database moved to Neon. The statements on `rds-data` and `secretsmanager`, "Database private", and the three Aurora rows of "Encryption" are history: "Neon in `dev`" has the checks that replace them.

#### Least privilege (AC-2.3)

| Check | Expected | Result |
|---|---|---|
| `ROLE=$(aws lambda get-function-configuration --function-name alameda-dev-api --query Role --output text \| cut -d/ -f2)`, then `aws iam list-attached-role-policies --role-name "$ROLE"` and `aws iam list-role-policies --role-name "$ROLE"` | No managed policies; one inline policy, `api-access` | Passed (2026-10-28) |
| `aws iam get-role-policy --role-name "$ROLE" --policy-name api-access` | Exactly three statements: `logs:CreateLogStream` and `logs:PutLogEvents` on `/aws/lambda/alameda-dev-api`, `rds-data:ExecuteStatement` on the `alameda-dev-db` cluster ARN, `secretsmanager:GetSecretValue` on the stack's `SecretArn`. No `*` actions or resources | Passed (2026-10-28); the only wildcard is the `:*` log stream suffix of the log group ARN |
| `aws iam get-role --role-name "$ROLE" --query Role.AssumeRolePolicyDocument` | Only `lambda.amazonaws.com` can assume the role | Passed (2026-10-28) |
| `aws lambda get-function-configuration --function-name alameda-dev-api --query "keys(Environment.Variables)"` | Only ARNs, the database name, and `NODE_OPTIONS`; no password or secret value (NFR-2) | Passed (2026-10-28) |

#### Database private (AC-3.1, AC-3.2, completion criterion 4)

| Check | Expected | Result |
|---|---|---|
| `aws rds describe-db-instances --db-instance-identifier alameda-dev-db-writer --query "DBInstances[0].{Public:PubliclyAccessible,Vpc:DBSubnetGroup.VpcId}"` | Public `false` | Passed (2026-10-28) |
| `SG=$(aws rds describe-db-clusters --db-cluster-identifier alameda-dev-db --query "DBClusters[0].VpcSecurityGroups[0].VpcSecurityGroupId" --output text)`, then `aws ec2 describe-security-groups --group-ids "$SG" --query "SecurityGroups[0].IpPermissions"` | `[]` | Passed (2026-10-28) |
| With `VPC` from the first check: `aws ec2 describe-internet-gateways --filters Name=attachment.vpc-id,Values=$VPC`, `aws ec2 describe-nat-gateways --filter Name=vpc-id,Values=$VPC`, `aws ec2 describe-route-tables --filters Name=vpc-id,Values=$VPC` | No internet gateway, no NAT gateway; the only route is `10.0.0.0/16 local` | Passed (2026-10-28) |
| `ENDPOINT=$(aws rds describe-db-clusters --db-cluster-identifier alameda-dev-db --query "DBClusters[0].Endpoint" --output text)`, then `dig +short "$ENDPOINT"` and `nc -z -G 5 -w 5 "$ENDPOINT" 5432` | The name resolves to a private `10.0.x.x` address; the connection from the internet fails | Passed (2026-10-28) |

#### Encryption (AC-3.3)

| Check | Expected | Result |
|---|---|---|
| `aws rds describe-db-clusters --db-cluster-identifier alameda-dev-db --query "DBClusters[0].{Encrypted:StorageEncrypted,Kms:KmsKeyId}"` | `true`, with a KMS key | Passed (2026-10-28); default `aws/rds` key |
| `aws secretsmanager describe-secret --secret-id "$SECRET_ARN" --query "{Kms:KmsKeyId,Rotation:RotationEnabled}"` | Encrypted with KMS, rotation enabled (managed by Aurora). `KmsKeyId` is `null` when the default `aws/secretsmanager` key is used; Secrets Manager always encrypts | Passed (2026-10-28) |
| `curl -m 8 http://rds-data.us-east-1.amazonaws.com/Execute` and `curl -m 8 "http://<api host>/businesses"` | Both fail: the Data API and the HTTP API accept HTTPS only | Passed (2026-10-28): Data API over HTTP timed out, over HTTPS answered `403` (unsigned request); HTTP API over HTTP connection refused on port 80, over HTTPS `200` |

### Cloudflare Pages and CORS origin (002-T7, spec AC-1.3a, AC-2.4, AC-4.1, AC-4.2; plan P-7, P-14)

The frontend is a static site on Cloudflare Pages, one project per environment (`alameda-dev`, and `alamedapp` for `prod`). Nothing on AWS stores or serves it. The template parameter `FrontendOrigin` holds the project's URL (set in `samconfig.toml`), and the API CORS configuration allows only that origin. Cache headers (P-7): `frontend/public/_headers` gives files under `assets/` (hashed names from Vite) a one-year `immutable` cache; `index.html` keeps the Pages default `max-age=0, must-revalidate`, so a new deploy is visible on reload.

Set these variables first (stack outputs, no values are written to the repository):

```
output() { aws cloudformation describe-stacks --stack-name alameda-dev --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
FRONTEND_URL=$(output FrontendUrl); API_URL=$(output ApiUrl)
```

Until 002-T8 adds the deploy script, upload the frontend for the checks by hand from the repository root:

```
VITE_API_BASE_URL="$API_URL" pnpm --filter frontend build
pnpm dlx wrangler@4.151.1 pages deploy frontend/dist --project-name alameda-dev --branch main
```

`pages deploy` also prints a per-deployment URL such as `https://<hash>.alameda-dev.pages.dev`. Use `$FRONTEND_URL` instead: the API allows only that origin, so the per-deployment URL shows a CORS error by design.

| Check | Expected (`dev`) | Result |
|---|---|---|
| `curl -sI "${FRONTEND_URL/https/http}/"` | A `3xx` redirect with `location: https://…` (AC-4.2, plan R-8) | Passed (2026-11-02): `301` to `https://alameda-dev.pages.dev/` |
| `curl -s "$FRONTEND_URL/" \| grep -o '<title>.*</title>'` | `<title>Directorio de Alameda del Río</title>` (AC-4.1) | Passed (2026-11-02) |
| `curl -sI "$FRONTEND_URL/" \| grep -i cache-control` | `max-age=0, must-revalidate` (P-7) | Passed (2026-11-02) |
| `curl -sI "$FRONTEND_URL/assets/<file from frontend/dist/assets>" \| grep -i cache-control` | `max-age=31536000, immutable` (P-7) | Passed (2026-11-02) |
| `curl -si -H "Origin: $FRONTEND_URL" "$API_URL/businesses" \| grep -i access-control-allow-origin` | The header equals `$FRONTEND_URL` (AC-2.4) | Passed (2026-11-02) |
| `curl -si -H "Origin: https://example.com" "$API_URL/businesses" \| grep -i access-control` | No `access-control-*` header (EC-2) | Passed (2026-11-02) |
| Open `$FRONTEND_URL` in a browser | The list loads from the API with no CORS error in the console | Passed (2026-11-02) |

### Deploy script (002-T8, spec AC-4.4, AC-4.5, AC-5.3, AC-6.1, AC-6.2, EC-5; plan section 6)

`infra/deploy.sh <env>` runs, in this order: `sam build` and `sam deploy`, migrations, the frontend build with `VITE_API_BASE_URL` and `VITE_ASSISTANT_URL` from the stack outputs, and the Pages upload. It stops at the first error. It refuses to run when the working tree has uncommitted or untracked files, so what is deployed always matches a commit. `prod` asks you to type `prod` before anything changes.

| Check | Expected | Result |
|---|---|---|
| `infra/deploy.sh` and `infra/deploy.sh test` | Prints the usage line and exits non-zero; nothing runs | Passed (2026-11-02) |
| `touch deploy-check.tmp && infra/deploy.sh dev; rm deploy-check.tmp` | Refuses (uncommitted or untracked files) before any AWS or Cloudflare call | Passed (2026-11-02) |
| `infra/deploy.sh prod`, then type `no` | Prints that nothing was changed and exits non-zero before any AWS or Cloudflare call (AC-6.2) | Passed (2026-11-02) |
| `infra/deploy.sh dev` on a clean working tree | Runs every step without the pnpm build question, and ends by printing `https://alameda-dev.pages.dev` (AC-6.1) | Passed (2026-11-02) |
| After that run: `curl -s "$FRONTEND_URL/" \| grep -o 'assets/[^"]*'` compared with `ls frontend/dist/assets` | The live `index.html` loads the files of the build that was just uploaded (AC-4.4, AC-4.5, EC-5) | Passed (2026-11-02) |
| After that run: open `$FRONTEND_URL` in a browser | The list loads from the API with no CORS error | Passed (2026-11-02) |

### Performance and freshness (002-T9, spec NFR-1; spec 001 NFR-1, NFR-5)

Performance target (spec 001 NFR-1): on a typical mobile connection, the list is visible within about 3 seconds. Measured once in `dev`.

| Check | Expected | Result |
|---|---|---|
| `curl -s -o /dev/null -w "%{time_total}\n" "$API_URL/businesses"`, three times in a row | Warm API answers well under 3 s | Passed (2026-11-02): 0.43 to 0.52 s warm; the first call after deploy took 1.9 s (Lambda cold start) |
| Browser, private window, DevTools → Network → throttling **Fast 4G**, cache disabled, open `$FRONTEND_URL` | The list is visible within about 3 s (warm API) | Passed (2026-11-02): load in 2.5 s on Fast 4G |
| Same, after the `dev` database has been idle for more than one hour (auto-pause, plan P-1) | The first load shows the error screen (`DatabaseResumingException`, plan P-12, R-3); **Reintentar** after about 30 s shows the list. Accepted for `dev` only; `prod` never pauses | Passed (2026-11-03): the error screen appeared after about 10 s; one **Reintentar** showed the list 2 to 3 s later. The logs show four `DatabaseResumingException` failures between 15:48:41 and 15:48:50 UTC (no timeouts): the first request and the 2 automatic retries of spec 001 AC-6.1, each taking 2 to 3 s, then the first **Reintentar**; the list loaded about 11 s after the first request. Replaced on 2026-12-19: Neon resumes by itself, with no error screen ("Neon in `dev`") |
| Freshness: change one row in `backend/seeds/dev_businesses.sql`, run `node backend/scripts/migrate.ts dev --seed`, reload `$FRONTEND_URL`; then revert the file and run the seed again | The change appears on the next load with no deploy (spec 001 NFR-5); after the revert the original row is back | Passed (2026-11-02): "Panadería Doña Rosa (prueba T9)" appeared on reload; after the revert the API returns the original name |

### Neon in `dev` (move-database-to-neon, tasks 2.1 to 4.2)

#### Functions, permissions, and database (tasks 2.1, 3.2, and 4.2)

| Check | Expected (`dev`) | Result |
|---|---|---|
| `for name in api assistant; do aws lambda get-function-configuration --function-name "alameda-dev-$name" --query "{Memory:MemorySize,Vpc:VpcConfig.SubnetIds,Env:keys(Environment.Variables)}"; done` | Both: 512 MB, no VPC subnets, and `DATABASE_URL_PARAMETER`, `ANTHROPIC_API_KEY_PARAMETER`, and `NODE_OPTIONS`. The API function also has `ADMIN_KEY_PARAMETER`; the assistant, `VOYAGE_API_KEY_PARAMETER` and `FRONTEND_ORIGIN` | Passed (2026-12-19) |
| `for name in api assistant; do role=$(aws lambda get-function-configuration --function-name "alameda-dev-$name" --query Role --output text); aws iam get-role-policy --role-name "${role##*/}" --policy-name "$name-access" --query "PolicyDocument.Statement"; done` | Three statements each: write to its own log group; `ssm:GetParameter` on three `/alameda/dev/` parameters; and `kms:Decrypt` only through SSM and only for those three. They are `database-url` and `anthropic-api-key`, plus `admin-key` for the API function or `voyage-api-key` for the assistant | Passed (2026-12-19), with no managed policy on either role |
| `node backend/scripts/migrate.ts dev`, twice | The first run applies every migration, and the second prints `No pending migrations` | Passed (2026-12-19): 16 migrations applied on PostgreSQL 18.7 |
| A connection without TLS, and one with a wrong password | Neon refuses both | Passed (2026-12-19): `connection is insecure (try using sslmode=require)` and `password authentication failed` |
| Storage encrypted at rest | Stated in the [security overview of Neon](https://neon.com/docs/security/security-overview) | Checked in its documentation (2026-12-19): AES-256 |
| `aws rds describe-db-instances --db-instance-identifier alameda-dev-db-writer --query "DBInstances[0].PubliclyAccessible"` and `aws ec2 describe-security-groups --filters Name=tag:Name,Values=alameda-dev-db-sg --query "SecurityGroups[].IpPermissions"` | The retired cluster is still private: `false`, and `[[]]`, one group with no inbound rules | Passed (2026-12-19) |
| `aws cloudwatch get-metric-statistics --namespace AWS/RDS --metric-name ServerlessDatabaseCapacity --dimensions Name=DBClusterIdentifier,Value=alameda-dev-db --start-time "$(date -u -v-30M +%FT%TZ)" --end-time "$(date -u +%FT%TZ)" --period 600 --statistics Maximum --query "sort_by(Datapoints,&Timestamp)[-1].Maximum"` (macOS `date`) | `0.0`, the latest capacity, once an hour has passed since the last query to Aurora | Passed (2026-12-19): the last query was at about 18:35 UTC, and the capacity went from 1 to 0 at about 19:38 UTC |

#### Site and load times (tasks 3.3 and 3.4)

Checked on 2026-12-19, after the first deploy that reads Neon. The load times come from one run each, in headless Chrome with a 390 px wide screen, **Fast 4G** throttling, and the cache disabled.

| Check | Expected | Result |
|---|---|---|
| On `$FRONTEND_URL`: the list, a store page with a catalog, an opening hours edit, closed today on and off, a catalog draft, and an assistant question | Each one works, with no error | Passed (2026-12-19), checked by the owner |
| First load after 6.5 idle minutes: database scaled to zero, warm Lambda | No error screen, and the list visible in about 3 s | Passed (2026-12-19): visible in 2.2 s; the API answered `200` in 1.2 s |
| First load after 16 idle minutes: database scaled to zero, cold Lambda | No error screen, and the list visible in about 3 s, the target at that moment | **Over the target** (2026-12-19): no error screen, but visible in 4.0 s; the API answered `200` in 2.9 s. The Lambda took 0.7 s to start and 1.7 s to answer, against 0.8 s in the row above |
| The same with 512 MB for the API function instead of 256 MB (task 3.4), on the first visit after the deploy and 6.5 idle minutes | No error screen, and the list visible in about 4 s ("First visit after a quiet period") | Passed (2026-12-19): visible in 3.9 s, which the owner accepted for this case (design D-14); the API answered `200` in 2.6 s. The Lambda took 0.7 s to start, as before, and 1.3 s to answer instead of 1.7 s |
| Eight `curl "$API_URL/businesses"` at once, with the database awake, so that Lambda starts new instances | All answer `200`; a cold Lambda alone keeps the list at about 3 s | Passed (2026-12-19): six cold starts of 1.0 to 1.3 s in the Lambda, 0.8 s less than with a sleeping database. That puts the list at about 3.1 s, by estimate |
| Log entries of both functions since the deploy | No error, connection string, key, or detail of a row | Passed (2026-12-19): none. No query failed, so how a database error is logged is covered by the tests only |

In the three load checks, the start time that PostgreSQL reports (`pg_postmaster_start_time()`) was later than the start of the visit, so the database had been asleep.

### Production deploy (finish-mvp-rollout, task 1.1)

Checked on 2026-12-19, after the first `infra/deploy.sh prod`, with the commands of the sections above and `prod` in place of `dev`. The database was still empty.

| Check | Expected (`prod`) | Result |
|---|---|---|
| Resources of the stack `alameda-prod` | None of type `AWS::RDS::*`, `AWS::EC2::*`, or `AWS::SecretsManager::*` | Passed: only API Gateway, Lambda, IAM roles, and log groups |
| Functions and permissions, as in "Neon in `dev`" | The same as in `dev`, only with `/alameda/prod/` parameters; 5 runs reserved for the assistant | Passed |
| `node backend/scripts/migrate.ts prod`, after the deploy applied the migrations | `No pending migrations`, and no row in any business or catalog table | Passed, on PostgreSQL 18.7 |
| A connection without TLS, and one with a wrong password | Neon refuses both | Passed |
| `https://alamedapp.pages.dev`, and the same over HTTP | The title "Directorio de Alameda del Río"; HTTP redirects to HTTPS; the cache headers of 002-T7 | Passed |
| The published JavaScript | It has the two API addresses of `prod`, and none of `dev` | Passed |
| `GET /businesses` | `200 {"businesses":[]}` over HTTPS, and no answer over HTTP | Passed |
| Both APIs from `https://alameda-dev.pages.dev` and from `https://example.com` | Neither origin is allowed | Passed: the HTTP API sends no header, and the assistant's preflight always names `https://alamedapp.pages.dev`, so the browser blocks any other |
| The admin key of `dev` on `prod`, that of `prod` on `dev`, and no key | `401` in the three | Passed. The key of `prod` gets past the check on `prod` (`400` for an invalid body, which writes nothing) |
| `GET /photos/` followed by 64 zeros and `.jpg`, and `POST /photos` | `404` in both, with `PHOTOS` connected to `alameda-prod-photos` and no `ADMIN_KEY` in the Pages project | Passed |
| Log entries of both functions since the deploy | No error, connection string, or key | Passed. The assistant had no entries yet |

#### Business data in `prod` (task 2.1)

Checked on 2026-12-19, after the owner ran the import and the embeddings command. Counts only. The load times are one run each, measured as in "Site and load times" of `dev`.

| Check | Expected (`prod`) | Result |
|---|---|---|
| `GET /businesses` | The businesses of the approved file, in "Business order", with only the public fields and `hasCatalog` `false` in all | Passed: 52, with no seed row |
| Rows in the database | One import record, an embedding in each business, and no product or catalog | Passed: 1, 52, 0, and 0 |
| `?admin`: an opening hours edit by text, and its save | The API returns the new hours | Passed, done by the owner. It was the one edit of `dev` to repeat |
| Assistant: two questions with something to find, and one with nothing | A written answer, with business cards in the first two | Passed, the one timed in 3.0 s. See the note below |
| First load after 17 idle minutes: cold Lambda, and database scaled to zero | No error screen, and the list visible in about 4 s | Passed: visible in 3.3 s; the API answered `200` in 2.4 s |
| The same load again, with everything awake | The list visible in about 3 s | Passed: visible in 1.3 s; the API answered in 0.4 s |

The first Anthropic key of `prod` was accepted when it only listed the models, but every question got an error 400, which the log keeps without its message. The assistant showed its fallback, and the interpretation of opening hours was unavailable. The owner stored another key, of the same Anthropic organization as `dev`, and the next request worked with no deploy. So check a new key with a question to the assistant, not only by listing models.

### Opening hours editing (edit-opening-hours-with-natural-language, tasks 6.1 and 6.2)

First store the two `dev` parameters (One-time manual setup, "Secret parameters") and deploy `dev`. Then set these variables; the values stay in your shell and are never written to the repository:

```
API_URL=$(aws cloudformation describe-stacks --stack-name alameda-dev --query "Stacks[0].Outputs[?OutputKey=='ApiUrl'].OutputValue" --output text)
FRONTEND_URL=$(aws cloudformation describe-stacks --stack-name alameda-dev --query "Stacks[0].Outputs[?OutputKey=='FrontendUrl'].OutputValue" --output text)
ADMIN_KEY=$(aws ssm get-parameter --name /alameda/dev/admin-key --with-decryption --query Parameter.Value --output text)
BUSINESS_ID=$(node -e 'fetch(process.argv[1] + "/businesses").then((r) => r.json()).then((b) => console.log(b.businesses[0].id))' "$API_URL")
```

#### Routes (task 6.1, business-editing spec)

Each interpretation call with the right key is one model call, about US$0.0005. A save changes the `dev` row; `node backend/scripts/migrate.ts dev --seed` puts the seed hours back afterwards.

| Check | Expected | Result |
|---|---|---|
| `curl -i -X POST "$API_URL/businesses/$BUSINESS_ID/opening-hours/interpretation" -H "content-type: application/json" -d '{"request":"el sábado cerramos a las 2"}'` | `401 {"error":"unauthorized"}` (no key) | |
| The same with `-H "Authorization: Bearer wrong-key"` | `401 {"error":"unauthorized"}` | |
| The same with `-H "Authorization: Bearer $ADMIN_KEY"` | `200 {"understood":true,"openingHours":[...]}`; this also shows the Lambda reads both parameters | |
| The same with `-d '{"request":"hazme un poema"}'` | `200 {"understood":false}` | |
| The same with `-d '{"request":""}'` | `400 {"error":"invalid_request"}`, no model call | |
| `curl -i -X PUT "$API_URL/businesses/$BUSINESS_ID/opening-hours" -H "Authorization: Bearer $ADMIN_KEY" -H "content-type: application/json" -d '{"openingHours":[{"dayOfWeek":1,"opens":"08:00","closes":"12:00"}]}'` | `200 {"openingHours":[...]}`, and the next `curl -s "$API_URL/businesses"` shows that week for the business | |
| The same `PUT` with `-d '{"openingHours":[{"dayOfWeek":1,"opens":"12:00","closes":"08:00"}]}'` | `400 {"error":"invalid_opening_hours"}`, hours unchanged | |
| `curl -i -X OPTIONS "$API_URL/businesses/$BUSINESS_ID/opening-hours" -H "Origin: $FRONTEND_URL" -H "Access-Control-Request-Method: PUT" -H "Access-Control-Request-Headers: authorization,content-type"` | `access-control-allow-origin` is the frontend URL, and the allowed methods and headers include `PUT`, `authorization`, and `content-type` (design D-15) | |
| `aws logs tail /aws/lambda/alameda-dev-api --since 15m` | One JSON line per editing request with `route`, `outcome`, `latencyMs`, and, for interpretations, `promptVersion`, `stopReason`, and tokens; no `Authorization` header, no key, no request text (design D-12) | |

The browser checks of task 6.1 (`?admin`, the edit flow, the text box, and the animated border) are noted in the task itself.

#### Least privilege (task 6.2, design D-9)

```
ROLE_ARN=$(aws lambda get-function-configuration --function-name alameda-dev-api --query Role --output text)
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
SSM_KEY_ARN=$(aws kms describe-key --key-id alias/aws/ssm --query KeyMetadata.Arn --output text)
DEV_KEY_PARAMETER="arn:aws:ssm:us-east-1:$ACCOUNT:parameter/alameda/dev/admin-key"
```

| Check | Expected | Result |
|---|---|---|
| `aws iam get-role-policy --role-name "${ROLE_ARN##*/}" --policy-name api-access` | The three statements that "Neon in `dev`" lists for the API function, since 2026-12-19. Nothing else | Passed (2026-12-19) |
| `aws lambda get-function-configuration --function-name alameda-dev-api --query "Environment.Variables.[ADMIN_KEY_PARAMETER,ANTHROPIC_API_KEY_PARAMETER]"` | The two parameter names only, never a value | |
| `aws iam simulate-principal-policy --policy-source-arn "$ROLE_ARN" --action-names ssm:GetParameter --resource-arns "$DEV_KEY_PARAMETER" "arn:aws:ssm:us-east-1:$ACCOUNT:parameter/alameda/prod/admin-key" "arn:aws:ssm:us-east-1:$ACCOUNT:parameter/other" --query "EvaluationResults[].[EvalResourceName,EvalDecision]"` | `allowed` for the `dev` parameter; `implicitDeny` for the `prod` one and for any other parameter | |
| `aws iam simulate-principal-policy --policy-source-arn "$ROLE_ARN" --action-names kms:Decrypt --resource-arns "$SSM_KEY_ARN" --context-entries "ContextKeyName=kms:ViaService,ContextKeyValues=ssm.us-east-1.amazonaws.com,ContextKeyType=string" "ContextKeyName=kms:EncryptionContext:PARAMETER_ARN,ContextKeyValues=$DEV_KEY_PARAMETER,ContextKeyType=string" --query "EvaluationResults[].EvalDecision"` | `allowed` (SSM decrypting a `dev` parameter) | |
| The same without the `kms:ViaService` entry (KMS called directly) | `implicitDeny` | |
| The same with `kms:ViaService` but `PARAMETER_ARN` set to the `prod` admin key ARN | `implicitDeny` | |

### Imported businesses in `dev` (import-businesses, tasks 5.1 to 5.3)

Results are recorded with counts only, never business names or values (infrastructure spec, "Business data loading").

```
API_URL=$(aws cloudformation describe-stacks --stack-name alameda-dev --query "Stacks[0].Outputs[?OutputKey=='ApiUrl'].OutputValue" --output text)
FRONTEND_URL=$(aws cloudformation describe-stacks --stack-name alameda-dev --query "Stacks[0].Outputs[?OutputKey=='FrontendUrl'].OutputValue" --output text)
```

#### Deploy, migrations, and seed (task 5.1)

| Check | Expected | Result |
|---|---|---|
| `infra/deploy.sh dev` | Lambda updated, migrations `003` to `005` applied, frontend uploaded | Passed (2026-11-22) on the second run. The first run updated the Lambda, then stopped at the migrations on the paused cluster (`resuming after being auto-paused`), as documented |
| `node backend/scripts/migrate.ts dev --seed` | Applies `003_add_business_public_fields.sql`, `004_add_business_private_fields.sql`, `005_create_business_imports.sql`, then `Seeded dev_businesses.sql` | Passed (2026-11-22) |
| `curl -s "$API_URL/businesses"` | `200`; every business has exactly the eleven fields of "Business list API" | Passed (2026-11-22): 8 active seed businesses, eleven fields each; the inactive seed row is absent |
| The same response, private fields | No `googlePlaceId`, coordinates, source, score, dates, consent, notes, or imported hours | Passed (2026-11-22) |
| The same response, seed cases of task 2.3 | Row 1: `mapsUrl` `null` (another host), description trimmed. Row 5: `instagramUrl` `null` (another host). Row 6: a 300-character description. Row 8: the description with its markup as text. Other rows: the three fields `null` | Passed (2026-11-22) |
| `curl -s -o /dev/null -w "%{http_code}" "$FRONTEND_URL"`, and its JavaScript bundle | `200`, and the bundle contains "Ver en Google Maps" | Passed (2026-11-22) |

#### Import of the pipeline's file (task 5.2)

The file stays outside the repository: `node backend/scripts/import-businesses.ts dev <path-to>/businesses.json [--apply]`.

| Check | Expected | Result |
|---|---|---|
| Dry run | The counts match the file, nothing is written | Passed (2026-11-22): 52 businesses checked, plan `Added: 52`, all other groups 0 |
| `--apply` | The same plan, then `Applied to dev.` | Passed (2026-11-22) |
| `curl -s "$API_URL/businesses"` | `200`, the imported businesses plus the active seed rows, eleven fields each, no private field | Passed (2026-11-22): 60 businesses (52 imported, 8 seed). The counts of Maps links, websites, Instagram links, descriptions, and businesses without hours match the file plus the seed |
| A second `--apply` with the same file | Every business unchanged | Passed (2026-11-22): `Unchanged: 52`. It also reads the stored coordinates and scores back without error, so the Data API returns them as JSON numbers (design, "Documentation checked", task 4.3) |
| Hours of one imported business edited in admin mode, then a dry run | The business is listed under `Edited hours kept` | Passed (2026-11-22), checked by the owner. The owner then changed the hours back to the file's, and the next dry run showed `Edited hours kept: 0`, as "The edit matches the file" says |

#### Detail dialog and the owner's review (task 5.3)

| Check | Expected | Result |
|---|---|---|
| `$FRONTEND_URL` JavaScript bundle | Contains "Ver en Google Maps", "Ver más", "Ver menos", and the three-line limit | Passed (2026-11-23) |
| "Ver en Google Maps" on an imported business | Opens the business's listing in a new tab; the dialog stays open | Passed (2026-11-23), checked by the owner |
| A business with Instagram and a description | The "Instagram" row after "Página web"; the description between the badge and the rows | Passed (2026-11-23), checked by the owner |
| The seed business with a 300-character description, on a 320 px wide screen, not expanded | Three lines and "Ver más" below them; "Ubicación" and the WhatsApp area visible without scrolling (AC-8.5) | Passed (2026-11-23), checked by the owner |
| "Ver más" / "Ver menos" and every new link, with the keyboard | Each can be reached with Tab and activated with Enter; focus stays on the button after it toggles | Passed (2026-11-23), checked by the owner |
| Text contrast of the new texts | AA | Passed (2026-11-23), checked by the owner |
| The owner's review of the imported businesses in `dev` | The owner says in chat whether they can go to `prod` | Approved for `prod` (2026-11-23): the 52 businesses of the file with SHA-256 `937c0de2a11e10d4e36646a521928028aa34a88b9e6020721dd4225560e59930`. `prod` is loaded in `finish-mvp-rollout`, task 2.1 |

### Product photos in `dev` (add-product-photos)

#### Photo storage (task 1.1, infrastructure spec, "Photo storage" and "Least privilege and secrets")

| Check | Expected | Result |
|---|---|---|
| `pnpm dlx wrangler@4.151.1 r2 bucket list` | Lists `alameda-dev-photos` | Passed (2026-12-17): created on 2026-12-17 |
| `pnpm dlx wrangler@4.151.1 r2 bucket dev-url get alameda-dev-photos` | Public access through `r2.dev` is off | Passed (2026-12-17): "Public access via the r2.dev URL is disabled" |
| `pnpm dlx wrangler@4.151.1 r2 bucket domain list alameda-dev-photos` | No custom domain | Passed (2026-12-17): none connected |
| `alameda-dev` → **Settings** → **Bindings** (Production) | The R2 binding `PHOTOS` to `alameda-dev-photos` | Passed (2026-12-17), checked by the owner |
| `pnpm dlx wrangler@4.151.1 pages secret list --project-name alameda-dev` | `ADMIN_KEY` in the production environment, encrypted; only its name is shown | Passed (2026-12-17): "ADMIN_KEY: Value Encrypted" |

#### Photo serving (task 1.2, infrastructure spec, "Photo storage" and "Frontend hosting")

Checked on the deployment of commit `3f4a492` to `alameda-dev`, with one invented 800 × 800 px JPEG of 11,167 bytes (a flat colour square, no real photo) uploaded by hand with `pnpm dlx wrangler@4.151.1 r2 object put alameda-dev-photos/<name> --file <file> --content-type image/jpeg --remote`. Its name is `7164fcc33d879f1fb1750b05dee80bc402f69febaeee71b4dd24b01afa510271.jpg`.

| Check | Expected | Result |
|---|---|---|
| `pnpm dlx wrangler@4.151.1 pages functions build` from `frontend/`, with stdin from `/dev/null` as in `infra/deploy.sh` | Wrangler bundles the function through `pnpm dlx` (design risk) | Passed (2026-12-17): "Compiled Worker successfully"; the generated `_routes.json` includes only `/photos/*` |
| `curl -i "$FRONTEND_URL/photos/<name>"` | `200`, `Content-Type: image/jpeg`, `X-Content-Type-Options: nosniff`, `Cache-Control: public, max-age=604800, immutable`, and the uploaded bytes | Passed (2026-12-17): the bytes are identical to the file |
| `curl -i` for an unknown name of the right form, `/photos`, `/photos/`, `/photos/a/b`, and `/photos/x/<name>` | `404`, no body, `Cache-Control: no-store`, never the app's page | Passed (2026-12-17) |
| `curl -i "$FRONTEND_URL/store/x"` and `curl -i "$FRONTEND_URL/"` | `200` with the app's page | Passed (2026-12-17) |

#### Photo upload route (task 1.3, infrastructure spec, "Photo upload route")

Checked on the deployment of commit `3726c15` to `alameda-dev`, with a second invented 800 × 800 px JPEG of 11,117 bytes (a flat colour square). The admin key was read from SSM into a shell variable and passed to `curl` without being printed: `key=$(aws ssm get-parameter --name /alameda/dev/admin-key --with-decryption --query Parameter.Value --output text)`, then `unset key`.

| Check | Expected | Result |
|---|---|---|
| `pnpm dlx wrangler@4.151.1 pages functions build --cwd frontend` | `_routes.json` includes `/photos` and `/photos/*` only | Passed (2026-12-17) |
| `curl -X POST -H "Authorization: Bearer $key" --data-binary @<file> "$FRONTEND_URL/photos"` | `201` with `{ "photo": "<sha256>.jpg" }`, the SHA-256 of the file | Passed (2026-12-17): `a6fe9caf5cda9ee5a2ea7ed5a7c3e1d3f106e23a93c1c6fff136ae1672d79c6d.jpg` |
| The same bytes sent again | `201` with the same name | Passed (2026-12-17) |
| A PNG with the right key | `400` with `{ "error": "invalid_photo" }` | Passed (2026-12-17) |
| A wrong key, and no key | `401` with `{ "error": "unauthorized" }` | Passed (2026-12-17) |
| `curl -i "$FRONTEND_URL/photos/<name>"` for the stored name | `200`, `image/jpeg`, and the sent bytes | Passed (2026-12-17): the bytes are identical to the file |
| `GET /photos` | `404` from the catch-all of task 1.2, not the app's page | Passed (2026-12-17) |
| `POST /photos` on `wrangler pages dev` without `ADMIN_KEY`, as `prod` | `404` with no body | Passed (2026-12-17) |

#### Product photo route (task 2.4, business-catalog spec, "Product photo update" and "Content fingerprint")

Checked on the deployment of commit `4b7a37c` to `alameda-dev`, which also applied migrations `015` and `016`. The seed business Café del Río (`00000000-0000-4000-8000-000000000008`) got an invented catalog of three products: "Pan de bono" in "Panes", and two sizes of "Napoleón" in "Postres". The photo is the one stored in task 1.3. The admin key was handled as in task 1.3. The stored fingerprint was compared with one computed from the products by `findPublishedCatalog` and `contentFingerprint`, run from a file outside the repository.

| Check | Expected | Result |
|---|---|---|
| `import-catalog.ts dev <id> <file> --apply`, then publish the draft | `200`; the catalog has three products with no photo | Passed (2026-12-18) |
| `PUT /businesses/{id}/catalog/photo` with the two ids of "Napoleón" and the photo name | `200` with `{ currency, products }`; both sizes have the photo, "Pan de bono" has none, and no id, price, or text changed; `GET /businesses/{id}/catalog` shows the same | Passed (2026-12-18) |
| Stored fingerprint against the one computed from the products | Equal, and different from the one before the photo | Passed (2026-12-18) |
| A photo name of another form, an id that is not published, an unknown business, and no key | `400 invalid_photo`, `409 catalog_changed`, `404 not_found`, `401 unauthorized` | Passed (2026-12-18) |
| Import the file again, then give the photo to "Pan de bono" | The open draft's "Pan de bono" has the photo and its revision is 1 higher; publishing the old revision answers `409 draft_changed`, the new one `200`, and the published "Pan de bono" keeps the photo; the stored fingerprint equals the computed one | Passed (2026-12-18). The two "Napoleón" lost their photo on that publish, since the import does not keep photos until task 3.1 |
| CloudWatch Logs of `alameda-dev-api` for the requests above | One line per request with the route, outcome, and latency; the photo name appears in none | Passed (2026-12-18) |

### Store names in `dev` (add-store-slugs, task 4.1)

Checked on 2026-12-21 on the `dev` site, after the deploy of tasks 3.1 and 3.2, in a headless Chrome with a phone viewport (390 × 844) and a desktop one (1440 × 900). Delipostres Venecia - Alameda del Río got the store name `delipostres` with `set-store-name.ts`, typed as `Delipostres`, and keeps it. It has no WhatsApp number, so its page has no order controls ("No WhatsApp number"). The order checks used Carrot Cake & Coffee, a seed business with WhatsApp, which got `carrot.cake` with a direct `UPDATE` for the check only and lost it right after. Its place id, given by hand, is not in its `mapsUrl`, so it was missed then; the command can name it (see "Find the place id"). Its page clock was set to an opening hour, since a closed store adds nothing ("Store page while closed").

| Check (directory spec, "Store page address" and "Store page states") | Phone | Desktop |
|---|---|---|
| The tile links to `/store/delipostres`, and a click opens the page there, titled with the business | Passed | Passed |
| The tile of the business the assistant cites, asked for one of its products, links to `/store/delipostres` and opens it | Passed | Passed |
| `/store/{id}` of the business with a name opens the page and keeps its address | Passed | Passed |
| `/store/Delipostres` opens the same page | Passed | Passed |
| A unit added at `/store/{id}` shows at `/store/{name}` in the same tab, one added there shows back at `/store/{id}`, and both are kept under the business id, none under the name | Passed | Passed |
| `/store/nombre_que_no_existe` shows "No encontramos este negocio" | Passed | Passed |
| `/store/delipostres?admin` and `/store/{id}?admin` show the page in admin mode, with "Volver al directorio" to `/?admin` | Passed | Passed |

**First load (directory spec, "Store page accessibility", scenario "First load"; design D-5).** Each address opened directly in a new profile, with no cache, on Chrome's "Fast 4G" (165 ms latency, 9 Mbps down) and the phone viewport, three times each, alternating, with the API and the database awake. The time is when the business name became visible.

| Address | Page visible | Business list | Catalog |
|---|---|---|---|
| `/store/delipostres` | 1.60 to 2.35 s, median 1.76 s | 585 to 717 ms | 245 to 310 ms, after the list |
| `/store/{id}` | 1.31 to 1.58 s, median 1.54 s | 587 to 744 ms | 615 to 657 ms, at the same time as the list |

Both stay under the 3 s of the scenario. The address with a name waits for the list before it asks for the catalog, which costs about 0.2 s at the median, less than the 0.4 s the design expected, so its fallback D-5 (a) is not needed. A first load with a cold function and a sleeping database adds the wake-up measured for the directory in "Site and load times", as it does for any page.

### Store names in `prod` (add-store-slugs, task 4.2)

Deployed on 2026-12-21. Read from `prod` after the deploy, with no write:

| Check | Expected | Result |
|---|---|---|
| `schema_migrations` and the constraints of `businesses` | `017` applied, with the `UNIQUE` and the `CHECK` of design D-1 | Passed: applied at 17:16:33 UTC |
| `GET /businesses` | Every business has the fourteen fields, with `"storeName": null` | Passed: 53 businesses, 14 fields, no store name |
| The site | The same list and tiles as before; the store page link keeps the id | Passed: 53 tiles in "Todos los negocios", no error, the business with a catalog links to `/store/{id}` |
| Function logs from 17:10 UTC | No error | Passed: no `ERROR`, `does not exist`, or `internal_error` line |

**Order of the steps.** Task 4.2 asks for `migrate.ts prod` before `infra/deploy.sh prod`. The stack events and `schema_migrations` show that `017` was applied by the deploy's own migration step instead: the new functions were live at 17:16:24 UTC and the column existed at 17:16:33 UTC. During those 9 seconds, `GET /businesses` would have answered `500`. The logs show no request and no error in that window, so no visitor saw it. For the next migration that a new backend reads, run `node backend/scripts/migrate.ts prod` first and check that it prints `Applied <file>` before deploying.
