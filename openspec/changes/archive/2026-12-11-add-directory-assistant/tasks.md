# Tasks: Directory assistant

These tasks start only after the owner approves the whole change in chat and the approval is recorded in `.openspec.yaml`. They build on `main`.

**How to work each task:**

- Write the tests first, and confirm they fail for the right reason before writing the code.
- A task that adds or changes behavior ends with `pnpm -r lint`, `pnpm -r typecheck`, `pnpm -r test`, and `pnpm spec:validate` passing. Then the agent stops and reports, and the human commits.
- No test calls Voyage AI, Anthropic, AWS, or a database. Backend services get injected functions, as `openingHoursService.test.ts` does; repositories are tested by the SQL and parameters they send, as `catalogRepository.test.ts` does; frontend tests use a fresh `QueryClient` and a mocked API module.
- Tests that depend on the time fix it with `vi.useFakeTimers()` and `vi.setSystemTime()` at an instant in UTC, such as `2026-12-07T17:30:00Z` (Monday 12:30 in Colombia).
- No committed file holds a real business, product, question, or key. The eval's directory is invented.
- A new package or service is recorded in `docs/dependencies.md` in the task that first uses it.
- A task with "Try it" also ends with the owner running it. The agent's report explains the path function by function, in the order they run.

**How the tasks are ordered** (owner decision of 2026-12-10): groups 1 and 2 built the pieces. Each task of group 3 adds one step to the same run, which the owner can follow from the question to the answer before the next task starts. "Not yet" says what a task leaves out. The frontend comes before the infrastructure, so it is first seen in a browser against the local server. Task 6.1 is done before group 5 (owner decision of 2026-12-11), so the owner can choose the model before anything is deployed. Nothing is deployed before task 6.3, so no visitor meets an incomplete run.

## 1. Semantic search

- [x] 1.1 Add migrations `011_create_vector_extension.sql`, `012_create_unaccent_extension.sql`, `013_add_business_embedding.sql`, and `014_add_product_embedding.sql` (semantic-search spec, "Stored embeddings"; infrastructure spec, "Catalog storage"; design D-1).
  - Before writing them, check `CREATE EXTENSION vector` and `unaccent` and `ADD COLUMN … vector(1024) NULL` against the Aurora PostgreSQL documentation for 17.11, and note the versions in the comment of each file, as `010` does.
  - Tests first: `backend/test/migrations/runMigrations.test.ts` already refuses a file with more than one statement; add a case that the four new files are applied in order after `010`.
  - Record pgvector 0.8.2 and `unaccent` 1.1 under "Tools and services outside the lockfile" in `docs/dependencies.md`.
  - Verify: the tests pass, and each file is one statement that adds nothing but nullable columns or an extension.

- [x] 1.2 Add `embeddingText.ts` and `searchSettings.ts` in `backend/src/search/`, and `voyageClient.ts` over `fetch` (semantic-search spec, "Embedded text"; design D-2, D-6, D-8).
  - Tests first:
    - `backend/test/search/embeddingText.test.ts`: the business and product texts of the spec's scenarios; empty fields skipped; no location summary, price, currency, or private field ever in the text; the field list is the same one the word search uses (an exported constant read by task 1.3);
    - `backend/test/search/voyageClient.test.ts`, with a fake `fetch`: the URL, the `Authorization` header, `model: 'voyage-4'`, `output_dimension: 1024`, `input_type` `query` or `document`; embeddings returned in `index` order; a non-`200` answer throws an error that names the status and holds no response body and no key; a request over 3 seconds is aborted.
  - Record Voyage AI (`voyage-4`, called with `fetch`, no SDK, training not opted out) in `docs/dependencies.md`.
  - Verify: the tests pass.

