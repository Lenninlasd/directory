# Proposal: Directory assistant

## Why

Residents ask questions the directory cannot answer today: "¿qué comida rápida está abierta ahora?", "¿dónde venden pizza hawaiana?", "el corte de barba más barato". The search field matches only names and categories in the browser, while the answers live in data the site already has: published catalogs with prices, opening hours, and descriptions. Now that store pages publish catalogs (archived `add-store-page`), the directory can search that data by meaning and answer in Spanish. The owner chose two levels: results related by meaning that appear on their own while the visitor types, and a written answer from an assistant, an agent with tools, only when the visitor asks for it. Some questions need chained searches, such as finding lunch products and then reading each business's description for delivery (answers of 2026-12-06 and 2026-12-07).

## What Changes

- **One field, three levels.** The directory's search field shows, under it:
  - **"Coincidencias"**: the local filter, as today, updated on every key in the browser with no request, now highlighting the matched text.
  - **"Relacionados por significado"**: businesses related by meaning, searched on the server when the visitor stops typing for about 450 ms and the text has 3 characters or more. It covers businesses and their published products, grouped by business: each result is a business, showing the product that matched, if one did. It shows up to 6 results, and only those above a minimum similarity tuned with the eval, so it stays empty when nothing is related. Like "Coincidencias", it shows only the selected category when one is selected. A newer search cancels the previous request, a skeleton shows while it loads, and a business already in "Coincidencias" is not repeated.
  - **The assistant's answer**: pressing Enter, or the search key of a phone keyboard, asks the assistant. If the related search has not run yet, it runs at once. Until the visitor asks, a subtle row invites them to press Enter. The answer is 2 to 4 sentences, with up to 5 cards of the businesses it cites, and its text appears as it is written. The assistant does not receive the selected category: its answer depends only on what the visitor wrote, so it can find a business outside the category, such as a pizza while "Barbería" is still selected.
- **One question at a time.** Each Enter asks a new, independent question. There are no follow-up questions in this change.
- **Embeddings in Aurora, one source of truth.** Businesses and published products get an embedding column in their own rows (pgvector), with the model that computed it. There is no separate vector store to keep in sync. Embeddings come from Voyage AI, with its key in SSM. For now the account keeps its free tokens and does not opt out of training, so Voyage AI may use the text it receives to train its models.
- **Each environment computes its own embeddings.** A command run from a person's machine recomputes every embedding of one environment: a few requests to Voyage AI, under a cent. It is run by hand in an environment after each import or promotion there. Publishing, promotion, and import do not change, and promotion copies no embedding, so `dev` can try another model or text without touching `prod`. Until the command runs, new or changed rows are missing or out of date in the related search. The minimum similarity is tuned again whenever the embedding model changes.
- **Hybrid search.** The related search and the assistant's tools search by meaning (pgvector) and by words (PostgreSQL full-text search), and merge both rankings in one SQL statement.
- **Cards from the database.** The cards are built from stored data, never from the model's text, so names, prices, hours, and WhatsApp numbers are always the stored ones. A card opens what a tile opens: the store page for a business with a published catalog, the detail dialog otherwise.
- **Two public routes.** One returns the businesses related by meaning to a text, within a category when one is given: one embedding call and one query, cheap and fast. The other takes the question, streams the answer, and returns the ids of the businesses it cites. It runs an agent loop: Claude chooses among three read-only tools, the backend runs them, and Claude answers from their results.
- **The assistant streams through a REST API.** API Gateway HTTP APIs cannot stream a response, so the assistant route goes through an API Gateway REST API with response streaming, for that route only, with its own URL and CORS. The related search stays in the current HTTP API.
- **A manual agent loop with streaming,** in plain code, with `zod` for the tools' schemas and input validation. The loop streams the final text, checks the citations, keeps the round limit and the time budget, and writes the log of counts.
- **Three read-only tools,** each backed by fixed, parameterized SQL written in the repository. Claude fills only their validated inputs, and never writes SQL. Each search takes one text (`query`), since synonyms come from similarity:
  - `search_businesses`: by text, category, and, when asked, only businesses that are open now.
  - `search_products`: published products by text, ordered by relevance or by price, lowest first.
  - `get_business`: one business's description, hours, open status, location summary, and whether it has a physical store.

  No tool writes anything, calls an editing route, or returns a private field (business-import spec).
