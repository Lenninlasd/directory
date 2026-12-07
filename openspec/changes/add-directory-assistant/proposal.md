# Proposal: Directory assistant

## Why

Residents ask questions the directory cannot answer today: "¿qué comida rápida está abierta ahora?", "¿dónde venden pizza hawaiana?", "el corte de barba más barato". The search field matches only names and categories in the browser, while the answers live in data the site already has: published catalogs with prices, opening hours, and descriptions. Now that store pages publish catalogs (archived `add-store-page`), the directory can search that data by meaning and answer in Spanish. The owner chose two levels: results related by meaning that appear on their own while the visitor types, and a written answer from an assistant, an agent with tools, only when the visitor asks for it. Some questions need chained searches, such as finding lunch products and then reading each business's description for delivery (answers of 2026-12-06 and 2026-12-07).

## What Changes

- **One field, three levels.** The directory's search field shows, under it:
  - **"Coincidencias"**: the local filter, as today, updated on every key in the browser with no request, now highlighting the matched text.
  - **"Relacionados por significado"**: businesses related by meaning, searched on the server when the visitor stops typing for about 450 ms and the text has 3 characters or more. A newer search cancels the previous request, a skeleton shows while it loads, and a business already in "Coincidencias" is not repeated.
  - **The assistant's answer**: pressing Enter, or the search key of a phone keyboard, asks the assistant. If the related search has not run yet, it runs at once. Until the visitor asks, a subtle row invites them to press Enter. The answer is 2 to 4 sentences, with up to 5 cards of the businesses it cites, and its text appears as it is written.
- **One question at a time.** Each Enter asks a new, independent question. There are no follow-up questions in this change.
- **Embeddings in Aurora, one source of truth.** Businesses and published products get an embedding column in their own rows (pgvector), with the model that computed it. There is no separate vector store to keep in sync. Embeddings come from Voyage AI, with its key in SSM. When each embedding is computed is open question 1.
- **Hybrid search.** The related search and the assistant's tools search by meaning (pgvector) and by words (PostgreSQL full-text search), and merge both rankings in one SQL statement.
- **Cards from the database.** The cards are built from stored data, never from the model's text, so names, prices, hours, and WhatsApp numbers are always the stored ones. A card opens what a tile opens: the store page for a business with a published catalog, the detail dialog otherwise.
- **Two public routes.** One returns the businesses related by meaning to a text: one embedding call and one query, cheap and fast. The other takes the question, streams the answer, and returns the ids of the businesses it cites. It runs an agent loop: Claude chooses among three read-only tools, the backend runs them, and Claude answers from their results.
- **Three read-only tools,** each backed by fixed, parameterized SQL written in the repository. Claude fills only their validated inputs, and never writes SQL:
  - `search_businesses`: by text, category, and, when asked, only businesses that are open now.
  - `search_products`: published products by text, ordered by relevance or by price, lowest first.
  - `get_business`: one business's description, hours, open status, location summary, and whether it has a physical store.

  No tool writes anything, calls an editing route, or returns a private field (business-import spec).