- [x] 1.3 Add `hybridSearchRepository.ts` with one statement per target, businesses and products (semantic-search spec, "Hybrid search", "Missing or outdated embeddings"; directory-assistant spec, "Tool search_businesses", "Tool search_products"; design D-3, D-4, D-5, D-17).
  - Tests first, in `backend/test/repositories/hybridSearchRepository.test.ts`, with a fake `execute`:
    - the embedding is sent as a `[…]` text parameter with numbers rounded to 6 decimals and cast in SQL, and no column `embedding` is selected;
    - only rows with the current `embedding_model` are ranked by meaning, with `:minSimilarity`; the word ranking reads the fields of task 1.2 through `unaccent` and the `spanish` configuration, and builds an OR query with `tsvector_to_array` and `to_tsquery('simple', …)`;
    - only active businesses, and only products of active businesses, are read;
    - the businesses statement takes an optional category compared as "Category filter" does, and no limit beyond 50 per ranking;
    - the products statement with `order` `price` leaves out products with no price and orders `COP` first, then by price;
    - the question's text reaches the SQL only as a parameter.
  - Verify: the tests pass.

- [x] 1.4 Add `embeddingRepository.ts` and the command `backend/scripts/embeddings.ts <dev|prod> [--apply]`, and document it in `infra/README.md` with the Voyage AI key's `put-parameter` command (semantic-search spec, "Embeddings command", "Embeddings stay in the database"; infrastructure spec, "Infrastructure as code"; design D-7).
  - Tests first, in `backend/test/scripts/embeddings.test.ts`, with injected stack settings, key reader, embedder, and database:
    - a dry run prints how many businesses and products it would embed, calls no embedder, and writes nothing;
    - `--apply` embeds in batches of at most 128 texts with `input_type` `document` and writes one `UPDATE` per row with the model name;
    - a wrong environment prints the usage and exits non-zero, reading nothing;
    - an embedder failure stops with a non-zero code, and nothing printed holds the key, a text, or an embedding.
  - Document in `infra/README.md`: storing `/alameda/{env}/voyage-api-key`, and running the command after every business import, catalog publication, or promotion in that environment.
  - Verify: the tests pass; after `infra/deploy.sh dev` applies the migrations, `node backend/scripts/embeddings.ts dev` prints the counts, `--apply` fills every row, and a `SELECT count(*) … WHERE embedding IS NOT NULL` through the Data API matches. This is also the first check of how the Data API passes a `vector` (proposal, "Still to check during implementation"); if `CAST(:embedding AS vector)` fails, fix it here before going on.

## 2. The assistant's building blocks

- [x] 2.1 Copy the open status into the backend: `clockAt` in `backend/src/domain/timeZone.ts`, and `backend/src/domain/openStatus.ts` without the Spanish texts (directory spec, "Store open status"; design D-18).
  - Tests first: `backend/test/domain/timeZone.test.ts` gains the `clockAt` cases of `frontend/test/clock.test.ts`; `backend/test/domain/openStatus.test.ts` covers every row of the table of "Store open status" as kinds and times, a range's opening minute included and its closing minute excluded, a `closedOn` of another day ignored, no hours giving `none`, and no hours closed today giving `closedToday` with no next opening.
  - Verify: the tests pass, and the frontend's `openStatus` tests pass unchanged.

- [x] 2.2 Add `references.ts` and `citationFilter.ts` in `backend/src/assistant/` (directory-assistant spec, "References", "Grounded citations"; design D-14).
  - Tests first:
    - `backend/test/assistant/references.test.ts`: businesses get `B1`, `B2`… and products `P1`, `P2`… in order of first appearance; the same id keeps its reference; a product reference knows its business; an unknown reference resolves to nothing;
    - `backend/test/assistant/citationFilter.test.ts`: "Pizza Nostra [B2] vende pizza hawaiana [P5]." comes out as "Pizza Nostra vende pizza hawaiana." whether the markers arrive whole or split in any place across deltas; a `[` that is not a marker is released within 6 characters; citations are collected in order, without repeats; a product citation counts for its business.
  - Verify: the tests pass.