- **Exact facts come from code, not from the model.** The open status uses "Store open status" from `add-store-open-status`: Colombia time, the stored hours, and a closing for the day, with four results (open, closed, closed today, no hours). Ordering by price happens in SQL, which leaves out products with no price and never mixes currencies.
- **Sold-out products,** if `add-product-availability` is archived first. The related search and `search_products` return them, marked "Agotado" as on the store page. The tool result says whether each product is available, and the assistant never offers a sold-out product as one to order: it may say that the business usually sells it and that it is sold out. One eval case asks for a sold-out product.
- **Grounded answers.** The answer may cite only businesses that a tool returned while answering. The text streams, the backend checks the citations at the end, and the cards show only once they are checked. A citation the backend drops never becomes a card.
- **Limits and failures.** Questions up to 300 characters, at most 4 tool rounds per answer, and a time budget under the timeouts of API Gateway and the Lambda. A question that is not about the directory gets an answer saying the assistant only searches the directory. When the model fails or declines to answer, or a limit is reached, the visitor sees a Spanish error message, while "Coincidencias" and "Relacionados por significado" keep working.
- **Privacy.** The text the visitor types is sent to Voyage AI for the related search, and to Anthropic when they ask the assistant. For now Voyage AI may keep it to train its models, and the `directory` spec says so where it promises to collect no personal data. The server stores nothing. The assistant's logs hold only counts: tools used, rounds, errors, and tokens. They never hold the text of a question, an answer, or a tool's input or result, and they follow the 30-day retention of the Lambda logs. The answer lives only in the page's memory: it survives a visit to a store page, since the directory stays mounted while a store page shows (`router.tsx`), and it is lost on reload. The directory still collects no personal data, and "Analytics and usage tracking" stays excluded.
- **Rate limiting** on both new routes, the first public routes that cost money per request: throttling of each route for all visitors together, generous for the related search and strict for the assistant. One abuser can use up a route's quota for everyone, while "Coincidencias" keeps working. Per-visitor limits are their own change, only if abuse appears.
- **A spending ceiling on Anthropic.** The owner sets a monthly spending limit on the Anthropic account, and Voyage AI's own limits if it offers them, and `infra/README.md` records them under "One-time manual setup". When the Anthropic limit is reached, the assistant shows its Spanish error message until the next month, while "Coincidencias" and "Relacionados por significado" keep working. "Cost budgets and billing alarms" stays an exclusion of `infrastructure`.
- **An eval set** of about 22 assistant questions (by product, hours, price, chained, missing data, and off-topic), plus cases for the related search, run against a small invented set of businesses and catalogs and a fixed clock, by a script, never by the tests, like the opening hours eval. Each assistant case records the tools called in order, the number of tool rounds, the tokens, and the cost. A new tool, or a new field of a tool, is its own change, measured with the eval before and after.
- **Deliberate exclusions.** In `directory`, the row "Search on the server, typo-tolerant search, search by location summary or description" changes: the local filter stays in the browser, and the related search and the assistant search on the server, including descriptions. The note "Products and prices are shown only on the store page" changes too, since an assistant card can show the product and price it cites. In `infrastructure`, the row "Web Application Firewall, rate limiting, DDoS-specific configuration" changes to allow throttling of the two new routes only.

### Owner decisions

2026-12-06:

- **An agent with tools** for the assistant, over a search field that only turns a question into filters and over a fixed two-call pipeline.
- **One field** for every level, over replacing the local filter. A full replacement would make every lookup by name cost money, take seconds, and fail whenever the model fails.
- **Depend on `add-store-open-status`** for the definition of "open now", so the assistant and the store page never disagree.
- **Copy the open status function into the backend** (`backend/src/domain/`), with both copies tested against the scenarios of "Store open status". A shared workspace package was discarded for now: the function is small and pure, and the spec is the shared source of truth.
- **Add `zod`** to define each tool once: the JSON Schema sent to Claude, the validation of the input, and the TypeScript type. The agent recommended writing these three by hand, as `openingHoursPrompt.ts` does. The owner chose `zod` (AGENTS.md hard boundary 5: recorded in `docs/dependencies.md` in this change).

2026-12-07:

