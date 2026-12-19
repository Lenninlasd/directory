# Proposal: Move the database to Neon

## Why

The `prod` database is planned as an Aurora Serverless v2 cluster that never pauses, at about US$44 a month even with no visitors. Neon is managed PostgreSQL that stops its compute when nobody uses it and resumes in well under a second, so the directory can pay only for use. `prod` does not exist yet (`finish-mvp-rollout`), so moving now avoids both that cost and a later migration of live data.

## What Changes

- **BREAKING (infrastructure):** the database of each environment becomes a Neon project, `alameda-dev` and `alameda-prod`, with PostgreSQL 18 in AWS `us-east-1`. Nothing uses the Aurora cluster of `dev` any more, but it is kept, paused, until a later change removes it. `prod` never gets one.
- The backend and the scripts connect with a connection string over TLS, instead of the RDS Data API. The string is a new encrypted SSM parameter per environment, `/alameda/<env>/database-url`.
- Both databases scale to zero when idle, `prod` included.
- The data of `dev` is copied to Neon, so business ids, reviewed catalogs, and hours edited in admin mode are kept.
- The API function gets 512 MB of memory instead of 256 MB, so that the first load after a quiet period is faster, and about 4 seconds are accepted for that load instead of 3 (added 2026-12-19, designs D-13 and D-14).
- `docs/constitution.md` (principles 1 and 5), `AGENTS.md`, and `docs/dependencies.md` name Neon PostgreSQL instead of Aurora PostgreSQL.

**Security trade-off.** Today the database has no address on the internet, its password is rotated by AWS, and the application never reads it. After this change the database has a public address, protected by TLS and a long generated password that the application reads, and that a person rotates.

**Out of scope:**

- Deleting the Aurora cluster of `dev` and its VPC (owner's choice, 2026-12-19). It is its own later change.
- Creating the `prod` stack and loading its data. That stays in `finish-mvp-rollout`, which waits for this change (see "Impact").
- Any change to the API, the directory, the SQL queries, or the migrations already written.
- Automatic password rotation, a separate database role with fewer permissions, and caching of API responses.

No item listed under "Deliberate exclusions" is added. One row of that table is reworded, because it names the Data API, and two new exclusions are added.

## Owner decisions

The approval of this change includes these answers. Each one can be changed first with `/opsx:update`.

| # | Question | Proposed answer |
|---|---|---|
| A | Which Neon plan? | **Free now, and Launch before the first `prod` deploy** (revised 2026-12-19). Free costs nothing and gives each project 100 CU-hours a month, about 400 hours awake, which is enough for `dev`. It is not enough for `prod`: it suspends a project that uses them up until the next month, and it can restore only the last 6 hours. Launch has no monthly minimum and no free allowance. The estimate for `prod` is about US$5 a month awake 6 hours a day, and about US$19 if it never sleeps. The plan belongs to the Neon organization, so from then on `dev` pays for its use too, about US$1.60 a month awake 2 hours a day. |
| B | May `pg` and `@types/pg` be added? | **Yes.** `pg` is the standard PostgreSQL driver for Node.js, and it replaces `@aws-sdk/client-rds-data`. The alternatives are in design D-1. |
| C | Neon, or the parked idea `docs/ideas/cache-public-reads.md`? | **Neon.** That idea keeps Aurora private and estimates US$1 to US$6 a month, but it adds CloudFront, cache invalidation, and eight open questions, and a visitor who misses the cache still waits about 30 seconds. If keeping the database off the internet matters more, choose that idea and drop this change. |

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `infrastructure`: "Environments", "Infrastructure as code", "Least privilege and secrets", "Private database" (removed, replaced by the new "Managed database"), "Database capacity and cost", "Database migrations", and "Deliberate exclusions". The new "Retired Aurora cluster" covers what stays in `dev`.
- `business-import`: "Import command" connects with the connection string instead of the Data API.
- `business-catalog`: "Catalog import command", for the same reason.

## Impact

- **Backend:** `backend/src/db/`, the two Lambda handlers, and the scripts that open the database: `migrate`, `import-businesses`, `import-catalog`, `promote-catalog`, `embeddings`, and `assistantLocal`. Repositories keep their SQL.
- **Infrastructure:** in `infra/template.yaml`, both Lambda roles change, and Aurora and its VPC become resources of `dev` only. The paused cluster still costs its storage and its secret, estimated at under US$1 a month.
- **Dependencies:** adds `pg` and `@types/pg`, removes `@aws-sdk/client-rds-data`.
- **External services:** a Neon account on the Free plan. It needs a payment method only when it moves to Launch, in `finish-mvp-rollout`. Neon stores all the business data, private fields included.
- **Documentation:** `infra/README.md`, `AGENTS.md`, `docs/constitution.md`, `docs/dependencies.md`. `docs/ideas/cache-public-reads.md` is deleted, since its reason is gone.
- **`finish-mvp-rollout`:** paused until this change is archived. Its tasks then need `/opsx:update` on their own branch: before the first deploy, move the Neon organization to Launch, set the 7-day restore window of `prod`, and store its connection string; drop the checks on Aurora (deletion protection, no network access), and check that the `prod` stack has no Aurora cluster.