- [x] 2.3 Add `zod` to the backend, and the three tools in `assistantTools.ts`, with their repository functions (directory-assistant spec, "Assistant tools", "Tool search_businesses", "Tool search_products", "Tool get_business"; design D-12, D-17).
  - Run `pnpm --filter backend add zod@^4.6.7` and record `zod` in `docs/dependencies.md` (owner decision of 2026-12-06).
  - Tests first:
    - `backend/test/assistant/assistantTools.test.ts`: each tool's JSON Schema has `additionalProperties: false`, the required fields only, and no `minLength`, `maxLength`, `minimum`, or `maximum`; the tools are always listed in the same order; an input with an extra field, a wrong type, an empty or 101-character `query`, or an unknown `order` gives an error result and runs nothing;
    - `search_businesses`: by text, by category without text, open now at a fixed clock with `closedOn` today honored, the first 10 with the total, results named by references and with the status kinds of task 2.1, and no id, hours, or private field;
    - `search_products`: by relevance, by price, two currencies, results with references and the business's reference and name;
    - `get_business`: a known reference reads one row and returns its description, hours, and status; an unknown reference reads nothing and returns "not found".
  - Verify: the tests pass.

- [x] 2.4 Add `runLimits.ts`, `cards.ts`, and `findCardRows` (directory-assistant spec, "Run limits", "Grounded citations", "Assistant failures"; design D-16, D-19).
  - Tests first:
    - `backend/test/assistant/runLimits.test.ts`: a fifth round and a round that would pass 6 calls are refused; the input-token budget adds input, cache-read, and cache-write tokens; a call's timeout is `min(20 s, remaining − 3 s)` and no call starts with less than 5 s left;
    - `backend/test/assistant/cards.test.ts` and `backend/test/repositories/assistantRepository.test.ts`: up to 5 cards in citation order; each has exactly the fields of "Card fields", mapped with the rules of "Business list API" (a WhatsApp number with separators, invalid hours as `[]`); a cited product is attached to its business's card; a business no longer active gets no card; `findCardRows` sends one named parameter per id.
  - Verify: the tests pass.

## 3. The run, one end-to-end path at a time

- [x] 3.1 **Question → hybrid search → businesses and products.** Add `runAssistant` with the retrieval only, and a local server to run it (directory-assistant spec, "Assistant route", "Retrieval before the answer", "Retrieved cards when the assistant cannot answer", "Assistant failures"; design D-10, D-19, D-33, D-34).
  - Path: `POST /assistant` → `parseAssistantRequest` → `embed` → `searchBusinesses` and `searchProducts` → up to 6 businesses, each with its best product → `buildCards` → one final event. With no model yet, every run ends as one whose model failed: `fallback` with the first 5 cards, or `error` when nothing was retrieved.
  - Before trying it: `dev` has the migrations up to `014`, `/alameda/dev/voyage-api-key`, and its embeddings.
  - Files, all in `backend/`: `src/assistant/assistantRequest.ts` (the body schema), `src/assistant/retrieval.ts` (the two searches and their merge), `src/assistant/assistantService.ts` (`runAssistant`), `src/assistant/assistantDependencies.ts` (its real dependencies, shared with the Lambda), and `scripts/assistantLocal.ts`.
  - Tests first:
    - `backend/test/assistant/assistantRequest.test.ts`: every invalid body of the scenario "An invalid body" is refused, and a valid question comes out trimmed;
    - `backend/test/assistant/retrieval.test.ts`: the question is embedded once with `input_type` `query`; up to 6 businesses, each with its best product, including a business found only through a product; the order of D-34, ties included;
    - `backend/test/assistant/assistantService.test.ts`: the final event is `fallback` with the first 5 cards, or `error` with nothing retrieved; a failure of the embedder or of the database ends with `error`.
  - Verify: the tests pass, and `assistantService.ts` imports nothing from Lambda, Express, or the SDK except types.
  - Try it: `node backend/scripts/assistantLocal.ts`, then in another terminal:

    ```bash
    curl -N localhost:3001/assistant -H 'Content-Type: application/json' \
      -d '{"messages":[{"role":"user","content":"pizza hawaiana"}],"trigger":"enter"}'
    ```

    `curl` prints one `fallback` line with the businesses and their products. It costs one embedding, and Claude is not called.
  - Not yet: Claude, the references, the log line.

