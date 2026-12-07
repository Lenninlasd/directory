# Proposal: Directory assistant

## Why

Residents ask questions the directory cannot answer today: "¿qué comida rápida está abierta ahora?", "¿dónde venden pizza hawaiana?", "el corte de barba más barato". The search field matches only names and categories in the browser, while the answers live in data the site already has: published catalogs with prices, opening hours, and descriptions. Now that store pages publish catalogs (archived `add-store-page`), an assistant that reads that data and answers in Spanish is the next step. The owner chose an agent with tools over a search field that only turns a question into filters, because some questions need chained searches, such as finding lunch products and then reading each business's description for delivery (answers of 2026-12-06).

## What Changes

- **One field, two functions.** The directory's search field keeps filtering the list in the browser while the visitor types, as today, with no request. Pressing Enter, or the search key of a phone keyboard, sends the text to the assistant. Its short written answer, with cards of the businesses it cites, takes the place of the list until the visitor clears the field. When the filter finds nothing, the empty state invites the visitor to press Enter and ask.
- **Cards from the database.** The cards are built from stored data, never from the model's text, so names, prices, hours, and WhatsApp numbers are always the stored ones. A card opens what a tile opens: the store page for a business with a published catalog, the detail dialog otherwise.
- **A public route.** A new route takes the question and returns the answer and the ids of the businesses it cites. Each request runs an agent loop inside the Lambda: Claude chooses among three read-only tools, the backend runs them, and Claude answers from their results.
- **Three read-only tools,** each backed by fixed, parameterized SQL written in the repository. Claude fills only their validated inputs, and never writes SQL:
  - `search_businesses`: by text, category, and, when asked, only businesses that are open now.
  - `search_products`: published products by text, ordered by relevance or by price, lowest first.
  - `get_business`: one business's description, hours, open status, location summary, and whether it has a physical store.

  No tool writes anything, calls an editing route, or returns a private field (business-import spec).
- **Exact facts come from code, not from the model.** The open status uses "Store open status" from `add-store-open-status`: Colombia time, the stored hours, and a closing for the day, with four results (open, closed, closed today, no hours). Ordering by price happens in SQL, which leaves out products with no price and never mixes currencies.
- **Grounded answers.** The answer may cite only businesses that a tool returned while answering. The backend drops any other citation.
- **Limits and failures.** Bounded question length, tool rounds per answer, and time per request. A question that is not about the directory gets an answer saying the assistant only searches the directory. When the model fails or a limit is reached, the visitor sees a Spanish error message, and the field keeps filtering as today.
- **Privacy.** The question and the answer live only in the page's memory: they survive a visit to a store page, since the directory stays mounted while a store page shows (`router.tsx`), and they are lost on reload. The server stores nothing, and its logs never contain the text of a question or an answer. The directory still collects no personal data, and "Analytics and usage tracking" stays excluded.
- **Rate limiting** on the new route, since it is the first public route that costs money per request.
- **An eval set** of about 22 questions (by product, hours, price, chained, missing data, and off-topic), run against fixed data and a fixed clock by a script, never by the tests, like the opening hours eval. Each case records the tools called in order, the number of tool rounds, the tokens, and the cost, so later decisions about tools rest on measurements. A new tool, or a new field of a tool, is its own change, measured with the eval before and after.
- **Deliberate exclusions.** In `directory`, the row "Search on the server, typo-tolerant search, search by location summary or description" changes: the field still filters in the browser while typing, and the assistant searches on the server, including descriptions. The note "Products and prices are shown only on the store page" changes too, since an assistant card can show the product and price it cites. In `infrastructure`, the row "Web Application Firewall, rate limiting, DDoS-specific configuration" changes to allow throttling of the assistant route only.

### Owner decisions (2026-12-06)

