# Tasks: Add optional store page names

Every task ends with lint, type check, the full test suite, and `pnpm spec:validate` passing.

## 1. Data and API

- [x] 1.1 The store name in the database (design D-1, D-2; business-catalog spec, "Store name").
  - Tests first: `backend/test/domain/storeName.test.ts` with every valid and invalid case of "Store name" and capital letters turned into small ones, and a migration test that checks `017` is the next file and holds the `UNIQUE` and the `CHECK`. They fail because neither exists.
  - Then `backend/src/domain/storeName.ts` (`toStoreName`) and `backend/migrations/017_add_business_store_name.sql`, with a comment that cites the PostgreSQL 18 documentation checked.
  - Verify: the tests pass. `node backend/scripts/migrate.ts dev` applies `017`, and a second run prints `No pending migrations`. In `dev`, an `UPDATE` of a seed row to `Coffe_Cake`, to `coffe-cake`, and to `coffe..cake` is refused by the database, run in a transaction that is rolled back.
- [x] 1.2 `storeName` in `GET /businesses` and in the cards (design D-3; directory spec, "Business list API"; directory-assistant spec, "Grounded citations").
  - Tests first: the repository reads `store_name`; the service returns it as `storeName`, and `null` when empty; the endpoint returns the fourteen fields; a card has `storeName`; an import of a known business keeps its store name (design D-7). They fail on the missing field.
  - Then the column in `BUSINESS_ROW_COLUMNS`, `BusinessRow`, `Business`, and the card fields.
  - Verify: the tests pass, and the existing tests of the exact fields are updated, not removed.

## 2. Command

- [ ] 2.1 `backend/scripts/set-store-name.ts` (design D-4; business-catalog spec, "Store name command").
  - Tests first, in `backend/test/scripts/setStoreName.test.ts`, with injected dependencies and no database: every scenario of "Store name command", including the dry run, setting, changing with the warning, removing, a name in use, the same name, a business without a catalog, each refused input, and the `prod` confirmation. Each one also checks that nothing but business names and store names is printed.
  - Then the script and its repository functions, with parameterized SQL.
  - Verify: the tests pass. In `dev`, a dry run and an apply on one business with a catalog, then `--remove`, and `GET /businesses` shows the name and then `null`.

## 3. Frontend

- [ ] 3.1 Links with the name (design D-6; directory spec, "Business tile" and "Store page address").
  - Tests first: a tile and a card of a business with `storeName` link to `/store/{name}`, with `?admin` in admin mode; without it, to `/store/{id}` as today. They fail because the link uses the id.
  - Then `storeName` in the `Business` and `AssistantCardData` types, and in `OpenBusinessControl`.
  - Verify: the tests pass.
- [ ] 3.2 The store page by name (design D-5; directory spec, "Store page address" and "Store page states").
  - Tests first, with a fresh `QueryClient` and a mocked API: `/store/{name}` shows the page of the business with that name and keeps its address, also when written with capital letters; the catalog is asked for by id only after the list arrives; `/store/{id}` of a business with a name still works; a name no business has, or a business without a catalog, shows the not-found message at once; the order is the same by either address; reloading by name works. They fail on the current route.
  - Then the route parameter `$address`, and the lookup in `StorePage`, with the catalog query and the order memory keyed by the business id.
  - Verify: the tests pass, and the existing store page tests pass unchanged, apart from the parameter name.

## 4. Release

- [ ] 4.1 `dev`: document and check (design risks).
  - In `infra/README.md`: the command, how to find a business's place id, and that a changed name breaks the links shared with it.
  - Deploy `dev`, give a name to one business with a catalog, and check on a phone and on a desktop: the tile and an assistant card open `/store/{name}`; the id address still works; an order is kept across both addresses; a wrong name shows "No encontramos este negocio"; `?admin` works on both addresses.
  - Measure the first load of `/store/{name}` on Fast 4G, opened directly, against "First load" of "Store page accessibility". If it is over about 3 s, stop and propose design D-5 (a).
  - Verify: results are recorded in `infra/README.md`.
- [ ] 4.2 `prod`: deploy, so the column exists there (infrastructure spec, "Database migrations").
  - The owner runs `node backend/scripts/migrate.ts prod` first, then `infra/deploy.sh prod`. The deploy updates the backend before it migrates, and the new backend reads `store_name`, so migrating first keeps `GET /businesses` working in between; the deployed backend ignores the new column. No name is given in `prod` until a catalog is promoted there.
  - Verify: `017` is applied before the stack update, the deploy's migration step prints `No pending migrations`, `GET /businesses` returns `"storeName": null` for every business, and the site shows the same list and the same tiles as before.