- [x] 3.2 **Claude answers from what was retrieved.** Add `assistantPrompt.ts`, `modelRequest.ts`, and one streamed call to `runAssistant` (directory-assistant spec, "References", "Assistant answer", "Assistant stream", "Grounded citations"; design D-11 to D-15).
  - Path: the retrieval of 3.1 → `createReferences` names the rows `B1`, `P1` → `modelRequest` → `streamModel` → `createCitationFilter` → `text` events → `buildCards` with the cited businesses → `answer`.
  - Tests first:
    - `backend/test/assistant/modelRequest.test.ts`: `model` `claude-sonnet-5-5`, `max_tokens` 4000, no `thinking`, `output_config.effort` `low`, no `tool_choice`; `cache_control` on the system block and at the top level; the system prompt is the same text for any question or time and holds no date; the user message has `<question>` and then `<directory_data>` with references and the fields of "What the context holds", and no id, hours, or status;
    - `backend/test/assistant/assistantService.test.ts`, with a fake `streamModel` that plays scripted rounds: a run emits `text` events without references and ends with one `answer` event with its cards; a citation of an unknown reference is dropped, and only 5 cards are sent; a model error, or any stop other than `end_turn`, ends with `fallback`; the call's timeout comes from `modelCallTimeout`.
  - Record Claude Sonnet 5.5 next to Claude Haiku 5.5 under "Anthropic API" in `docs/dependencies.md`.
  - Verify: the tests pass.
  - Try it: the command of 3.1. `curl` prints `text` lines as they arrive and then `answer` with the cards. It costs about US$0.01.
  - Not yet: tools, so "¿qué está abierto ahora?" has no exact answer.

- [x] 3.3 **Claude asks for more data.** Send the three tools and add the loop (directory-assistant spec, "Assistant tools", "Assistant stream", "Run limits"; design D-11, D-12, D-16).
  - Path: Claude ends with `tool_use` → a `status` event → `runTool` for each call, together → every `tool_result` in one message → Claude again, up to 4 rounds and 6 calls.
  - Tests first:
    - `modelRequest.test.ts`: the strict tools, in fixed order;
    - `assistantService.test.ts`: a tool round emits the `status` activity of the table, appends the assistant content unchanged, and sends all tool results in one user message, with `is_error` for an invalid input; a fifth round and a seventh call run nothing and end with `fallback`; a business that only a tool returned can be cited.
  - The round and call limits come with the loop, so a run on a person's machine can never loop without end.
  - Verify: the tests pass.
  - Try it: the command of 3.1 with "¿qué comida rápida está abierta ahora?". `curl` prints a `status` line before the text. It costs about US$0.02. Then "pizza hawaiana" again, which should still need no tool.
  - Not yet: the token and time budgets, and the log line.

- [x] 3.4 **What happens when something goes wrong.** Add the budgets, the closed stream, and the log line (directory-assistant spec, "Run limits", "Retrieved cards when the assistant cannot answer", "Assistant failures", "Assistant privacy", "Assistant log line"; design D-16, D-20, D-21, D-33).
  - Path: any step of 3.1 to 3.3 fails or reaches a limit → `fallback` with the retrieved cards, or `error` → one log line.
  - Tests first:
    - `assistantService.test.ts`: the input-token budget and the time budget each end with `fallback` and the first 5 retrieved cards, or with `error` when nothing was retrieved; `refusal`, `max_tokens`, a model error, and an Anthropic spending-limit error end with `fallback`, and no second model is called; a database failure after the retrieval ends with `fallback`; after `isClosed()` turns true, no further model call starts; exactly one log line per run, with the fields of design D-20, and no question, answer, tool input or result, or provider message in it.
  - Verify: the tests pass.
  - Try it: disconnect the machine from the internet and ask, which gives the `error` event. Then, connected again, press Ctrl+C in `curl` in the middle of an answer. Each run ends with its log line in the server's terminal, with counts only.

