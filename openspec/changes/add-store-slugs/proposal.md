# Proposal: Add optional store page names

## Why

A store page lives at `/store/{id}`, an address nobody can read, remember, or type, such as `/store/0b9f6c1e-6d0a-4c43-9f43-3a6c1d2e8a10`. Store owners and the team will share these links on WhatsApp and Instagram. The owner wants to give a store a name of its own, such as `alamedapp.pages.dev/store/coffe_cake`, when it is worth it, often the same as its Instagram username, and keep the current address otherwise.

## What Changes

- A business can have a **store name**, with the rules of an Instagram username, such as `coffe_cake` or `coffe.cake`. It is optional, and no business has one until a person gives it.
- A business with a store name has its store page at `/store/{name}`. The tiles and the assistant's cards link there.
- `/store/{id}` keeps working for every business, with or without a name, so the links already shared never break.
- A new command sets, changes, or removes the store name of one business in one environment. The business is named by its Google place id, as in the promotion command, so the same command serves `dev` and `prod`.
- `GET /businesses` and the assistant's cards get a new field, `storeName`, which is `null` for a business without one.
- An import of businesses keeps the store names, since they are not part of the pipeline's file.

**Out of scope:**

- Choosing or changing the name in admin mode, or from the catalog import. The command is the only way.
- Names made from the business name by the system. The person writes each one.
- Moving a visitor from `/store/{id}` to `/store/{name}`. Both show the same page and keep their address.
- Keeping an old name working after it is changed or removed.
- Names for businesses without a catalog, which still open in a dialog.
- Search or category in the address, which stay excluded.

**Deliberate exclusions.** "Readable addresses (slugs)" is listed in the exclusions of the directory spec. This change removes it from that row and keeps the rest of the row.

## Owner decisions

The approval of this change includes these answers. Each one can be changed first with `/opsx:update`.

| # | Question | Proposed answer |
|---|---|---|
| A | How is a name given? | **With its own command**, `node backend/scripts/set-store-name.ts <env> <google-place-id> <name>`, with `--remove` to take it away. It runs in `dev` and in `prod` separately, so a name can be given before or after the catalog is promoted. The alternatives are in design D-4. |
| B | Which names are valid? | **The rules of an Instagram username** (owner's choice): 1 to 30 characters, each a letter without an accent, a digit, a period, or an underscore, with no period at the start or the end and no two periods together, as in `coffe_cake`, `coffe.cake`, or `pan2`. Capital letters count as small ones, as on Instagram: the name is stored in small letters, and `/store/Coffe_Cake` opens the same page. A hyphen is not allowed, as on Instagram, so a name can never look like a business id. Each name is unique in its environment. |
| C | What happens to the old address when a name changes? | **It stops working**, and shows "No encontramos este negocio". `/store/{id}` keeps working, so it is the address to use where a link must last. |

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `directory`: "Business list API" (the `storeName` field), "Store page address" (the address with a name), "Store page states" (when a name is not found), and "Deliberate exclusions" (slugs leave the table).
- `directory-assistant`: "Grounded citations", whose cards carry `storeName`.
- `business-catalog`: the new "Store name command".
- `business-import`: "Matching stored businesses", which keeps the store name.

## Impact

- **Database:** migration `017`, a nullable `store_name` column on `businesses`, unique, with the form of decision B, in small letters, checked by the database too. No data changes.
- **Backend:** the business repository and service, the assistant's cards, and the new script `backend/scripts/set-store-name.ts`. The catalog routes keep taking the business id.
- **Frontend:** the store route reads an id or a name, in any case of letters, the tiles and cards link with the name, and the store page finds the business by its name in the list it already loads.
- **Documentation:** `infra/README.md`, with the command and how to find a place id.
- **Dependencies:** none.
- **Environments:** deploy to `dev`, then to `prod`, where the migration adds the column.