- **Exact facts come from code, not from the model.** The open status uses "Store open status" from `add-store-open-status`: Colombia time, the stored hours, and a closing for the day, with four results (open, closed, closed today, no hours). Ordering by price happens in SQL, which leaves out products with no price and never mixes currencies.
- **Grounded answers.** The answer may cite only businesses that a tool returned while answering. The text streams, the backend checks the citations at the end, and the cards show only once they are checked. A citation the backend drops never becomes a card.
- **Limits and failures.** Questions up to 300 characters, at most 4 tool rounds per answer, and a time budget under the timeouts of API Gateway and the Lambda. A question that is not about the directory gets an answer saying the assistant only searches the directory. When the model fails or a limit is reached, the visitor sees a Spanish error message, while "Coincidencias" and "Relacionados por significado" keep working.
- **Privacy.** The text the visitor types is sent to Voyage AI for the related search, and to Anthropic when they ask the assistant. The server stores nothing, and its logs never contain the text of a question or an answer. The answer lives only in the page's memory: it survives a visit to a store page, since the directory stays mounted while a store page shows (`router.tsx`), and it is lost on reload. The directory still collects no personal data, and "Analytics and usage tracking" stays excluded.
- **Rate limiting** on both new routes, the first public routes that cost money per request.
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
- **Hybrid search with pgvector in Aurora, in this change,** so embeddings live in the same rows as the data they describe, with no second store and no sync job.
- **Voyage AI for embeddings,** for its free tier, with its key in SSM.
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
- The related search is a TanStack Query query keyed by the debounced text, with its `AbortSignal` passed to `fetch`, so a newer search cancels the older request in the browser.
- The assistant route's body is a list of messages that, in this change, accepts exactly one question, so a conversation can be added later without breaking its contract.
- Voyage AI is called with Node.js's built-in `fetch`, with no SDK package.

## Open questions

To read and decide before the specs are written. Each lists the options with their advantages and disadvantages, and the agent's recommendation.

### 1. When each embedding is computed (postponed by the owner)

Products are written by publishing in `dev` (an admin route in the Lambda) and copied to `prod` by the promotion command. Businesses are written by the import command, run from a person's machine.

| Option | Advantages | Disadvantages |
|---|---|---|
| **When the text is written, and copied by promotion.** Publishing computes the products' embeddings, promotion copies them, and the import command computes the businesses' | One computation per text, in the same step that writes it. `prod` is an exact copy of `dev`. Writes in `prod` never call Voyage AI | Publishing calls a model from the API, which the business-catalog exclusion "model calls from the API" must clarify. Promotion copies a column the content fingerprint does not cover, so the fingerprint stays about reviewed content only |
| **In each environment, after writing.** A command fills the rows that have no embedding | Publishing, promotion, and import do not change | Two computations per text. New rows are missing from the related search until the command runs. `dev` and `prod` could differ if the model changes in between |
| **On demand, when a search finds rows without one** | No extra step | Slow first searches, and writes inside a read path |

*Recommendation:* when the text is written, and copied by promotion.

### 2. What the related search covers, and how related a result must be

A vector search always returns the nearest rows, even when none is really related.

| Option | Advantages | Disadvantages |
|---|---|---|
| Businesses only (name, category, description) | Simple. One result per business | Misses catalog products, such as "pizza hawaiana" |
| Businesses and products, grouped by business, showing the product that matched | Finds what catalogs sell | Two kinds of rows to merge and group |
| No minimum similarity: always the top results | Always shows something | Shows unrelated businesses when nothing is related |
| A minimum similarity, tuned with the eval | Shows nothing when nothing is related | Needs tuning, again whenever the embedding model changes |

*Recommendation:* businesses and products grouped by business, up to 6 results, with a minimum similarity tuned with the eval.

### 3. How the answer streams (after the agent's check)

| Option | Advantages | Disadvantages |
|---|---|---|
| The current API Gateway HTTP API | No new infrastructure | The agent believes it does not stream responses. To be checked |
| A Lambda function URL with response streaming, for the assistant only | Streams text. Can have its own, longer timeout | A second public entry point outside API Gateway, with its own CORS and without API Gateway throttling, so abuse control changes |
| An API Gateway REST API for the assistant route | Keeps API Gateway features, including per-client usage plans | A second kind of API. Streaming support to be checked |

*Recommendation:* decide after the check, preferring an option that keeps throttling.

### 4. Cost control