- [x] 3.5 **The same run inside the Lambda.** Add the streaming handler `src/handlers/assistant.ts` and the `awslambda` declaration (directory-assistant spec, "Assistant route", "Assistant stream"; infrastructure spec, "Cross-origin access"; design D-9, D-21).
  - Path: API Gateway event → `parseAssistantRequest` → `runAssistant`, both unchanged → the response stream.
  - Tests first, in `backend/test/handlers/assistant.test.ts`, with a fake response stream and `HttpResponseStream.from`:
    - an invalid body, including a base64 body, gets `400` with `{ "error": "invalid_request" }`, and no embedder or model is called;
    - a valid body gets `200` metadata with `Content-Type: application/x-ndjson`, `Cache-Control: no-store`, and the frontend origin in `Access-Control-Allow-Origin`, then one JSON event per line and nothing after the final event;
    - a `close` on the stream makes `isClosed()` true and aborts the current model call;
    - nothing written to the logs holds the body.
  - Verify: the tests pass, and `pnpm exec esbuild src/handlers/assistant.ts --bundle --platform=node --target=node24 --format=cjs` builds.
  - Nothing new to try on a person's machine: the runtime provides `awslambda`, so the handler first runs in `dev` (task 6.3).

## 4. Frontend

- [x] 4.1 Highlight the matches, add Enter and the search key to `SearchInput`, title the list "Coincidencias" while searching, and add the short empty state (directory spec, "Search", "Full list", "Interface text"; design D-29, D-31).
  - Tests first:
    - `frontend/test/features/businesses/highlight.test.ts`: "cafe" in "Café del Río" marks "Café"; "pena" in "Peña" marks "Peña"; case, accents, and surrounding spaces ignored; no match gives one plain segment;
    - `frontend/test/features/businesses/SearchInput.test.tsx`: `enterkeyhint="search"`; Enter calls `onEnter` once; other keys do not;
    - `frontend/test/features/businesses/Directory.test.tsx`: the title is "Coincidencias" while the field has text and "Todos los negocios" or the category without it; a tile's accessible name does not change with a highlight; nothing matching with 3 characters or more shows only "Ningún negocio coincide por nombre o categoría.", and with fewer the full message;
    - `frontend/test/strings.test.ts`: the new texts.
  - Add `--color-highlight` to the `@theme` block, checked for AA contrast against the tile.
  - Verify: the tests pass, and every existing directory test passes.

- [x] 4.2 Add `streamAssistant` in `frontend/src/api/assistant.ts` (directory-assistant spec, "Assistant stream"; design D-27, D-33).
  - Tests first, in `frontend/test/api/assistant.test.ts`, with a mocked `fetch` and a `ReadableStream`: the POST URL and body; events split across chunks in any place are yielded whole; a non-`200` answer, a `429`, a line that is not an event, a stream with no final event, and a final `error` each throw; the abort signal is passed to `fetch`.
  - In `frontend/vite.config.ts`, proxy `/assistant` to `DEV_ASSISTANT_URL`, as `/businesses` is proxied to `DEV_API_URL`.
  - Verify: the tests pass.

- [x] 4.3 Add `assistantKey.ts` and `assistantRun.ts` in `features/assistant/` (directory-assistant spec, "Assistant runs", "Assistant section"; design D-29).
  - Tests first: `assistantKey` turns "¿Pizza  Hawaiana?" and " pizza hawaiana " into "pizza hawaiana", and counts characters after trimming; `applyEvent` sets the activity on `status`, appends `text`, keeps the text and cards on `answer`, and drops the text on `fallback`.
  - Verify: the tests pass.