- **Two levels of search by meaning (R3).** The cheap related search runs on its own while the visitor types. The assistant, the costly one, runs only on Enter. Running the assistant after every pause was discarded: a visitor who pauses three times would start three answers, about US$0.07, and cancelling in the browser does not stop the work, or the bill, on the server.
- **Hybrid search with pgvector in Aurora, in this change,** so embeddings live in the same rows as the data they describe, with no second store to keep in sync.
- **Voyage AI for embeddings,** for its free tier, with its key in SSM.
- **Keep Voyage AI's free tokens without opting out of training, for now.** By default Voyage AI may use what it receives to train its models (terms of service, Section 3(iii)), and opting out needs a payment method and "may" void the free tokens. What visitors type, and the published catalogs, may train its models. Discarded: opting out with a payment method, which the agent recommended, and a provider inside AWS such as Amazon Bedrock, which changes the scope. Opting out later is a setting of the Voyage AI account and a payment method, with no change to the code.
- **Each environment recomputes all its embeddings,** over computing them when the text is written and copying them with promotion, which the agent recommended, and over computing them on demand inside a search. The owner chose it for simplicity: publishing, promotion, and import do not change, and `dev` can be tested without touching `prod`. Recomputing only what changed is its own change if the data grows.
- **The related search covers businesses and products, with a minimum similarity,** as the agent recommended, over businesses only, which misses what catalogs sell, and over always showing the nearest rows, which shows unrelated businesses when nothing is related.
- **Sold-out products are returned, marked "Agotado",** over leaving them out, which the agent recommended, because the store page of `add-product-availability` also keeps a sold-out product in its place.
- **Logs with counts only,** over no metrics, so the tools can be improved from how they are used without knowing what anyone asked.
- **Cost control: a monthly spending limit on the Anthropic account,** as the agent recommended, over an AWS budget alarm, which warns but stops nothing and does not see the Anthropic or Voyage AI bills. The alarm is its own change, later.
- **The selected category filters the lists, not the assistant.** "Relacionados por significado" shows only the selected category, as "Coincidencias" already does, so the two lists on the same screen agree. The assistant does not receive it. Discarded: sending it to neither, which the agent first recommended, since the related search would then show businesses outside the selected category under a filtered "Coincidencias"; and sending it to both, which would hide input from Claude, make its answers harder to predict and to measure with the eval, and miss a pizza asked for while "Barbería" is still selected.
- **The four technical questions, with the agent's recommendations:**
  - A REST API with response streaming for the assistant route, over a Lambda function URL, a second public entry point with no throttling.
  - Throttling of each route, over WAF rate rules by IP, which `infrastructure` excludes, cost a monthly fee, and may block neighbors who share an IP.
  - A manual agent loop, over the SDK's beta `toolRunner`, which would need hooks for streaming, citations, the time budget, and the logs, and whose `betaZodTool` sends constraints that strict tools reject.
  - One text as the tools' search input, over a list of terms, which would need one embedding per term and a cap.
- **A single question,** no conversation.
- **A short answer:** 2 to 4 sentences, up to 5 cards.
- **The agent drafts the Spanish texts** in the spec delta, quoted exactly, for the owner to correct.
- **The proposed limits:** 300 characters, 4 tool rounds, a time budget under the timeouts.
- **Streaming:** the text appears as it is written.
- **Claude Sonnet 5.5** for the assistant, about US$0.024 per question (estimated from about 9,000 input and 600 output tokens). The related search calls no Claude model.
- **A small invented set** of businesses and catalogs for the eval.
- **Order of work:** approve and implement `add-store-open-status` first, then finish this change's specs.

### Proposed by the agent, to review with the change

- Enter also starts the related search at once when it has not run yet, so the visitor never waits 450 ms after asking.
- The invitation row and then the answer sit right under the field, above "Coincidencias", so the answer the visitor asked for is in view when the phone keyboard closes.
- Typing again after an answer removes it, and the field goes back to the local filter and the related search. Clearing the field removes everything.
- The empty state of "Coincidencias" stays short when "Relacionados por significado" has results, since the visitor still has something to look at.
- The highlight in "Coincidencias" ignores accents and case, as the filter does: "cafe" highlights "Café". It is a pure function that maps the normalized text back to the original letters.
- The related search is a TanStack Query query keyed by the debounced text and the selected category, with its `AbortSignal` passed to `fetch`, so a newer search cancels the older request in the browser.
- The assistant route's body is a list of messages that, in this change, accepts exactly one question, so a conversation can be added later without breaking its contract.
- Voyage AI is called with Node.js's built-in `fetch`, with no SDK package.
- The embedding model is `voyage-4` with its default 1024 dimensions, with `input_type` `document` for stored text and `query` for what the visitor types. It is chosen over `voyage-4-lite` for quality, since the cost after the free tokens is cents (about US$0.09 per 100,000 searches).
- No vector index while the tables hold hundreds of rows: an exact scan takes milliseconds and never misses a result. An HNSW index is its own change when the data grows.
- Claude Sonnet 5.5 runs with adaptive thinking, `effort: "low"` set explicitly, and `tool_choice: "auto"`. The default effort, `high`, thinks before almost every reply, which delays the first word. Forcing a tool returns a 400 on this model.
- A refusal (`stop_reason: "refusal"`) shows the Spanish error message, with no server-side fallback. The fallback retries only the `cyber` and `frontier_llm` categories, and a declined directory question would most likely fall under `general_harms`.
- The tools' `zod` schemas declare no constraint that strict tools reject (`minLength`, `maxLength`, `minimum`, `maximum`), and the service checks those limits after `zod` parses the input. The alternative is a small function that strips them from the JSON Schema. The SDK has one (`transformJSONSchema`), but it is internal and undocumented, and `betaZodTool` does not apply it.
- The assistant route has its own handler that writes the stream, outside the Express app. `serverless-http` cannot stream, and API Gateway returns a 500 when the Lambda behind a streaming integration does not answer in the streaming format.

