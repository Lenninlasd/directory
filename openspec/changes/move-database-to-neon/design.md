# Design: Move the database to Neon

## Context

See proposal.md for the motivation. What shapes the approach:

- All database access goes through `backend/src/db/dataApi.ts`. Repositories know only its `Execute` type (SQL with `:name` parameters, every value a string), so they do not know the provider.
- The routes run single statements. Only scripts (`migrate`, `import-businesses`, `import-catalog`, `promote-catalog`) use `inTransaction`, with code that runs between the statements.
- The SQL already casts dates, JSON, UUIDs, and prices to text, and counts to `integer`, so results do not depend on how a driver maps those types.
- Nothing is kept between Lambda invocations (AGENTS.md), and secrets are read from SSM on each request.
- The `dev` cluster has no network address. Its data can only be read through the Data API, which limits each response to 1 MB.

Checked on 2026-12-19:

| Item | Finding | Source |
|---|---|---|
| Neon extensions, PostgreSQL 18 | `vector` 0.8.7 and `unaccent` 1.1, the two that the migrations create | [Extensions](https://neon.com/docs/extensions/pg-extensions) |
| PostgreSQL versions on Neon | 14 to 19. New projects get 18 by default | [Version support](https://neon.com/docs/postgresql/postgres-version-support) |
| Neon plans | Free: 100 CU-hours per project each month, then suspended; 6-hour restore window. Launch: US$0.106 per CU-hour, US$0.35 per GB-month, restore window up to 7 days (1 day by default), no minimum | [Plans](https://neon.com/docs/introduction/plans), [Pricing](https://neon.com/pricing) |
| Scale to zero | After 5 minutes idle. Resumes typically within a few hundred milliseconds | [Connection latency](https://neon.com/docs/connect/connection-latency) |
| Pooled connections | PgBouncer in transaction mode, up to 10,000 clients, recommended for Lambda. No session state | [Connection pooling](https://neon.com/docs/connect/connection-pooling) |
| Collation | `C.UTF-8` by default | [Compatibility](https://neon.com/docs/reference/compatibility) |
| `pg` | 8.23.1, Node.js 16 or newer. The backend uses Node.js 24 | npm registry |
| SSM `GetParameter` | 40 requests per second for the account and Region by default | [Throughput](https://docs.aws.amazon.com/systems-manager/latest/userguide/parameter-store-throughput.html) |

## Goals / Non-Goals

**Goals:**

- Replace the connection and nothing above it: no repository, service, or route changes its behavior.
- Keep a way back in `dev`: its Aurora cluster stays.

**Non-Goals:**

- Deleting the Aurora cluster of `dev`, which is a later change.
- Tuning connections for high traffic. The directory has tens of businesses and few simultaneous visitors.

## Decisions

| # | Decision | Alternatives discarded and why |
|---|---|---|
| D-1 | Connect with `pg` 8.23.1, plus `@types/pg` because strict TypeScript refuses an untyped import. One code path serves single statements and transactions, for the Lambdas and the scripts, on any PostgreSQL provider. | (a) `@neondatabase/serverless` 1.2.2: one package with no dependencies, and HTTP queries that need no connection, but transactions with code between statements need its second mode over WebSockets, and it works only with Neon. (b) Neon's HTTP endpoint with `fetch` and no package: we would maintain a protocol. |
| D-2 | `backend/src/db/database.ts` replaces `dataApi.ts` and exports the same `Execute` and `inTransaction` shapes, as `Database`. Each `execute` outside a transaction opens a connection, runs one statement, and closes it. A transaction uses one connection. | (a) A connection or pool kept in a module variable: faster, but it breaks the rule against state between invocations, and a frozen Lambda leaves dead connections. (b) Changing repositories to a new interface: larger diff with no benefit. |
| D-3 | Parameters keep the `:name` form. A pure function, `toPositionalSql`, turns each one into `$n::text`, skipping string literals, comments, and `::` casts. The `::text` matches what the Data API did (every value was a string), so each statement keeps its types. A name without a value, or a value without a name, throws. | (a) Rewriting every statement with `$1`: about 50 edits where a wrong number is a silent error. (b) `$n` without a cast: PostgreSQL would infer types, which can differ from today. (c) Replacing with a plain pattern: it would change `'HH24:MI:SS.MS'`, which is in two queries. |
| D-4 | One SSM `SecureString` per environment, `/alameda/<env>/database-url`, with Neon's **pooled** connection string. The Lambdas get its name in `DATABASE_URL_PARAMETER` and read it with `readSecureParameter`. Scripts read it with the AWS CLI and the developer's credentials, as `embeddings.ts` reads the Voyage AI key. | (a) A second, direct string for migrations, as Neon suggests: ours run in one transaction each and use no session state, so the pooled one works. (b) Secrets Manager: US$0.40 a month per secret, for a rotation Neon does not offer there. (c) A Lambda environment variable: it would show the password in the console, and the infrastructure spec forbids it. |
| D-5 | The string uses `sslmode=verify-full`, and `database.ts` refuses any other value, so the server's certificate is always checked. | `sslmode=require` as Neon prints it: in PostgreSQL's own client it does not check the certificate, and `pg` has announced that it will adopt that meaning. |
| D-6 | Connections time out after 5 seconds, so a database that does not answer gives a clean `500` before the API function's 10-second timeout. No retries. | Retrying: a resume takes less than a second, and the connection waits for it. |
| D-7 | A failed query is rethrown as `DatabaseError` with PostgreSQL's message and error code only. `pg` errors also carry `detail`, which can quote a whole row, private fields included, and `console.error` would print it. | Rethrowing the `pg` error: it would put row values in CloudWatch. |
| D-8 | Two Neon projects in one organization, PostgreSQL 18 (Neon's default, revised 2026-12-19), `aws-us-east-1`, 0.25 to 1 CU, scale to zero after 5 minutes. Created by hand in the Neon console and documented, like the Cloudflare projects. The organization starts on the Free plan, with its 6-hour restore window, and moves to Launch in `finish-mvp-rollout`, before the first `prod` deploy. `prod` then gets a 7-day restore window. Changing the plan moves no data and changes no connection string. | (a) One project with two branches: environments would share a project, against "Environments". (b) Launch from the start: it pays for `dev` with no benefit while nobody visits `prod`. (c) Free for `prod` too: it can be suspended for the rest of a month, and it cannot restore 7 days, against "Database capacity and cost" and "Managed database". (d) A second organization, so `dev` stays free: two accounts to manage to save about US$2 a month. (e) Terraform or the Neon API: a new tool for two objects created once. (f) PostgreSQL 17, to match Aurora: the copy travels as JSON, so the versions need not match, and 18 is supported for longer. |
| D-9 | The application uses the project's owner role, as it uses the master user today. | A second role with fewer permissions: better isolation, but it needs grants in migrations and a second secret. It can be its own change. |
| D-10 | A temporary script, `backend/scripts/copy-aurora-to-neon.ts`, copies `dev` in one Neon transaction: each table read as JSON through the Data API and inserted with its ids, in foreign key order. Embeddings are left out, because they exceed the 1 MB limit, and recomputed with the embeddings command. It refuses a target that has rows, and prints counts only. The change deletes the script at the end, with `dataApi.ts`. | (a) `pg_dump`: the cluster has no network address. (b) Importing again from the files: it would give new ids and lose reviewed catalogs and hours edited in `dev`. |
| D-11 | The Aurora cluster of `dev`, its VPC, and its secret stay, unused (owner's choice, 2026-12-19). With no queries it pauses after an hour, as today. | Deleting it in this change: it cannot be undone, and the cluster is the way back if Neon disappoints. |
| D-12 | In the template, those resources and their two outputs get `Condition: IsDev`. The template is shared, so without it the first `prod` deploy would create the US$44 cluster that this change avoids. Their other properties stay as they are, so the `dev` deploy does not touch them. | (a) Leaving them unconditional: see the reason. (b) Taking them out of the template with a `Retain` policy: the cluster would live outside infrastructure as code, and someone would have to delete it by hand later. |
| D-13 | The API function gets 512 MB instead of 256 MB, like the assistant function (added 2026-12-19, after task 3.3). With a cold Lambda and a database at zero, the list took 4.0 s on Fast 4G, over the budget of about 3 s. Waking the database took about 0.6 s of it, and the cold start about 1.5 s. Lambda gives CPU in proportion to memory, and a cold first request spends its time loading code and opening two TLS connections. | (a) Accepting 4.0 s: the spec's "Performance budget" includes this case. (b) Provisioned concurrency: it is paid all month, for a visit that happens only after a quiet period. (c) Keeping the connection open between requests: it does not help a cold start, and the Lambda keeps no state (D-2). |
| D-14 | A first visit with both a cold Lambda and a sleeping database may take about 4 s, in the new scenario "First visit after a quiet period" (owner's choice, 2026-12-19). With 512 MB it took 3.9 s. Either one alone stays at about 3 s. Only the first visitor after a quiet period waits longer, and sees the loading state, not an error. | (a) More memory, and loading the Anthropic library only when it is used: about 0.3 s less together, by estimate, so still over 3 s. (b) Keeping the database or the Lambda awake: paid all month for that one visit. (c) Asking for the list before the JavaScript runs: 0.35 s less on every visit, but it is a change to the frontend, so it can be its own change. |

## Risks / Trade-offs

- **The database has a public address** → TLS with a checked certificate, a password generated by Neon, the string stored only in SSM, and each Lambda role limited to its own environment's parameter. Rotation steps are documented. An address filter is not possible, because a Lambda outside a VPC has no fixed address.
- **A leaked string gives full access to that environment** → The same power as today's master user, but usable from anywhere. Rotate at once and restart the compute, since a reset does not close open sessions.
- **Rotation has a short gap** → Between the reset in Neon and the new SSM value, new connections fail. It is a manual step that takes seconds.
- **Each statement now pays an SSM read and a connection** → Expected tens of milliseconds inside `us-east-1`. Task 3.3 measured it against the 3-second budget: it passes with a warm Lambda and fails with a cold one and a sleeping database. D-13 and D-14 are the answer.
- **SSM allows 40 reads per second** → `GET /businesses` now reads a parameter too. This is far above today's traffic. Higher throughput is an account setting with a charge.
- **`dev` can use up its 100 free CU-hours** → It stops until the next month, or until the organization moves to Launch. `dev` used 44.8 ACU-hours on Aurora in November 2026, with a pause after an hour instead of 5 minutes.
- **Someone forgets to move to Launch** → `finish-mvp-rollout` gets it as a step before the first `prod` deploy, with its own check.
- **Bots can keep `prod` awake** → At 0.25 CU all month it costs about US$19, still less than Aurora. The 1 CU maximum limits the worst month to about US$77.
- **A new provider holds private fields** → Same data as in AWS today, in the same Region, encrypted at rest by Neon.
- **The migrations were checked against PostgreSQL 17, and Neon runs 18** → They use common SQL and two extensions that Neon lists for 18. Task 2.1 runs all of them on Neon before anything uses it.
- **Collation changes to `C.UTF-8`** → The only text ordering in SQL is the tie between products of equal price in the assistant's search. "Business order" is computed in code.
- **The kept cluster goes stale** → Its data stops at the day of the copy. It is a way back for the code, not a backup.
- **The kept cluster still costs something** → Storage and one Secrets Manager secret, estimated at under US$1 a month, until the later change deletes it.
- **`pg` offers an optional native module** that esbuild may fail to resolve → Task 1.3 bundles both functions and marks `pg-native` as external if needed.

## Migration Plan

1. The owner creates the two Neon projects and stores the `dev` string. The `prod` string waits for `finish-mvp-rollout`.
2. Apply the migrations to Neon `dev`, copy the data, and recompute the embeddings. Aurora still serves the site. Make no admin edits in `dev` from the copy until step 3 ends.
3. Deploy the Lambdas with Neon to `dev` and check every route.
4. Remove the code of the Data API. The Aurora cluster of `dev` stays.

**Rollback.** Redeploy the last commit before step 3 to `dev`: its Lambdas go back to Aurora, with the data of the day of the copy. Edits made in Neon since then are not there. A mistake in the data itself is undone with Neon's restore window.