- [x] 4.4 Add `useAssistant` (directory-assistant spec, "Assistant runs"; design D-28).
  - Tests first, in `frontend/test/features/assistant/useAssistant.test.tsx`, with fake timers and a mocked `streamAssistant`:
    - 750 ms after the last change with 3 characters or more, one run with `trigger` `"pause"`; under 3 characters, none;
    - Enter starts a run at once with `"enter"`, and no second run follows 750 ms later;
    - two texts with the same key share one run; Enter on a key in progress or answered starts none; Enter after a failure starts exactly one;
    - a key answered less than 2 minutes ago is shown with no request, and a new run starts after 2 minutes;
    - a new key aborts the previous request, and late events of the old key never reach the new one;
    - no retry after a failure, and no request on window focus or reconnect;
    - the request never holds a category.
  - Verify: the tests pass.

- [x] 4.5 Add `AssistantSection` and `AssistantCard`, mount them in `Directory`, and add the texts of "Assistant text" to `strings.ts` (directory-assistant spec, "Assistant section", "Assistant cards", "Assistant accessibility", "Assistant text"; directory spec, "Screen layout", "Category filter"; design D-30).
  - Tests first:
    - `frontend/test/features/assistant/AssistantSection.test.tsx`: every row of the states table, with the status line of each activity; typing again removes the answer at once; clearing the field removes the section; the live region gets the text, notice, or error once, at the final event, and nothing before; the skeleton's animation is `motion-safe:` only;
    - `frontend/test/features/assistant/AssistantCard.test.tsx`: the name as a third-level heading, the category and location line, "{producto} · {precio}" with the price formats of "Store page prices" and a variant, no product line without a product, the open status at a fixed clock changing within one minute, the WhatsApp button, and the tile's accessible names; activating it opens the store page or the dialog as a tile does, admin mode included;
    - `frontend/test/features/businesses/Directory.test.tsx`: the section follows the list; selecting a category neither starts nor cancels a run; after visiting a card's store page and coming back, the text and answer are still shown.
  - Verify: the tests pass, and every existing test passes.
  - Try it: with `node backend/scripts/assistantLocal.ts` running and `DEV_ASSISTANT_URL=http://localhost:3001` in `frontend/.env.development.local`, run `pnpm --filter frontend dev` and search in the browser. Each pause costs one run.

- [x] 4.6 Type example questions in the search field's placeholder (directory spec, "Search", "Interface text"; design D-35). Added on 2026-12-10. It depends on no other task of the group, so it may be done first, but the questions only get an answer after task 4.5.
  - Tests first:
    - `frontend/test/features/businesses/typedExample.test.ts`: one more character per step; a complete question lasts 3 seconds and a partial one 60 ms; the next question follows, and the first one after the last;
    - `frontend/test/features/businesses/SearchInput.test.tsx`, with fake timers: the questions are typed in order and start again; `onChange` is never called; focus shows the current question complete, and it stays after blur; reduced motion shows the fixed text; no timer is left after unmounting;
    - `frontend/test/strings.test.ts`: the example questions.
  - Verify: the tests pass, and every existing test passes.

