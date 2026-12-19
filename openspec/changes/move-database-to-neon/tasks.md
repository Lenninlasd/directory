# Tasks: Move the database to Neon

Every task that changes code ends with `pnpm -r lint`, `pnpm -r typecheck`, `pnpm -r test`, and `pnpm spec:validate` passing. `D-x` ids refer to design.md. Never paste a connection string in the chat, a file, or a test.

## 1. Connection

- [x] 1.1 Owner: create a Neon organization on the Free plan and its projects `alameda-dev` and `alameda-prod` with the settings of D-8, and store the pooled string of `dev`, with `sslmode=verify-full`, in `/alameda/dev/database-url`. Agent: write these steps, the rotation steps, and how and when to move to the Launch plan in `infra/README.md`. Verify: the parameter exists as a `SecureString` (`aws ssm describe-parameters`, which shows no value), and a person can follow the documented steps.
- [x] 1.2 Update `docs/constitution.md` (principles 1 and 5) and `AGENTS.md` (overview and architecture rules) to Neon PostgreSQL, and delete `docs/ideas/cache-public-reads.md`. Verify: `grep -rni aurora AGENTS.md docs` finds only `docs/dependencies.md`, which tasks 1.3 and 4.1 update.
- [x] 1.3 Install `pg` and `@types/pg`, and record them and Neon in `docs/dependencies.md` with the date. Add `toPositionalSql` (D-3). Tests first: a repeated name, several names, a `::` cast, the literal `'HH24:MI:SS.MS'`, names inside comments, no parameters, a name without a value, and a value without a name. Verify: the tests pass, and the esbuild options of `backend/Makefile` bundle a file that imports `pg`.
- [x] 1.4 Add `backend/src/db/database.ts` (D-2, D-5, D-6, D-7) beside `dataApi.ts`. Tests first, with a fake client: one statement opens and closes a connection, also when the query fails; a transaction commits, or rolls back and rethrows; a string without `sslmode=verify-full` is refused without quoting it; and the rethrown error has the message and code but no `detail`. Verify: the tests pass, and a one-off `SELECT version()` against Neon `dev` answers PostgreSQL 18.

## 2. Scripts and data of `dev`

- [x] 2.1 Move `migrate.ts` to the connection string, read with the AWS CLI (D-4). Tests first: the parameter name of each environment, and an error that names the parameter and never its value. Verify: `node backend/scripts/migrate.ts dev` applies the 16 migrations to Neon, and a second run says `No pending migrations`.
- [x] 2.2 Move `import-businesses`, `import-catalog`, `promote-catalog`, `embeddings`, and `assistantLocal` to the same connection. Update their tests first. Update the commands and error notes of `infra/README.md`, including the resume errors that no longer happen. Verify: the dry runs of `import-businesses` and `embeddings` for `dev` read Neon, which is still empty.
- [x] 2.3 Add the temporary `backend/scripts/copy-aurora-to-neon.ts` (D-10). Tests first, with fake databases: the order of the tables, ids kept, embedding columns left out, a target with rows refused, and output with counts only. Verify: after the owner approves the run, the row count of each table is the same in both databases, and an `import-businesses` dry run with the last file gives the same plan as it gave against Aurora. Result (2026-12-19): 61 businesses, 2 business imports, 7 catalog imports, 873 catalog import items, and 433 products, with the same content in both databases, and the same import plan (52 unchanged).
- [x] 2.4 Run `node backend/scripts/embeddings.ts dev --apply`. Verify: the number of rows with an embedding matches the command's output, and `assistantLocal` answers a question with business cards. Record counts only. Result (2026-12-19): 61 businesses and 433 products with an embedding, as the command said. The assistant answered one question with 2 cards.

## 3. Lambdas on Neon

- [x] 3.1 Switch `lambda.ts` and `assistant.ts` to `database.ts`, with the string from `DATABASE_URL_PARAMETER`. Update the handler tests first: the string is read on each request, and a missing parameter gives `internal_error`. Verify: the full test suite passes.
- [x] 3.2 In `infra/template.yaml`, add `DATABASE_URL_PARAMETER` to both functions and the parameter to both roles, for `ssm:GetParameter` and `kms:Decrypt`. Remove the `rds-data` and `secretsmanager` permissions and the Data API variables. Give `Condition: IsDev` to every `AWS::RDS` and `AWS::EC2` resource and to the outputs `ClusterArn` and `SecretArn` (D-12), and change nothing else in them. Verify: `sam validate --lint` passes; the `dev` change set adds, changes, and removes no `AWS::RDS` or `AWS::EC2` resource; and after the owner deploys `dev`, each role has exactly the permissions of "Least privilege and secrets". Result (2026-12-19): deployed to `dev`. Both roles have only the permissions of the spec, no `AWS::RDS` or `AWS::EC2` resource changed, and `GET /businesses` returns the 60 active businesses from Neon.
- [ ] 3.3 Check `dev` by hand and record the results in `infra/README.md`: the list, a store page with a catalog, an hours edit, closed today, a catalog draft, and an assistant question. Run one after 5 idle minutes, and measure the first load with a cold Lambda and a database scaled to zero. Verify: no errors, the list is visible in about 3 seconds, and no log entry holds a row's detail or a connection string.
- [ ] 3.4 In `infra/template.yaml`, raise the memory of the API function from 256 MB to 512 MB (D-13), and update the diagram in `infra/README.md`. Verify: `sam validate --lint` passes; and after the owner deploys `dev`, the first load with a cold Lambda and a database scaled to zero is measured again, recorded in `infra/README.md`, and shows the list in about 3 seconds. Task 3.3 is done when this measurement passes.

## 4. Clean up, keeping the Aurora cluster of `dev`

- [ ] 4.1 After the owner accepts task 3.3, delete `dataApi.ts`, `copy-aurora-to-neon.ts`, and their tests, and remove `@aws-sdk/client-rds-data` from the backend and from `docs/dependencies.md`. Move what is still used, such as `requireVariable`. Correct comments that describe the Data API as current. Verify: `grep -rni "data api\|rds-data" backend/src backend/scripts backend/test` finds nothing, and the full test suite passes.
- [ ] 4.2 Update the diagrams, permissions, rollback, and verification sections of `infra/README.md`. Say that the Aurora cluster of `dev` is kept, unused, and how to go back to it. Keep the dated Aurora results as history, marked as replaced. Verify: every command in the updated sections runs as written against `dev`, and an hour after the last query to Aurora, its `ServerlessDatabaseCapacity` metric is 0.

## Workflow follow-up

- Archive this change when the owner says so, after every task is done.
- The Purpose of the infrastructure spec says "a database that is never public". A delta cannot change a Purpose, so the owner approves that one direct edit in the archive commit.
- Deleting the Aurora cluster of `dev`, its VPC, and its secret is a later change, proposed when the owner asks. It also removes "Retired Aurora cluster" from the infrastructure spec.
- Then merge `main` into `finish-mvp-rollout` and run `/opsx:update` on it (proposal, "Impact"). Moving the Neon organization to Launch becomes one of its steps, before the first `prod` deploy.
