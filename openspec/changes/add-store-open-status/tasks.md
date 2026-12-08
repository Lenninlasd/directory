# Tasks: Open and closed stores

These tasks start only after the owner approves the whole change in chat and the approval is recorded in `.openspec.yaml`. They build on `main` and need no other open change.

**How to work each task:**

- Write the tests first, and confirm they fail for the right reason before writing the code.
- A task that adds or changes behavior ends with `pnpm -r lint`, `pnpm -r typecheck`, `pnpm -r test`, and `pnpm spec:validate` passing. Then the agent stops and reports, and the human commits.
- No test calls the real API or a real database. Backend services are tested with injected functions, as `openingHoursService.test.ts` does; frontend tests use a fresh `QueryClient` and a mocked API module.
- Tests that depend on the time fix it with `vi.useFakeTimers()` and `vi.setSystemTime()` at an instant given in UTC, such as `2026-12-07T14:00:00Z` (Monday 09:00 in Colombia), never at a local time, so they pass in any time zone. At least one test runs with `process.env.TZ` set to another zone, such as `Asia/Tokyo`.

## 1. Backend

- [x] 1.1 Add migration `backend/migrations/010_add_business_closed_on.sql`, and read the column in the list: `closed_on::text` in `businessRepository.ts`, `closedOn` in `BusinessRow` and `Business`, validated in `businessService.ts` (directory spec, "Business list API"; design D-1, D-2).
  - Before writing the migration, check `ALTER TABLE … ADD COLUMN … DATE NULL` against the Aurora PostgreSQL documentation for the cluster's engine version, and note the version in the commit report. The runner allows one statement per file (`runMigrations.test.ts`).
  - Tests first:
    - `backend/test/repositories/businessRepository.test.ts`: the SQL selects `closed_on`, and a record with a non-string value in it is refused like any other column;
    - `backend/test/services/businessService.test.ts`: a valid `YYYY-MM-DD` date is passed through; `null`, a malformed date, and an impossible one such as `2026-02-30` give `null`;
    - `backend/test/handlers/lambda.test.ts`, "GET /businesses handler": each business has exactly the thirteen fields, with `closedOn` `null` in the example.
  - Verify: the tests pass, and the migration is one statement adding one nullable column.

- [x] 1.2 Add `DIRECTORY_TIME_ZONE` and `dateInTimeZone(now, timeZone)` in `backend/src/domain/timeZone.ts`, `closedTodayService.ts`, `closedTodayHandlers.ts`, the route in `app.ts` and `lambda.ts`, and its `HttpApi` event in `infra/template.yaml` (business-editing spec, "Closed today update"; infrastructure spec, "Backend deployment"; design D-3, D-4, D-11).
  - Tests first:
    - `backend/test/domain/timeZone.test.ts`: with `America/Bogota`, `2026-12-07T02:30:00Z` gives `2026-12-06` and `2026-12-07T05:00:00Z` gives `2026-12-07`; with `Asia/Tokyo`, `2026-12-07T15:30:00Z` gives `2026-12-08`, so the parameter is used; the result does not depend on `process.env.TZ`; `DIRECTORY_TIME_ZONE` is `America/Bogota`;
    - `backend/test/services/closedTodayService.test.ts`: `true` writes today's date in `DIRECTORY_TIME_ZONE` and `false` writes `NULL`, with a fixed `now`; an inactive or unknown business gives `not_found` and writes nothing;
    - `backend/test/app.closedToday.test.ts`: `200` with `{ "closedOn": … }` for each valid body; `400 invalid_closed_today` for a non-JSON body, a missing `closedToday`, `"true"`, `1`, `null`, and an extra field; `401` without a key or with a wrong one; `404` for an unknown id and a non-UUID; the log line has the route template and the outcome, and no key or body text.
  - Verify: the tests pass; `sam validate --lint` passes for `infra/template.yaml`; the route table of the infrastructure spec matches the template's events.

## 2. Frontend status logic

- [x] 2.1 Add `closedOn` to `Business` in `frontend/src/api/businesses.ts` and the test fixtures, add `DIRECTORY_TIME_ZONE` and `clockAt(date, timeZone)` in `frontend/src/clock.ts`, and add `openStatus` and `openStatusText` in `frontend/src/features/store/openStatus.ts`, with their texts in `strings.ts` (directory spec, "Store open status"; design D-5, D-11).
  - Tests first:
    - `frontend/test/clock.test.ts`: `clockAt` with `America/Bogota` gives the date, day of the week (1 to 7, Monday 1), and minutes in Colombia for instants around midnight UTC, the same under `TZ=Asia/Tokyo`; with `Asia/Tokyo` as the zone it gives Tokyo's values, so the parameter is used; `DIRECTORY_TIME_ZONE` is `America/Bogota`;
    - `frontend/test/features/store/openStatus.test.ts`, `openStatus` and `openStatusText`: every row of the table of "Store open status", a range's opening minute included and its closing minute excluded, a `closedOn` of another date ignored, a store outside its hours closed whatever `closedOn` says, no hours and no closing giving `none`, and no hours closed today giving "Cerrado hoy" with no next opening.
  - Verify: the tests pass; neither `clock.ts` nor `openStatus.ts` imports React, and `America/Bogota` appears only in `DIRECTORY_TIME_ZONE`.