- [x] 4.7 **One list of results, with the assistant's answer above it.** Join the cited businesses to the matches, disable the categories without results, and move the answer above the list, without its title (directory spec, "Business order", "Business tile", "Screen layout", "Category filter", "Full list", "Interface text"; directory-assistant spec, "Assistant cards", "Assistant section", "Assistant accessibility", "Assistant text"; design D-36). Added on 2026-12-11. It replaces the cards of task 4.5, and the title and the short empty state of task 4.1. The backend does not change.
  - Path: `filterBusinesses` with the text → `addCited` with the cards of the run → `categoryKeysOf` for the options → `filterBusinesses` with the category → `BusinessResults`.
  - Tests first:
    - `frontend/test/features/businesses/directoryFilters.test.ts`: `addCited` keeps the matches in their order, adds the cited ones after them in the order of the cards, shows a business found by both once, skips a card whose business is not loaded, and with no cards returns the matches; `categoryKeysOf` folds case, accents, and spaces;
    - `frontend/test/features/businesses/CategoryFilter.test.tsx`: options without results are disabled and keep their place; "Todos" and the selected option never are; with no search, none is;
    - `frontend/test/features/businesses/BusinessTile.test.tsx`: the line "{producto} · {precio}" with the price formats and a variant, and no line without a product; the accessible name does not change;
    - `frontend/test/features/assistant/AssistantSection.test.tsx`: a region named "Asistente", with no heading and no business, in every state of the table; the cases of the live region and the skeleton stay;
    - `frontend/test/features/businesses/Directory.test.tsx`: the answer comes before the list; "barberia", matched and cited, shows each business once; an answer adds its businesses, the count, and their categories; a category filters both kinds and leaves the answer and the run alone; typing selects "Todos" and removes what the answer added; the title is "Resultados"; with no results and 3 characters or more there is no message, and with fewer the full one; back from a cited business's store page, the added tiles are still there;
    - `frontend/test/strings.test.ts`: "Resultados", and the removed texts.
  - Delete `AssistantCard.tsx` with its test, moving the cases that still apply to the tile's, and what only it used: the `outlineClassName` prop of `WhatsAppIconLink`.
  - Tests of 4.1 and 4.5 change only where the specs changed: the title, the short empty state, the cards, and the order of the sections.
  - Verify: the tests pass, and every existing test passes.
  - Try it: as in task 4.5, search "barberia" (three tiles, once each, and only "Barbería" enabled), then "torta de chocolate" (tiles the assistant adds, with the product), then pick a category, and type again.

## 5. Infrastructure

- [x] 5.1 Add `AssistantApi`, `AssistantFunction`, `AssistantRole`, `AssistantLogGroup`, the Lambda permission, and the output `AssistantUrl` to `infra/template.yaml`, and `build-AssistantFunction` to `backend/Makefile` (infrastructure spec, "Backend deployment", "Cross-origin access", "Least privilege and secrets", "Deliberate exclusions"; design D-22 to D-25).
  - The account's Lambda concurrency quota was checked first: 10, too low to reserve any. The function has no reserved concurrency (owner decision, 2026-12-11; see "Workflow follow-up").
  - Check the OpenAPI integration fields (`responseTransferMode`, `timeoutInMillis`, the `response-streaming-invocations` URI), the gateway responses, and `MethodSettings` against the API Gateway and SAM documentation of that day, and note what changed since the design's "Versions checked".
  - Verify: `sam validate --lint` passes; the HTTP API and `ApiRole` are unchanged; `AssistantRole` names only the Anthropic and Voyage AI parameters; the route table of the infrastructure spec matches both APIs.

- [x] 5.2 Pass `VITE_ASSISTANT_URL` in `infra/deploy.sh`, and document in `infra/README.md` the spending limits and the embeddings command in the deployment order (infrastructure spec, "Infrastructure as code", "Frontend hosting"; design D-26).
  - Verify: `bash -n infra/deploy.sh` passes; the README lists, under one-time manual setup, the Anthropic monthly spending limit with its amount, Voyage AI's limit if it has one, and the Voyage AI key; the deployment section runs the embeddings command after migrations when businesses or catalogs changed.

## 6. The eval and the check in `dev`