## Open questions

None. The owner decided the last ones on 2026-12-07 (see "Owner decisions").

## Facts checked on 2026-12-07

- **Streaming:** API Gateway HTTP APIs cannot stream. REST APIs can, through proxy integrations, for up to 15 minutes. The Lambda must answer in the streaming format, or API Gateway returns a 500. When the connection closes, "the Lambda function may keep running", so a cancelled answer is still billed.
- **Timeouts:** HTTP APIs allow at most 30 seconds per integration, not adjustable. REST APIs allow 29 seconds without streaming. The Lambda's `Timeout: 10` in `infra/template.yaml` fits the related search, and the assistant needs its own, longer timeout.
- **Throttling:** per route and stage in HTTP APIs, for all visitors together. Per client only in REST APIs, through API keys.
- **pgvector:** version 0.8.2 in Aurora PostgreSQL 17.11, and `unaccent` 1.1. Migrations run as the Aurora master user (`alameda_admin`), the user AWS's own example creates the extension with. The Data API lists `VECTOR` among its types but does not document how it is encoded. Its responses are capped at 1 MiB, so no query reads an embedding column.
- **Voyage AI:** `voyage-4` (general-purpose and multilingual) and `voyage-4-lite` (latency and cost). 1024 dimensions by default (256, 512, and 2048 too), `input_type` `query` or `document`, up to 32,000 tokens per text and 1,000 texts per request. 200 million free tokens per model and account, which do not renew, then US$0.06 per million tokens (`voyage-4`) or US$0.02 (`voyage-4-lite`). The higher rate limits need a payment method. Training use is on by default.
- **Claude Sonnet 5.5:** US$2 / US$10 per million input / output tokens, which confirms the estimate of about US$0.024 per question. A refusal is an HTTP 200 with `stop_reason: "refusal"` and one of five categories, and server-side fallback (beta) retries only `cyber` and `frontier_llm`. `effort` defaults to `high`, and from `medium` up the model thinks before almost every reply. Forcing a tool (`tool_choice` `any` or `tool`) and `thinking: {type: "disabled"}` return a 400. Notes between tool calls arrive as `thinking` blocks, so the streamed text is only the answer.
- **`zod` 4 and strict tools:** checked locally with `zod` 4.6.7. `z.object` produces `additionalProperties: false` and lists only the required fields in `required`. Strict tools accept that: they do not need every property required. It also produces `minLength`, `maxLength`, `minimum`, and `maximum`, which strict tools reject, and the SDK's `betaZodTool` sends them unchanged.

## Still to check during implementation

- How the Data API passes a `vector`: as text with `CAST(:embedding AS vector)`, in `dev`, as the first test of the migration.
- That a strict tool with an unsupported constraint returns a 400. This is inferred from the documented limits and was not called, since each call costs money.
- How the REST API answers the CORS preflight of the assistant route.
- Whether Voyage AI offers a spending limit, and what the API returns once the Anthropic limit is reached, so the assistant shows its error message.
- The assistant's latency at `effort: "low"`, measured with the eval, to set its time budget and its Lambda's timeout.

## Out of scope