- [x] 2.2 Add `useClock(timeZone)` in `frontend/src/useClock.ts`, and make `todayHours` take the clock and `closedOn` (directory spec, "Store page business summary"; design D-6, D-7, D-11).
  - Tests first:
    - `frontend/test/useClock.test.tsx`: with fake timers, a component re-renders when the minute changes in the given zone and not between, and the interval is cleared on unmount;
    - `frontend/test/features/store/todayHours.test.ts`: the existing cases, now given a clock in place of a `Date`; "Hoy · Cerrado" when `closedOn` is today, and the usual hours when it is another day; the device's own day no longer matters.
  - Verify: the tests pass, and only the fixtures of the existing `todayHours` tests change.

## 3. The store page

- [x] 3.1 Show the status in the summary with `OpenStatusBadge`, add the `--color-open` token, and pass the clock and status from `StorePage` (directory spec, "Store open status" and "Store page business summary"; design D-7, D-10).
  - Tests first, in `frontend/test/features/store/StorePage.test.tsx`: at a fixed instant the summary shows the status line of the table and "Hoy · …" of Colombia's day; a business without hours shows no status; a business closed today shows "Cerrado hoy · abre …" and "Hoy · Cerrado", also above the category list; moving the fake clock past a closing time changes the status within one minute; the dot is hidden from assistive technology.
  - Verify: the tests pass, and every existing store page test passes with a fixed clock where it reads the hours of today.

- [x] 3.2 Stop adding and sending while closed: `canOrder` in `StorePage`, `aria-disabled` "+" in `QuantityControl`, and the notice and disabled send button in `OrderPanel` (directory spec, "Store page while closed"; design D-8).
  - Tests first, in `frontend/test/features/store/StorePage.test.tsx` and `OrderPanel.test.tsx`: while closed, activating any "+" adds nothing and it keeps its name; an existing order keeps its lines and its "−", remove, and "Vaciar" work; "Enviar pedido por WhatsApp" is not a link and does nothing, under "La tienda está cerrada. Podrás enviar tu pedido cuando abra."; the bar at the bottom still opens the panel; a "+" that has the focus keeps it when the clock moves into a closed range; moving into an open range enables everything within one minute; a business without hours orders as before.
  - Verify: the tests pass, and every existing quantity and order test passes.

## 4. The directory

- [x] 4.1 Show the status on catalog tiles, inside the "Catálogo" pill, with one clock in `Directory` (directory spec, "Business tile" and "Store open status"; design D-7, D-10).
  - Tests first:
    - `frontend/test/features/businesses/BusinessTile.test.tsx`: a catalog tile shows "Abierto" or "Cerrado" with the status given, and nothing when the status is `none`; a tile without a catalog never shows a status; a closed tile still links to its store page; admin mode shows it too;
    - `frontend/test/features/businesses/Directory.test.tsx`: at a fixed instant, a catalog business with hours shows its status, and it changes when the fake clock passes its closing time.
  - Verify: the tests pass, and every existing tile and directory test passes.

- [x] 4.2 Show the status on tiles without a catalog, in a light pill of its own at the top right, where a catalog tile has its "Catálogo" pill (directory spec, "Business tile" and "Store open status"; design D-10, D-12).
  - Tests first:
    - `frontend/test/features/businesses/BusinessTile.test.tsx`: a tile without a catalog shows "Abierto" or "Cerrado" with its hidden dot in a pill of its own, with no "Catálogo" label, and nothing when the status is `none`; it still opens the dialog; admin mode shows it too. This replaces the test "a tile without a catalog never shows a status", since the revised spec asks the opposite;
    - `frontend/test/features/businesses/Directory.test.tsx`: at a fixed instant, a business without a catalog shows its status, and it changes when the fake clock passes its closing time.
  - Verify: the tests pass, and every other existing tile and directory test passes unchanged.

