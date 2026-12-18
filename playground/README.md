# Playground

A sandbox for exploring UI designs for the Alameda directory. It is committed and shared, but it is not part of the product: the SDD workflow does not apply here (`docs/constitution.md`, principle 2), and it is never deployed.

## Run it

It is its own pnpm project, separate from the repository workspace.

1. Create `playground/.env.development.local` (uncommitted) with the `dev` API origin:

   ```
   DEV_API_URL=<dev API origin>
   ```

   To use the assistant too, add `DEV_ASSISTANT_URL`, as in the frontend.

2. Install and start:

   ```sh
   cd playground
   pnpm install
   pnpm dev
   ```

3. Open http://localhost:5174. It is the frontend, with the same addresses (`/`, `/store/<id>`), plus the experiments in progress. The earlier mock-ups are at http://localhost:5174/mockups.html: pick a view from the menu (☰). The menu's "Datos de ejemplo" switch adds made-up businesses, photos, websites, and hours.

Before pushing, run `pnpm typecheck`. There is no lint, test, or build script.

## The copy of the frontend

- `src/app/` is a copy of `frontend/src/` without `main.tsx` and `vite-env.d.ts`. Experiments edit it in place, so this command, run from `playground/`, shows what the experiments change:

  ```sh
  diff -r ../frontend/src src/app
  ```

- `src/sandbox/` holds what only the playground has. To bring the copy up to date, copy `frontend/src/` again and reapply that difference.
- Stores with a catalog get the number of `VITE_ORDER_WHATSAPP` (see "Store mock-up"), or an invalid one without it, so their order controls show and no real business receives an order. This is the change in `src/app/api/businesses.ts`.
- Admin mode (`/?admin`) writes to the real `dev` API, as in the frontend.

### Experiment: product photos

The store page shows a photo at the left of each product, and the "Fotos" switch turns them off to compare. They are stock photos chosen by the product's name (`src/sandbox/productPhotos.ts`), with their credits in `public/product-photos/CREDITS.md`. A product with no match shows its initial. A click on a photo opens a dialog with the photo in large, the product's text, and its quantity controls.

With `?admin` in the address, a square with no photo adds one, and the camera over a photo, in the list and in the dialog, replaces it. The photo itself still opens the dialog. The browser crops it to a square and reduces it to 800 × 800 (`src/app/features/store/preparePhoto.ts`). Here it stays in the browser tab (`src/sandbox/uploadedPhotos.ts`): nothing is uploaded, and no admin key is asked for. To start from a catalog with no photos, turn "Fotos" off.

## Working on it

- Never import from `frontend/` or `backend/`. For the mock-ups, `src/api`, `src/features`, `strings.ts`, and `queryClient.ts` are copies from `frontend/src/` and may drift.
- Keep `package.json` identical to the frontend's dependencies. Never add a package only for the playground.
- Open changes in their own pull request, titled `[playground] <Short title>`.
- A design reaches the product only through an OpenSpec change in `openspec/changes/`, which can reference files here.

Rules for AI agents are in `AGENTS.md`.

## Store mock-up

The "Tienda" view explores the store of `docs/ideas/prompt-first-store.md`: an owner reviews an imported menu, the public catalog, and changes by message. It has no backend and no AI, and does not need the `dev` API. Edits are kept in the browser.

- All of it lives in `src/store/` and `src/views/StoreView.tsx`. `src/store/types.ts` is the contract of the future API, and `src/store/api.ts` is the only file that knows the data is simulated.
- The catalog shows the business like the directory's dialog, with the fields of `GET /businesses`. That data is always invented (`src/store/data/businessProfiles.ts`), also for real menus, since the store does not read the directory.
- It comes with one invented menu. Real ones are exported from the `catalog-lab` project to `src/store/data.local/`, which git ignores: this repository is public and the menus belong to their owners. From `catalog-lab`:

  ```sh
  uv run python scripts/export_front.py runs/<date> --out <this folder>/src/store/data.local
  ```

- To try it on a phone in the same Wi-Fi: `pnpm dev --host`. Everyone in that network can then see the menus.
- Orders go to an invalid WhatsApp number. To receive them, add `VITE_ORDER_WHATSAPP=<phone number or username>` to `.env.development.local`, never to committed code. Restart `pnpm dev` after changing it.

## Add a mock-up view

Create a component in `src/views/` that receives `{ businesses }` and register it in `src/views/index.ts`. The first view in the list is the default. `standalone: true` is for a view that does not use the businesses.
