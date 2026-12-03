# Playground

A sandbox for exploring UI designs for the Alameda directory. It is committed and shared, but it is not part of the product: the SDD workflow does not apply here (`docs/constitution.md`, principle 2), and it is never deployed.

## Run it

It is its own pnpm project, separate from the repository workspace.

1. Create `playground/.env.development.local` (uncommitted) with the `dev` API origin:

   ```
   DEV_API_URL=<dev API origin>
   ```

2. Install and start:

   ```sh
   cd playground
   pnpm install
   pnpm dev
   ```

3. Open http://localhost:5174 and pick a view from the menu (☰). The menu's "Datos de ejemplo" switch adds made-up businesses, photos, websites, and hours.

Before pushing, run `pnpm typecheck`. There is no lint, test, or build script.

## Working on it

- Never import from `frontend/` or `backend/`. `src/api`, `src/features`, `strings.ts`, and `queryClient.ts` are copies from `frontend/src/` and may drift.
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

## Add a view

Create a component in `src/views/` that receives `{ businesses }` and register it in `src/views/index.ts`. The first view in the list is the default. `standalone: true` is for a view that does not use the businesses.