- [ ] 4.3 Show the status line in the "Horario" row of `BusinessDetailDialog`, with a `dialog` variant of `OpenStatusBadge` and the status computed from the clock the dialog already gets (directory spec, "Detail dialog hours and website rows" and "Store open status"; design D-7, D-10).
  - Tests first, in `frontend/test/features/businesses/BusinessDetailDialog.test.tsx`, at a fixed instant: a business with hours shows the line of the table of "Store open status" first in the "Horario" row, above the hours, with its dot hidden from assistive technology; in admin mode the line comes after "Editar con IA"; a business closed today shows "Cerrado hoy · abre …"; a business without hours shows no line, in admin mode and outside it; moving the fake clock past a closing time changes the line within one minute.
  - Verify: the tests pass, and every existing dialog, switch, and hours editor test passes.

## 5. The admin control

- [x] 5.1 Add `saveClosedToday` in `frontend/src/api/closedToday.ts`, `useSaveClosedToday` in `features/businesses/useClosedTodayMutation.ts`, `ClosedTodaySwitch.tsx`, and show it in `BusinessDetailDialog` in admin mode for a business with a catalog, with the clock from `Directory` and its texts in `strings.ts` (business-editing spec, "Closed today control"; design D-9).
  - Tests first:
    - `frontend/test/api/closedToday.test.ts`: the `PUT` URL, the `Authorization` header, the body for `true` and `false`, and an error with the status for a non-`200` answer;
    - `frontend/test/features/businesses/useClosedTodayMutation.test.tsx`: a success reloads the list and the mutation stays pending until it is loaded;
    - `frontend/test/features/businesses/ClosedTodaySwitch.test.tsx`: it is a switch named "Recibir pedidos hoy", described by "Según el horario" when on and "Cerrada por hoy" when off; on when `closedOn` is `null` or another day, off when it is today; turning it off with a key sends `true`, shows off at once with "Guardando…", ignores clicks and keeps the focus while pending, then shows "Estado actualizado"; turning it on sends `false` the same way; Space and Enter turn it; with no key the key dialog opens, the switch keeps its position, and the change is sent after "Continuar", or nothing is sent after closing it; a `401` forgets the key, puts the switch back, shows "Clave incorrecta", and resends; another failure puts the switch back and shows "No pudimos cambiar el estado. Inténtalo de nuevo.";
    - `frontend/test/features/businesses/BusinessDetailDialog.test.tsx`: in admin mode a business with a catalog shows the switch under "Horario", and one without a catalog shows none; outside admin mode no switch.
  - Verify: the tests pass, and every existing dialog and hours editor test passes.

## 6. Check in `dev`

- [x] 6.1 Deploy to `dev` with `infra/deploy.sh dev` and check by hand on an iPhone with Safari and Chrome, on Android with Chrome, and on desktop:
  - migration `010` is applied and `GET /businesses` returns `closedOn` `null` for every business;
  - a catalog business with hours shows the status of its hours on its tile and store page; a device set to another time zone shows the same;
  - in admin mode, turning "Recibir pedidos hoy" off in the detail dialog closes the store at once: tile and page show "Cerrado"/"Cerrado hoy · abre …", "+" does nothing, an order already built is kept, and "Enviar pedido por WhatsApp" is disabled under the notice; turning it on returns to the hours; the switch works with VoiceOver and TalkBack;
  - a page left open across a closing time changes within one minute;
  - the next day in Colombia, the closing of the day before no longer applies, with no action;
  - a business without hours orders as before.
  - Verify: the results are written under "Check in dev" in `design.md`, with any problem fixed in the task it belongs to before this one is ticked.

- [ ] 6.2 Deploy to `dev` again with `infra/deploy.sh dev` and check by hand, on a phone and on desktop:
  - a tile without a catalog shows its status in its own pill, and the pill and the store type badge fit on a tile at 320 px;
  - the detail dialog of a business without a catalog shows the status line above its hours, and in admin mode below "Editar con IA";
  - a dialog left open across a closing time changes within one minute;
  - VoiceOver and TalkBack read the status text, without the dot.
  - Verify: the results are added under "Check in dev" in `design.md`, with any problem fixed in the task it belongs to before this one is ticked.

## Workflow follow-up

- When the owner says so, archive with `pnpm exec openspec archive add-store-open-status --yes`, run `pnpm spec:validate`, and commit it as `[add-store-open-status] Archive change`, the last commit of the pull request.
- `docs/ideas/cache-public-reads.md`: when that change is proposed, turning the switch must invalidate the cached list, like an hours save (design, "Risks / Trade-offs").
- "Abrir hoy" outside the hours, or "abre solo cuando se activa", if businesses that sell on unpredictable days need it (proposal, "Out of scope").
- `edit-hours-on-store-page`: whichever of the two changes is archived second rebases its "Business tile" delta on the other's; if that is `edit-hours-on-store-page`, it also moves `ClosedTodaySwitch` into `BusinessInfoDialog` (design, "Risks / Trade-offs").
- Stock, "Agotado", and drops remain the next step of the store, in their own change (business-catalog spec, "Deliberate exclusions").