- **Option (b), an agent with tools,** over a search field that only turns a question into filters (option (a)) and over a fixed two-call pipeline. The owner accepted the higher cost and latency per question: about US$0.001 and several seconds with Claude Haiku 5.5, estimated, to be measured with the eval.
- **One field, two functions,** over replacing the instant filter with the assistant. A full replacement would make every lookup by name cost money, take seconds, and fail whenever the model fails.
- **Depend on `add-store-open-status`** for the definition of "open now", instead of defining it again here, so the assistant and the store page never disagree.
- **Copy the open status function into the backend** (`backend/src/domain/`), with both copies tested against the scenarios of "Store open status". A shared workspace package, or asking `add-store-open-status` to place the function in shared code, were discarded for now: the function is small and pure, and the spec is the shared source of truth.
- **Add `zod`** to define each tool once: the JSON Schema sent to Claude, the validation of the input, and the TypeScript type. The agent recommended writing these three by hand, as `openingHoursPrompt.ts` does (about 60 more lines for three tools, and no new package). The owner chose `zod` (AGENTS.md hard boundary 5: recorded in `docs/dependencies.md` in this change).

### Proposed by the agent, to review with the change

- The empty state of the filter invites the visitor to ask the assistant, since that is the moment the filter by name has failed.
- The answer takes the place of the list until the field is cleared, so the filter and the answer never show at the same time.
- The answer lives only in the page's memory, with no `sessionStorage`: simpler and more private, and it already survives a visit to a store page.
- The route's body is a list of messages that, in this change, accepts exactly one question. A conversation (open question 1) can then be added later without breaking the route's contract.

## Open questions

To read and decide before the specs are written. Each lists the options with their advantages and disadvantages, and the agent's recommendation.

### 1. A single question, or a conversation

The owner leans toward a single question for now. Either way the agent can chain several tools inside one answer; the question is only whether a visitor can ask a follow-up that relies on the earlier answer ("¿y cuál de las dos está abierta?").

| Option | Advantages | Disadvantages |
|---|---|---|
| **Single question.** Each Enter is a new, independent question | One state for the field: typing again goes back to filtering. Cost per question stays flat. Nothing is kept between questions. Each eval case is one question. Fewer requirements | No follow-ups: the visitor rewrites a full question ("¿cuál pizzería con pizza hawaiana está abierta?"). Adding a conversation later is its own change |
| **Conversation.** Follow-ups use the earlier turns | Natural refinement of results. Matches what people expect from an "asistente" | The field needs a conversation mode, with the filter paused while it lasts. Each turn resends the whole history, so cost grows. A turn limit is needed. More text kept in the tab. Multi-turn eval cases |

*Recommendation:* a single question in this change, with the route's body ready for a conversation later (proposals above).

### 2. Length of the answer and number of cards

| Option | Advantages | Disadvantages |
|---|---|---|
| Short: 2 to 4 sentences, up to 5 cards | Fast to read on a phone. Fewer output tokens. Less room to invent | Questions with many matches show only the best ones |
| Free length | Fuller answers | Slower, costlier, more text to check, and the cards get buried |

*Recommendation:* short, with up to 5 cards.

### 3. Spanish texts

The field's placeholder and accessible name, the waiting message, the error message, the off-topic answer, and the invitation in the empty state.

| Option | Advantages | Disadvantages |
|---|---|---|
| The owner writes them | The owner's voice from the start | Slower to get to the specs |
| The agent drafts them, the owner corrects | Specs can be written at once | Needs a careful review of tone |

*Recommendation:* the agent drafts them in the spec delta, quoted exactly, for the owner to correct.

### 4. Limits

Proposed values: 300 characters per question (as the opening hours interpretation), 4 tool rounds per answer, and a time budget under the API Gateway timeout (to be checked). With a conversation, also about 10 turns.

| Option | Advantages | Disadvantages |
|---|---|---|
| Strict limits | Predictable cost and wait. A runaway loop ends fast | Some chained questions may not finish and fall back to the error message |
| Loose limits | More questions fully answered | Slower answers, higher cost, and abuse costs more |

*Recommendation:* the proposed values, adjusted with the eval's counts of tool rounds.

### 5. Cost control

| Option | Advantages | Disadvantages |
|---|---|---|
| A monthly spending limit on the Anthropic account | A hard ceiling: the model stops being called once it is reached | Lives outside AWS and outside the repository. When reached, the assistant fails until the next month |
| A budget alarm in AWS | Warns before the bill grows | Today an exclusion of `infrastructure` ("Cost budgets and billing alarms"). Warns, does not stop. Does not see the Anthropic bill |
| Both | Ceiling and warning | Two places to configure |
| Neither | Nothing to set up | Abuse of the route has no ceiling except the throttling |