- Follow-up questions, or any conversation: each question is independent.
- Changing what the local filter matches: it still matches name and category in the browser, with no request.
- Delivery, payment methods, reviews, and ratings: they stay excluded, and the assistant says it does not know rather than guessing. It may quote what a business's own description says.
- Taking or sending orders through the assistant. Orders stay on the store page.
- Searching by location or distance ("cerca de la torre 3").
- Storing questions or answers, user accounts, analytics, or logs with the text of questions or answers.
- Tools that write, and admin actions through the assistant.
- A separate vector database, Aurora machine learning functions, or any other embedding provider.
- Managed Agents or any other hosted agent service.
- Languages other than Spanish, and voice input.

## Capabilities

### New Capabilities

- `semantic-search`: embeddings stored in Aurora with the model that computed them, the command that recomputes them in each environment, the related-by-meaning route, and the hybrid search that the related search and the assistant's tools share.
- `directory-assistant`: the assistant route and its streaming, its tools and their contracts, grounding of citations, limits, failures, and privacy.

### Modified Capabilities

- `directory`: "Public access without an account" (what the visitor types is sent to Voyage AI and Anthropic, and Voyage AI may use it for training), "Search" (highlighting, the related search while typing, which replaces the scenario "No request while typing", and Enter asks the assistant), "Screen layout" (the invitation row or answer, "Coincidencias", and "Relacionados por significado"), "Full list" (becomes "Coincidencias"), "Category filter" (the related search shows only the selected category, and the assistant does not receive it), "Interface text" (the new Spanish texts), and "Deliberate exclusions" (search on the server and by description, and products with prices on assistant cards).
- `infrastructure`: "Backend deployment" (the related search route in the HTTP API, and the assistant route in a REST API with response streaming), "Least privilege and secrets" (the Voyage AI key in SSM), "Catalog storage" (the embedding column of `products`), and "Deliberate exclusions" (throttling of the two routes).

## Impact

- **Backend:** a migration with the next free number when implemented (`add-store-open-status` and `add-product-availability` both propose `010`) that creates the `vector` extension and adds embedding columns to `businesses` and `products`; a Voyage AI client over `fetch`; the command that recomputes the embeddings of one environment; the related search's handler, service, and repository; the assistant's own streaming handler, outside the Express app, a service with the agent loop and its limits, the three tools defined with `zod` schemas, and their repository; `backend/src/domain/openStatus.ts` copied from the frontend's; eval scripts with their cases; and `infra/template.yaml` (the related search route and its throttling, the REST API with response streaming for the assistant route, with its own timeout and throttling, the SSM parameter, and its permission). Publishing, promotion, and import do not change.
- **Docs:** `infra/README.md` gains the Voyage AI key in "Secret parameters", the spending limits in "One-time manual setup", and the command that recomputes embeddings, run after each import or promotion.
- **Frontend:** `SearchInput` (Enter), `Directory` (the three levels), the highlight function, a query hook for the related search with a debounce and cancellation, a hook that reads the streamed answer, the answer and its cards, skeletons, the invitation row, `NoResults`, and `strings.ts`.
- **Dependencies:**
  - `zod` for the backend. `@anthropic-ai/sdk` 1.8.0 declares it as an optional peer dependency (`^3.25.0 || ^4.0.0`), and its `betaZodTool` helper imports `zod/v4`. Version 4.6.7 is already in `pnpm-lock.yaml` as a dependency of development tools (`eslint-plugin-react-hooks` and the OpenSpec CLI), so the lockfile gains no new package. The Lambda bundle grows by the part of `zod` the tools import.
  - Voyage AI, a new external service, called without an SDK, without opting out of training for now.
  - Claude Sonnet 5.5, a new row next to Claude Haiku 5.5 under "Anthropic API".
  - The pgvector extension of Aurora PostgreSQL (0.8.2 in 17.11), and `unaccent`.

  All are recorded in `docs/dependencies.md` in this change.
- **Depends on `add-store-open-status`,** which is not approved yet. This change is implemented after that change is archived, and reads its `closed_on` column and the requirement "Store open status".
- **Interplay with `add-product-availability`** (open on its own branch): if it is archived first, the related search and `search_products` return sold-out products marked "Agotado". Otherwise that change adds the rule.
- **Cost and the database:** the assistant costs about US$0.024 per question with Claude Sonnet 5.5 (estimated, to be measured with the eval). The related search costs one short Voyage AI embedding per pause: about US$0.09 per 100,000 searches once the free tokens are gone. Both routes read the database on every request and cannot share a cached copy, so they do not fit the idea of pausing `prod` behind a cache (`docs/ideas/cache-public-reads.md`) without a fallback. `prod` keeps a minimum capacity above zero today ("Database capacity and cost").
