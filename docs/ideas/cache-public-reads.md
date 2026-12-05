# Proposal: Cache public reads so the prod database can pause

> Status: idea captured from an explore session on 2026-12-03. Not approved. Specs, design, and tasks are not written yet, and the open questions below must be answered first.
> Parked in `docs/ideas/` so `pnpm spec:validate` checks only real changes. Propose it with `/opsx:propose cache-public-reads` once the open questions are answered.

## Why

The `infrastructure` spec keeps the `prod` Aurora Serverless v2 cluster at a minimum of 0.5 ACU so visitors never wait for a resume. At about US$0.12 per ACU-hour, that is roughly US$44 per month even with no visitors. For comparison, `dev` used 44.8 ACU-hours (about US$5.37) in November 2026 thanks to auto-pause. The directory is read far more than it is written, so most visits do not need a live database.

Now is the right time: `prod` does not exist yet (`finish-mvp-rollout` creates it), so doing this first means the always-on cost is never paid.

## What Changes

- Put a CloudFront distribution in front of the HTTP API of each environment. The frontend's `VITE_API_BASE_URL` points to it.
- Cache only the public reads, `GET /businesses` and `GET /businesses/{id}/catalog`, with `Cache-Control` set by the backend: `max-age` (hours, not seconds), `stale-while-revalidate`, and `stale-if-error`. When the database is paused, the Lambda fails fast with `DatabaseResumingException`, CloudFront serves the last good copy, and that same request starts the resume.
- Never cache the admin routes, including `GET /businesses/{id}/catalog/draft`, which is a `GET` with an `Authorization` header.
- Let `prod` scale to zero like `dev`, with a short `SecondsUntilAutoPause` (for example 300 s) so each wake-up costs about US$0.005 instead of about US$0.06.
- Likely: invalidate the cached reads after an admin write, then warm the cache with one `GET` while the database is awake, so the cache is never left empty.
- Possibly: a longer frontend retry, as a fallback when no cached copy exists.

Out of scope: a custom domain name, changing the database engine or provider, Cloudflare in front of the API, and cost budgets or billing alarms. This change adds **"Caching of API responses"**, an item listed under "Deliberate exclusions" in the `infrastructure` spec, so that row must be removed in a `MODIFIED` delta.

## Open questions

1. **Freshness after an admin edit.** Must the public see an edit at once (invalidation on write, which needs `cloudfront:CreateInvalidation` on the Lambda role), or is a delay up to `max-age` acceptable (no invalidation, simpler)? Recommendation: invalidate and warm.
2. **Admin read-your-writes.** `useOpeningHoursMutations` refetches `GET /businesses` after a save. Without invalidation, the admin would see the old hours from the cache.
3. **Values.** `max-age`, `stale-if-error` window, `SecondsUntilAutoPause` for `prod`, and whether to use Origin Shield (one central cache in `us-east-1`).
4. **Cache key and CORS.** `Origin` must be part of the cache key, or a response cached without `access-control-allow-origin` breaks browsers.
5. **Error caching.** CloudFront caches `5xx` for about 10 s by default; set the error caching TTL to 0.
6. **Eviction.** CloudFront may evict rarely requested objects before they expire, and then a visitor meets the paused database. How much of a risk is that at our traffic, and is the frontend retry enough as a fallback?
7. **Catalogs.** Each catalog is a separate cache entry, filled only after someone requests it. The frontend does not request catalogs yet, so today one entry (`GET /businesses`) covers the whole public page.
8. **Verification.** Check CloudFront support for `stale-while-revalidate` and `stale-if-error`, and the Aurora `SecondsUntilAutoPause` minimum, against the official AWS documentation in the design.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `infrastructure`: "Database capacity and cost" (`prod` may scale to zero; visitors are served from the cache instead of a database that is always awake), "Deliberate exclusions" (remove "Caching of API responses"), "Backend deployment" (CloudFront in front of the API), and possibly "Least privilege and secrets" (invalidation permission).
- `directory`: possibly "Business list API" (response cache headers), to confirm when the specs are written.

## Impact

- **Infrastructure:** a CloudFront distribution and cache policies per environment in `infra/template.yaml`; `prod` `MinCapacity` 0 and `SecondsUntilAutoPause`.
- **Backend:** `Cache-Control` headers on the public routes; possibly the invalidation call and its IAM permission.
- **Frontend:** the API base URL changes; possibly a longer retry.
- **Cost:** `prod` database from about US$44 per month to an estimated US$1 to US$6 per month; CloudFront within its free tier at this traffic.
- **Sequencing:** should land before `finish-mvp-rollout` creates `prod`.