*Recommendation:* the Anthropic spending limit now, recorded in the infrastructure notes. The AWS alarm later, in its own change.

### 6. Rate limiting: per route or per visitor (to be verified)

The agent believes API Gateway HTTP APIs throttle per route, for all visitors together, not per visitor. To be checked in the AWS documentation before the design.

| Option | Advantages | Disadvantages |
|---|---|---|
| Throttling of the route (HTTP API) | One line of configuration. Caps the total cost per second | One abuser can use up the quota for everyone, and the assistant fails for all. The instant filter still works |
| Per visitor: WAF rate rules, or usage plans (REST API only) | Isolates abusers | WAF is an exclusion with its own cost. Moving to a REST API changes the infrastructure |

*Recommendation:* throttling of the route in this change, since the field degrades to the instant filter. Per-visitor limits only if abuse appears.

### 7. Streaming

| Option | Advantages | Disadvantages |
|---|---|---|
| Whole answer after a waiting state | Simple route and client. Citations are checked before anything shows | The visitor waits several seconds with no text |
| Text appears as it is written | Feels faster | Needs checking what API Gateway and Lambda support. Citations can only be checked at the end, so text may show before a citation is dropped |

*Recommendation:* the whole answer in this change.

### 8. Search input of the tools

| Option | Advantages | Disadvantages |
|---|---|---|
| One text (`query`) | Simplest schema | The SQL matches words literally. Synonyms need several tool rounds |
| A list of terms (`terms`), joined with OR | Claude adds synonyms in one call ("hamburguesa", "salchipapa", "perro caliente"). Fewer rounds | A long list may match too much. Needs a cap on the number of terms |

*Recommendation:* a list of terms, at most 6.

### 9. The agent loop

| Option | Advantages | Disadvantages |
|---|---|---|
| The SDK's `toolRunner` with `betaZodTool` | Less code: the SDK runs the loop and validates inputs. Has `max_iterations` | A beta helper. Checking citations, the time budget, and logs without text means hooking into it |
| A manual loop, with `zod` for the schemas and validation | Full control of limits, citations, and logs, in plain code. No beta helper | About 30 to 40 more lines |

*Recommendation:* a manual loop, with `zod` for the schemas.

### 10. Model

Estimated cost per question, from the same token estimate (about 9,000 input and 600 output tokens):

| Option | Advantages | Disadvantages |
|---|---|---|
| Claude Haiku 5.5, about US$0.001 | Already approved and used for opening hours. Cheapest and fastest | May choose tools less well in chained questions |
| Claude Sonnet 5.5, about US$0.024 | Better judgment in chained questions | About 20 times the cost. A new row in `docs/dependencies.md` |
| Claude Opus 5.5, about US$0.048 | The most capable | About 40 times the cost, and slower |

*Recommendation:* start with Haiku 5.5 and move up only if the eval shows failures that a better model fixes.

### 11. The selected category

| Option | Advantages | Disadvantages |
|---|---|---|
| Not sent. The category filter hides while an answer shows | Clear: the answer depends only on the question | A visitor in "Comida" who asks "¿cuál está abierto?" gets every category |
| Sent as context | Respects what the visitor was browsing | Hidden input to the answer. Harder to test |

*Recommendation:* not sent.

### 12. Unavailable products (if `add-product-availability` arrives first)

| Option | Advantages | Disadvantages |
|---|---|---|
| Left out of `search_products` | The assistant never recommends what cannot be ordered | A visitor does not learn that a business usually sells it |
| Returned, marked "Agotado" | More information | Claude may recommend it anyway. More rules for the answer |

*Recommendation:* left out.

### 13. Metrics without text

| Option | Advantages | Disadvantages |
|---|---|---|
| None | Nothing to specify. The most private | Improving the tools depends only on questions written by hand |
| Counts only: tools used, rounds, errors, tokens. No text | Shows which tools are used and where answers fail, without knowing what anyone asked | A privacy decision to specify. Logs to keep under the 30-day retention |

*Recommendation:* counts only.

### 14. Data for the eval

