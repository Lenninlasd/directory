# Design: Add optional store page names

## Context

- The store route is `/store/$businessId` (`frontend/src/navigation.ts`, `router.tsx`, TanStack Router 1.170). `StorePage` loads the business list and the catalog at the same time: the list from the cache of the directory, and the catalog with `GET /businesses/{id}/catalog`. `useCatalog` sends only a UUID (`isBusinessId`), and anything else is "not found" at once.
- The order kept in the tab is keyed by the business id (`orderStorageKey` in `useOrder.ts`).
- The tile builds its link in `OpenBusinessControl.tsx` with `business.id`. The assistant's cards become tiles with the same control, from `AssistantCardData`.
- The API reads businesses with the explicit column list `BUSINESS_ROW_COLUMNS` in `businessRepository.ts`, and the cards reuse it through `toBusiness` (`assistant/cards.ts`).
- The import of businesses updates an explicit list of columns on conflict (`importRepository.ts`), so a new column is never touched by it.
- Business ids differ between `dev` and `prod`. The Google place id is the one id a business has in both, which is why `promote-catalog.ts` takes it.
- The database is Neon PostgreSQL 18.7 in both environments.

## Goals / Non-Goals

**Goals:** a readable address for the stores the owner chooses, with every existing address still working, and no change for a business without a name.

**Non-Goals:** editing the name in the product, names made by the system, redirects between the two addresses, or keeping an old name alive. See the proposal, "Out of scope".

## Decisions

| # | Decision | Alternatives discarded and why |
|---|---|---|
| D-1 | Migration `017` adds `businesses.store_name TEXT NULL UNIQUE`, with a `CHECK` of the form of "Store name", the rules of an Instagram username in small letters: `store_name ~ '^[a-z0-9._]{1,30}$'`, and no period at the start, at the end, or next to another (`store_name !~ '^[.]|[.]$|[.][.]'`). A UUID always has hyphens, which a name never has, so the two can never be confused. A unique column accepts many `NULL` values by default ([PostgreSQL 18, Constraints](https://www.postgresql.org/docs/18/ddl-constraints.html), checked on 2026-12-20), so every business without a name fits. A nullable column with no default works with the deployed backend ("Database migrations"). | (a) A separate table of names: a join for one optional value. (b) Checking only in code: two businesses could get the same name in a race, and a hand edit could store any text. |
| D-2 | One pure function, `toStoreName` in `backend/src/domain/storeName.ts`: it turns the text into small letters and returns it when it meets the rules of the `CHECK`, or `null` when it does not. The command uses it before it reads the database, and its tests list the cases of "Store name". The frontend only turns the address into small letters before it looks for the name; a wrong name simply matches no business. | (a) Relying on the database error: the command could not say why the name was refused without printing a database message. (b) More of Instagram's rules, such as reserved words: Instagram does not publish them, and these are the rules it states when it refuses a name. |
| D-3 | The column is the field `storeName` of `GET /businesses` and of the cards, as stored. The `CHECK` guarantees its form, so the service adds no second check. | (a) A name such as `slug`: the word means nothing to the owner, and `storeName` says what it is for. (b) Leaving it out of the cards: a card of a business with a name would link to the id, and the two links of one store would differ. |
| D-4 | A new script, `backend/scripts/set-store-name.ts <env> <google-place-id> <name> [--apply]`, or `--remove` instead of the name. One environment per run, named by the place id, which is the same in both. `prod` asks to type `prod`, like the import and the promotion. It prints only business names and store names. It follows the structure of `promote-catalog.ts`: injected dependencies, a dry run, and one statement. | (a) An option of `import-catalog.ts`: it runs only in `dev`, so `prod` would need the promotion to carry the name, and changing a name later would need a new import. (b) The promotion copies the name: a renamed store with an unchanged catalog would be "already up to date", and the promotion spec would grow a second purpose. (c) A field in admin mode: an API route, its key check, and interface text, for something done a few times a year. (d) The business id: the owner would need a different id for `prod`. |
| D-5 | One route, `/store/$address`. When the address is a UUID, the page works as today, and the catalog loads at the same time as the list. Otherwise, the page waits for the list, finds the active business whose `storeName` is the address in small letters, and then loads its catalog by id. Both the catalog query and the order memory use the id, never the address, so the two addresses of one store share them. | (a) A catalog route that also takes a name: the catalog would load at the same time as the list when the address has a name, but the API would get a second way to name a business, with its own not-found and tests. The list is needed anyway for the page header. It stays the answer if task 4.1 shows the wait is too long. (b) Two routes, `/store/$id` and `/s/$name`: two shapes of address for one page. |
| D-6 | `OpenBusinessControl` links to `storeName ?? id`, which serves the tiles and the cards. The address with the id is not changed to the one with the name when it is opened. | Replacing the address in the browser: a person who shared `/store/{id}` would see the address change, and the history would get a second entry, or none, against "Leaving the store page". |
| D-7 | The import of businesses needs no code change, since it updates a fixed list of columns. A test of `importRepository` checks that a stored name survives an import of the same business. | Adding the name to the pipeline's file: names are chosen in the directory, not by the pipeline. |

## Risks / Trade-offs

- **A store opened by its name loads a little later** → The catalog waits for the list, about 0.4 s with everything awake, only when the page is opened directly by its name. From a tile the list is already loaded. Task 4.1 measures the first load against "Store page accessibility", scenario "First load", and D-5 (a) is the fallback.
- **A changed name breaks the links shared with it** → The command says so before it writes. The id address keeps working, and decision C of the proposal recommends it where a link must last.
- **A name that matches no business shows "No encontramos este negocio"** → The same message as a wrong id, with the link to the directory.
- **Typing errors in a name** → The dry run prints the name and the business before anything is written.