| Option | Advantages | Disadvantages |
|---|---|---|
| A monthly spending limit on the Anthropic account | A hard ceiling: Claude stops being called once it is reached | Lives outside AWS and outside the repository. When reached, the assistant fails until the next month |
| A budget alarm in AWS | Warns before the bill grows | Today an exclusion of `infrastructure` ("Cost budgets and billing alarms"). Warns, does not stop. Does not see the Anthropic or Voyage AI bills |
| Both | Ceiling and warning | Two places to configure |
| Neither | Nothing to set up | Abuse of the routes has no ceiling except the throttling |

*Recommendation:* the Anthropic spending limit now, recorded in the infrastructure notes, plus Voyage AI's own limits if it offers them. The AWS alarm later, in its own change.

### 5. Rate limiting: per route or per visitor (to be verified)

The agent believes API Gateway HTTP APIs throttle per route, for all visitors together, not per visitor. To be checked in the AWS documentation before the design.

| Option | Advantages | Disadvantages |
|---|---|---|
| Throttling of each route (HTTP API) | One line of configuration per route. Caps the total cost per second | One abuser can use up the quota for everyone. "Coincidencias" keeps working |
| Per visitor: WAF rate rules, or usage plans (REST API only) | Isolates abusers | WAF is an exclusion with its own cost. A REST API changes the infrastructure |

*Recommendation:* throttling of each route, a generous one for the related search and a strict one for the assistant. Per-visitor limits only if abuse appears.

### 6. Search input of the tools

With embeddings, synonyms come from similarity ("almuerzo casero" finds "corrientazo"), so a list of terms matters less.

| Option | Advantages | Disadvantages |
|---|---|---|
| One text (`query`) | Simplest schema. One embedding per search | Words the embedding misses need another round |
| A list of terms (`terms`) | Claude adds synonyms in one call | One embedding per term, or one for all terms joined. Needs a cap |

*Recommendation:* one text.

### 7. The agent loop

| Option | Advantages | Disadvantages |
|---|---|---|
| The SDK's `toolRunner` with `betaZodTool` | Less code: the SDK runs the loop and validates inputs. Has `max_iterations` | A beta helper. Streaming the final text, checking citations, the time budget, and logs without text all mean hooking into it |
| A manual loop with streaming, using `zod` for the schemas and validation | Full control of streaming, limits, citations, and logs, in plain code. No beta helper | About 30 to 40 more lines |

*Recommendation:* a manual loop with streaming, using `zod` for the schemas.

### 8. The selected category

| Option | Advantages | Disadvantages |
|---|---|---|
| Not sent to the related search or the assistant | Clear: results depend only on the text | A visitor in "Comida" who asks "¿cuál está abierto?" gets every category |
| Sent as a filter or as context | Respects what the visitor was browsing | Hidden input to the results. Harder to test |

*Recommendation:* not sent.

### 9. Unavailable products (if `add-product-availability` arrives first)

| Option | Advantages | Disadvantages |
|---|---|---|
| Left out of the related search and of `search_products` | Nothing that cannot be ordered is recommended | A visitor does not learn that a business usually sells it |
| Returned, marked "Agotado" | More information | Claude may recommend it anyway. More rules for the answer |

*Recommendation:* left out.

### 10. Metrics without text

| Option | Advantages | Disadvantages |
|---|---|---|
| None | Nothing to specify. The most private | Improving the tools depends only on questions written by hand |
| Counts only: tools used, rounds, errors, tokens. No text | Shows which tools are used and where answers fail, without knowing what anyone asked | A privacy decision to specify. Logs kept under the 30-day retention |

*Recommendation:* counts only.

### Facts the agent checks before the design

- Whether API Gateway HTTP APIs can stream a response, and the alternatives (question 3).
- The API Gateway timeouts, and the Lambda's: `infra/template.yaml` sets `Timeout: 10`, which a Claude Sonnet 5.5 answer with 4 tool rounds may not fit.
- Whether HTTP API throttling is per route or per client (question 5).
- The pgvector version in Aurora PostgreSQL 17.11 (`infra/template.yaml`), that the migration user can create the extension, and the `unaccent` extension for "cafe" and "Café".
- Voyage AI: the current free tier, whether it uses API data for training and how to opt out, its multilingual models, their dimensions, and their limits.
- How Claude Sonnet 5.5 refusals, and the server-side fallback, behave while streaming with tools.
- That the JSON Schema produced by `zod` 4 fits strict tools: `additionalProperties: false` and every property required.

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