| Option | Advantages | Disadvantages |
|---|---|---|
| A small invented set of businesses and catalogs | Fixed, versioned in the repository, with known answers | May miss how real catalogs are written |
| A copy of `dev` data | Real wording | Changes with every import, so expected answers go stale. Real business data in the repository |

*Recommendation:* an invented set, shaped after the real catalogs. The owner should share how many businesses have a published catalog in `dev` today, and what their products look like.

### 15. Order of work

| Option | Advantages | Disadvantages |
|---|---|---|
| Approve and implement `add-store-open-status` first, then finish this change's specs | This change's deltas start from a stable "Store open status" | This change waits |
| Write both changes' specs in parallel | No waiting | If "Store open status" changes during review, this change follows |

*Recommendation:* approve `add-store-open-status` first. This change's specs can be written meanwhile, since they only reference that requirement.

### Facts the agent checks before the design

- The API Gateway timeout for an HTTP API and the Lambda's timeout, to set the time budget.
- Whether HTTP API throttling is per route or per client (question 6).
- Whether the Aurora PostgreSQL version supports the `unaccent` extension, so "cafe" finds "Café".
- That the JSON Schema produced by `zod` 4 fits strict tools: `additionalProperties: false` and every property required.

## Out of scope

- Changing how the field filters while typing: it still filters in the browser by name and category, with no request.
- Delivery, payment methods, reviews, and ratings: they stay excluded, and the assistant says it does not know rather than guessing. It may quote what a business's own description says.
- Taking or sending orders through the assistant. Orders stay on the store page.
- Searching by location or distance ("cerca de la torre 3").
- Storing questions or answers, user accounts, analytics, or logs with the text of questions or answers.
- Tools that write, and admin actions through the assistant.
- Managed Agents or any other hosted agent service: the loop runs in the existing Lambda.
- Languages other than Spanish, and voice input.

## Capabilities

### New Capabilities

- `directory-assistant`: the assistant route, its tools and their contracts, grounding of citations, limits, failures, privacy, and the answer with its cards.

### Modified Capabilities

- `directory`: "Search" (Enter asks the assistant), "Screen layout" (the answer takes the place of the list), "Full list" (the empty state invites the visitor to ask), "Interface text" (the new Spanish texts), and "Deliberate exclusions" (search on the server and by description through the assistant, and products with prices on assistant cards).
- `infrastructure`: "Backend deployment" (the new route) and "Deliberate exclusions" (throttling of the assistant route).

## Impact

- **Backend:** a handler and route in `app.ts`, an assistant service with the agent loop and its limits, the three tools defined with `zod` schemas, a repository with their SQL through `dataApi.ts`, `backend/src/domain/openStatus.ts` copied from the frontend's, an eval script with its cases, and `infra/template.yaml` (the route and its throttling). The design decides whether the search needs a migration, for example a full-text index or the `unaccent` extension, checked against the Aurora PostgreSQL documentation first.
- **Frontend:** `SearchInput` (Enter), `Directory` (the answer in place of the list), `NoResults` (the invitation to ask), an API function and a mutation hook for the route, the answer and its cards, and `strings.ts`.
- **Dependencies:** `zod` for the backend. `@anthropic-ai/sdk` 1.8.0 declares it as an optional peer dependency (`^3.25.0 || ^4.0.0`), and its `betaZodTool` helper imports `zod/v4`. Version 4.6.7 is already in `pnpm-lock.yaml` as a dependency of development tools (`eslint-plugin-react-hooks` and the OpenSpec CLI), so the lockfile gains no new package. The Lambda bundle grows by the part of `zod` the tools import. The "Anthropic API" row of `docs/dependencies.md` adds this use. A model other than Claude Haiku 5.5 (open question 10) updates that row.
- **Depends on `add-store-open-status`,** which is not approved yet. This change is implemented after that change is archived, and reads its `closed_on` column and the requirement "Store open status".
- **Interplay with `add-product-availability`** (open on its own branch): if it is archived first, `search_products` follows open question 12. Otherwise that change adds the rule to the tool.
- **Cost and the database:** each question costs model tokens and wakes the database. The route cannot be cached, so it does not fit the idea of pausing `prod` behind a cache (`docs/ideas/cache-public-reads.md`) without a fallback. `prod` keeps a minimum capacity above zero today ("Database capacity and cost").