- [x] 6.1 Add the invented directory and cases in `backend/eval/assistant/`, and `backend/scripts/evalAssistant.ts` (proposal, "An eval set"; design D-32).
  - About 22 assistant cases (by product, hours, price, chained, missing data, and off-topic), each with the tools expected in order, the businesses expected to be cited, and the expected outcome; and retrieval cases with the rows expected above the minimum, where every other row is expected below it.
  - The script takes what to run, `sonnet`, `haiku`, or `retrieval`, so both models answer the same cases. The model is the only difference: `assistantService.ts` and `modelRequest.ts` do not change.
  - Tests first, in `backend/test/eval/assistantEval.test.ts`: the files parse; the in-memory search ranks with the same cosine similarity, minimum, top 50, and `k = 60` as the SQL; the scoring of a case passes and fails on hand-made results; the cost uses the prices of "Versions checked".
  - Verify: the tests pass, and the script prints its usage and exits without keys.

- [x] 6.2 Run the eval on Claude Sonnet 5.5 and on Claude Haiku 5.5, with the owner's approval of its cost (about US$0.30 and US$0.02 per run), set `MIN_SIMILARITY`, and confirm or change the starting values (design D-8, D-13, "Starting values").
  - The owner chooses the model from the results. If it is Claude Haiku 5.5, the change of `modelRequest.ts`, design D-12, and `docs/dependencies.md` is part of this task.
  - Record under "Eval results" in `design.md`: per model and case, pass or fail, tools, rounds, tokens, cache reads, cost, and time to the first text; the chosen `MIN_SIMILARITY` with the similarities that justify it; the rounds that streamed text before a tool (design, "Risks / Trade-offs"); and any starting value changed, with the reason.
  - A failing case is fixed in the prompt with a new `ASSISTANT_PROMPT_VERSION` and the eval run again, never by changing the case.
  - Verify: `cache_read_input_tokens` is above zero on second rounds; the results are in `design.md`.

- [x] 6.3 Deploy to `dev` with `infra/deploy.sh dev`, run the embeddings command, and check by hand on an iPhone with Safari, on Android with Chrome, and on desktop.
  - The answer streams word by word above the tiles, and the businesses it cites join them after it; "Buscar con el asistente ↵", the skeleton, and the status lines appear as the table says.
  - Enter, the phone's search key, and the 750 ms pause each start one run; the same question again within 2 minutes sends no request (browser network panel).
  - The preflight and the stream work from the frontend origin and fail from another; requests beyond the burst get `429` and the error text.
  - Closing the tab mid-run: whether the log line shows fewer rounds, which tells whether Lambda reported the close (design D-21).
  - The CloudWatch log line has counts only; no log holds a question.
  - VoiceOver and TalkBack read the answer once, the tiles' names, and the disabled categories as disabled.
  - Verify: the results are written under "Check in dev" in `design.md`, with any problem fixed in the task it belongs to before this one is ticked.

## Workflow follow-up

- When the owner says so, archive with `pnpm exec openspec archive add-directory-assistant --yes`, run `pnpm spec:validate`, and commit it as `[add-directory-assistant] Archive change`, the last commit of the pull request.
- `prod`: store its Voyage AI key, deploy, and run `node backend/scripts/embeddings.ts prod --apply`, in its own change or release, as `finish-mvp-rollout` does for the rest.
- `add-product-availability`: whichever of the two changes is archived second rewrites its "Backend deployment" and "Catalog storage" blocks on the other's text; that change adds "Agotado" to the retrieval and to `search_products`, and removes "Product availability" from the exclusions of `directory-assistant`.
- **Reserved concurrency:** once AWS raises the account's Lambda quota (asked for on 2026-12-11; 105 or more is enough), its own change sets `ReservedConcurrentExecutions: 5` on `AssistantFunction`, and removes the row from the exclusions of `infrastructure`. Before `prod`, so many runs at once cannot keep the directory from loading.
- If a round streams text before a tool (task 6.2), a small change makes a `status` event after text reset the text.
- An HNSW index, recomputing only changed rows, or per-visitor limits, each as its own change, when the data or the logs call for it.