- `semantic-search`: embeddings stored in Aurora with the model that computed them, the related-by-meaning route, and the hybrid search that the related search and the assistant's tools share.
- `directory-assistant`: the assistant route and its streaming, its tools and their contracts, grounding of citations, limits, failures, and privacy.

### Modified Capabilities

- `directory`: "Search" (highlighting, the related search while typing, which replaces the scenario "No request while typing", and Enter asks the assistant), "Screen layout" (the invitation row or answer, "Coincidencias", and "Relacionados por significado"), "Full list" (becomes "Coincidencias"), "Interface text" (the new Spanish texts), and "Deliberate exclusions" (search on the server and by description, and products with prices on assistant cards).
- `infrastructure`: "Backend deployment" (the two routes, and how the answer streams, after question 3), "Least privilege and secrets" (the Voyage AI key in SSM), "Catalog storage" (the embedding column of `products`), and "Deliberate exclusions" (throttling of the two routes).
- Depending on open question 1: `business-catalog` ("Publishing a catalog", "Catalog promotion", and "Deliberate exclusions") and `business-import` (businesses' embeddings at import).

## Impact

- **Backend:** a migration with the next free number when implemented (`add-store-open-status` and `add-product-availability` both propose `010`) that creates the `vector` extension and adds embedding columns to `businesses` and `products`; a Voyage AI client over `fetch`; the related search's handler, service, and repository; the assistant's handler, a service with the streaming agent loop and its limits, the three tools defined with `zod` schemas, and their repository; `backend/src/domain/openStatus.ts` copied from the frontend's; eval scripts with their cases; and `infra/template.yaml` (the routes, their throttling, the SSM parameter, and its permission). Publishing, promotion, and import change according to open question 1.
- **Frontend:** `SearchInput` (Enter), `Directory` (the three levels), the highlight function, a query hook for the related search with a debounce and cancellation, a hook that reads the streamed answer, the answer and its cards, skeletons, the invitation row, `NoResults`, and `strings.ts`.
- **Dependencies:**
  - `zod` for the backend. `@anthropic-ai/sdk` 1.8.0 declares it as an optional peer dependency (`^3.25.0 || ^4.0.0`), and its `betaZodTool` helper imports `zod/v4`. Version 4.6.7 is already in `pnpm-lock.yaml` as a dependency of development tools (`eslint-plugin-react-hooks` and the OpenSpec CLI), so the lockfile gains no new package. The Lambda bundle grows by the part of `zod` the tools import.
  - Voyage AI, a new external service, called without an SDK.
  - Claude Sonnet 5.5, a new row next to Claude Haiku 5.5 under "Anthropic API".
  - The pgvector extension of Aurora PostgreSQL.

  All are recorded in `docs/dependencies.md` in this change.
- **Depends on `add-store-open-status`,** which is not approved yet. This change is implemented after that change is archived, and reads its `closed_on` column and the requirement "Store open status".
- **Interplay with `add-product-availability`** (open on its own branch): if it is archived first, the related search and `search_products` follow open question 9. Otherwise that change adds the rule.
- **Cost and the database:** the assistant costs about US$0.024 per question with Claude Sonnet 5.5 (estimated, to be measured with the eval). The related search costs one short Voyage AI embedding per pause, within the free tier to be checked. Both routes read the database on every request and cannot share a cached copy, so they do not fit the idea of pausing `prod` behind a cache (`docs/ideas/cache-public-reads.md`) without a fallback. `prod` keeps a minimum capacity above zero today ("Database capacity and cost").
