# Proposal: Directory assistant

## Why

Residents ask questions the directory cannot answer today: "¿qué comida rápida está abierta ahora?", "¿dónde venden pizza hawaiana?", "el corte de barba más barato". The search field matches only names and categories in the browser, while the answers live in data the site already has: published catalogs with prices, opening hours, and descriptions. Now that store pages publish catalogs (archived `add-store-page`), the directory can search that data by meaning and answer in Spanish. The owner chose one smart search for that: when the visitor stops typing, or presses Enter, the backend retrieves the related businesses and products, and an assistant, an agent with tools, answers from them, calling its tools when the retrieved data is not enough. Some questions need chained searches, such as finding lunch products and then reading each business's description for delivery (answers of 2026-12-06 and 2026-12-07).

## What Changes

- **The assistant's answer, and one list of results below it.**
  - **The results**, titled "Resultados": first the local filter, as today, updated on every key in the browser with no request, now highlighting the matched text; and after it up to 5 businesses the assistant cites, each business once.
  - **The answer**, above the results and with no title: 2 to 4 sentences, its text appearing as it is written. It starts when the visitor stops typing for 750 ms with 3 characters or more, or at once when they press Enter or the search key of a phone keyboard. Until a run starts, the section shows "Buscar con el asistente ↵". The assistant does not receive the selected category.
  - **The categories** with no results are disabled while the visitor searches, and typing selects "Todos".
- **Example questions in the search field.** Until the visitor first focuses the field, its placeholder types example questions one after another, so visitors discover that they can ask. They are help text only: they start no run and cost nothing.
- **One smart search, one route.** The pause and Enter call the same frontend function and the same public route, which retrieves first and then runs the agent ("How a search works"). No list of results by meaning exists without the assistant: "Relacionados por significado" and its route, from the previous version of this proposal, are removed.
- **Retrieval before the agent (RAG).** Before the first call to Claude, the route embeds the question and runs the hybrid search once, for the businesses and published products related to it above a minimum similarity tuned with the eval. Claude receives them with the question, answers from them when they are enough, and calls its tools when they are not.
- **One question at a time.** Each run answers one independent question. There are no follow-up questions in this change.
- **Embeddings in Aurora, one source of truth.** Businesses and published products get an embedding column in their own rows (pgvector), with the model that computed it. There is no separate vector store to keep in sync. Embeddings come from Voyage AI, with its key in SSM. For now the account keeps its free tokens and does not opt out of training, so Voyage AI may use the text it receives to train its models.
- **Each environment computes its own embeddings.** A command run from a person's machine recomputes every embedding of one environment: a few requests to Voyage AI, under a cent. It is run by hand in an environment after each import or promotion there. Publishing, promotion, and import do not change, and promotion copies no embedding, so `dev` can try another model or text without touching `prod`. Until the command runs, new or changed rows are missing or out of date in the retrieval and the tools' searches. The minimum similarity is tuned again whenever the embedding model changes.
- **Hybrid search.** The retrieval step and the assistant's tools search by meaning (pgvector) and by words (PostgreSQL full-text search), and merge both rankings in one SQL statement, written once and shared.
- **Cards from the database.** Each cited business reaches the browser as a card built from stored data, never from the model's text, so names and prices are always the stored ones. The browser shows it as a tile of the results, which opens what any tile opens and adds the product and price cited.
- **Retrieved cards when the assistant cannot answer.** If Claude fails, declines, or reaches a limit, or the monthly spending limit is reached, the same response brings the businesses the retrieval found, as cards that join the results, under a Spanish notice that the assistant is not available. If the retrieval found nothing, the visitor sees the Spanish error message. The local filter keeps working in every case.
- **The assistant streams through a REST API.** API Gateway HTTP APIs cannot stream a response, so the assistant route goes through an API Gateway REST API with response streaming, with its own URL and CORS. The current HTTP API gains no route.
- **A manual agent loop with streaming,** in plain code, with `zod` for the tools' schemas and input validation. The loop runs the retrieval, streams the final text, checks the citations, keeps the limits and the time budget, and writes the log of counts.
- **Three read-only tools,** each backed by fixed, parameterized SQL written in the repository. Claude fills only their validated inputs, and never writes SQL. Each search takes one text (`query`), since synonyms come from similarity:
  - `search_businesses`: by text, category, and, when asked, only businesses that are open now.
  - `search_products`: published products by text, ordered by relevance or by price, lowest first.
  - `get_business`: one business's description, hours, open status, location summary, and whether it has a physical store.

  No tool writes anything, calls an editing route, or returns a private field (business-import spec).
- **Exact facts come from code, not from the model.** The open status uses "Store open status" from `add-store-open-status`: Colombia time, the stored hours, and a closing for the day, with four results (open, closed, closed today, no hours). Ordering by price happens in SQL, which leaves out products with no price and never mixes currencies.
- **No sold-out products in this change.** Product availability (`add-product-availability`) is not archived, so the retrieval and the tools return every published product, as the store page does today. When that change is archived, it adds the rule to the assistant: the retrieval and `search_products` keep a sold-out product marked "Agotado", the assistant never offers it as one to order, and one eval case asks for it (owner decision of 2026-12-08).
- **Grounded answers.** The answer may cite only businesses that the retrieval or a tool returned in the same run. The text streams, the backend checks the citations at the end, and the cited businesses show only once they are checked. A citation the backend drops never becomes a card.
- **Limits.** Questions of 3 to 300 characters, at most 4 tool rounds and 6 tool calls per run, an input-token budget per run, and a time budget under the timeouts of API Gateway and the Lambda. A question that is not about the directory gets an answer saying the assistant only searches the directory.
- **Cost control.** Every pause with 3 characters or more is a paid run, so runs are limited before they start, while they run, and all together ("Cost control").
- **Privacy.** What the visitor types is sent to Voyage AI and to Anthropic after every pause of 750 ms with 3 characters or more, and on Enter. That includes half-typed text and names that the local filter already found. For now Voyage AI may keep it to train its models, and the `directory` spec says so where it promises to collect no personal data. The server stores nothing: no question, embedding, retrieved result, or answer is cached on the server. The assistant's logs hold only counts: trigger, tools used, rounds, errors, fallbacks, and tokens. They never hold the text of a question, an answer, or a tool's input or result, and they follow the 30-day retention of the Lambda logs. The answer lives only in the page's memory: it survives a visit to a store page, since the directory stays mounted while a store page shows (`router.tsx`), and it is lost on reload. The directory still collects no personal data, and "Analytics and usage tracking" stays excluded.
- **Rate limiting** on the new route, the first public route that costs money per request: strict throttling for all visitors together. One abuser can use up the quota for everyone, while the local filter keeps working. Per-visitor limits are their own change, only if abuse appears.
- **A spending ceiling on Anthropic.** The owner sets a monthly spending limit on the Anthropic account, and Voyage AI's own limits if it offers them, and `infra/README.md` records them under "One-time manual setup". When the Anthropic limit is reached, the assistant shows the retrieved cards with its notice until the next month. "Cost budgets and billing alarms" stays an exclusion of `infrastructure`.
- **An eval set** of about 22 assistant questions (by product, hours, price, chained, missing data, and off-topic), plus cases for the retrieval and its minimum similarity, run against a small invented set of businesses and catalogs and a fixed clock, by a script, never by the tests, like the opening hours eval. Some cases are answerable from the retrieved context alone, and others need a tool: "abiertas ahora" needs `search_businesses` with the open-now filter, "la más barata" needs `search_products` ordered by price, and "horario" needs `get_business`. Each case records whether a tool was called and which ones in order, the number of tool rounds, the tokens, the cache reads, and the cost. A new tool, or a new field of a tool, is its own change, measured with the eval before and after.
- **Deliberate exclusions.** In `directory`, the row "Search on the server, typo-tolerant search, search by location summary or description" changes: the local filter stays in the browser, and the assistant searches on the server, including descriptions. The note "Products and prices are shown only on the store page" changes too, since a tile can show the product and price the assistant cites. In `infrastructure`, the row "Web Application Firewall, rate limiting, DDoS-specific configuration" changes to allow throttling of the assistant route only.

## How a search works

### What the visitor sees

1. The visitor types. "Resultados" updates on every key, with the matched text highlighted, and the categories with no results are disabled.
2. While the text has 3 characters or more and no run has started for it, the place of the answer, above the results, shows "Buscar con el asistente ↵".
3. After 750 ms without typing, or at once on Enter, a run starts and a skeleton takes that place. While a tool runs, the skeleton shows a short status line, such as "Buscando en el directorio…" or "Revisando horarios…".
4. The answer's text replaces the skeleton and appears as it is written.
5. When the run ends and the backend has checked the citations, the cited businesses that were not in the results are added at the end, and their categories are enabled. A cited product shows on its business's tile.
6. Typing again removes the answer and what it added at once, selects "Todos", and starts over from step 1. Clearing the field removes everything.

The answer comes before the results (owner decision of 2026-12-11), so it is read first. Its place keeps a minimum height from the start, so a short answer does not push the tiles down.

### From typing to the answer

In the browser:

1. Every key updates the field and the results.
2. A 750 ms timer restarts on every key. When it fires, or on Enter, which also clears it, the frontend calls one function, `askAssistant(text)`.
3. `askAssistant` turns the text into a key ("Triggers, deduplication, and cancellation"). A key under 3 characters, or equal to the current one, starts nothing. Otherwise it becomes the current question.
4. A TanStack Query query, keyed by that key, posts the question to the assistant route with the query's `AbortSignal`, and reads the stream into the query's data.

In the assistant route:

5. The handler validates the body with `zod`: one question of 3 to 300 characters, and its trigger (pause or Enter) for the logs.
6. The service embeds the question with Voyage AI (`input_type` `query`) and runs the hybrid search once: up to 6 businesses above the minimum similarity, each with the published product that matched, if one did.
7. It calls Claude with the cached system prompt and tools, and one message holding the question and the retrieved context, marked as data.
8. If Claude calls tools, the loop validates each input, runs the fixed SQL, and calls Claude again with the results, within the limits. Before each new call, it stops if the stream to the visitor has closed.
9. The handler streams the status lines and the answer's text as they come.
10. The service checks the citations against the businesses returned in this run, builds their cards from stored rows, and the handler sends them as the last event.
11. If Claude fails or declines, or a limit stops the run, it sends instead up to 5 retrieved cards with the notice, or the error when nothing was retrieved.
12. It writes one log line of counts.

### Streaming and loading states

| The place of the answer shows | When |
|---|---|
| Nothing | The text has fewer than 3 characters. |
| "Buscar con el asistente ↵" | No run has started for the text yet, during the 750 ms pause. |
| A skeleton, with a status line while a tool runs | A run started and no text has arrived. |
| The answer's text, growing | The text streams. No cited business shows yet. |
| The answer's text, with its businesses in the results | The run ended and the citations were checked. |
| The notice, with the retrieved businesses in the results | Claude failed or declined, or a limit or the spending limit stopped the run, and the retrieval found businesses. If text had already appeared, the notice replaces it, since its citations were never checked. |
| The Spanish error message | The route failed or was throttled, or the run failed and nothing was retrieved. Enter tries again. |

Screen readers hear the answer once, when it is complete. A skeleton, a growing text, and an answer replaced before it ends are never announced.

## Architecture

### Backend

- **The assistant route,** in an API Gateway REST API with response streaming. Its own handler writes the stream outside the Express app, in its own Lambda with its own timeout.
- **The search by meaning:** the Voyage AI client over `fetch`, and one hybrid search repository with a single parameterized SQL statement, shared by the retrieval step and by `search_businesses` and `search_products`.
- **The agent service:** the retrieval step, the loop and its limits, the tools' `zod` schemas, the citation check, the cards, the fallback, and the log line. It imports no Lambda or Express code.
- **The tools' repositories:** fixed SQL. `get_business` and the open-now filter use the open status function copied into `backend/src/domain/`.
- **The embeddings command,** as before.

### Responsibilities

| Part | Does | Never |
|---|---|---|
| Frontend | The local filter and its highlight, the 750 ms timer and Enter, the single entry function and its key, one query per key, and drawing the stream, the cards, the fallback, and the error | Calls Voyage AI or Anthropic, or builds a card from the model's text |
| Assistant handler | Parses the body, calls the service, writes the events to the stream, and notices a closed stream | Holds business logic |
| Retrieval | Embeds the question and runs the hybrid search once | Calls Claude, or puts hours or an open status in the context |
| Agent service | Runs the loop, the limits, and the tools, checks the citations, and builds the cards, the fallback, and the log line | Runs SQL written by the model, or trusts the model's text for a fact |
| Tools | Run fixed, parameterized SQL, with the open status and the price order in code and SQL | Write anything, or return a private field |
| Claude | Decides whether the retrieved context answers the question, chooses tools, and writes 2 to 4 sentences | States anything that the retrieval or the tools did not return |

## Triggers, deduplication, and cancellation

- **One entry function.** The pause and Enter both call `askAssistant(text)`. Enter also clears the pending timer, so one Enter never starts a second run 750 ms later.
- **Equivalent questions.** The key is the text trimmed, with inner spaces collapsed, in lowercase, without accents, and without leading or trailing punctuation (¿ ? ¡ ! . ,). "¿Pizza hawaiana?" and "pizza hawaiana" are one question.
- **Reuse.** Equal keys share one query. Enter while a run for the key is in progress, or after it answered, starts nothing new and shows that run. Enter after a failed run tries it again once.
- **Cancellation in the browser.** A new key leaves the previous query with no observer, and TanStack Query aborts its signal, which closes the request. Anything that arrives late for an old key is written to that key, never to the one on screen, so an older answer never replaces a newer one.
- **Cancelling is not stopping.** Closing the request does not stop the Lambda, and the calls it already made to Voyage AI and Anthropic are billed. Before each new call to Claude, the loop stops if the stream is closed. That saves later rounds only, and only if the Lambda notices the closed stream ("Still to check during implementation").
- **No automatic retries or refetches.** The assistant's query turns off the app's 2 retries ("Loading failures") and TanStack Query's refetch on window focus and on reconnect. A failed run costs one run.
- **Reuse window.** An answered key is reused for 2 minutes, then asked again, and every answer is dropped when the page reloads. An answer's hours and open status are at most 2 minutes old.

## Cost control

Every pause with 3 characters or more is a paid run (owner decision of 2026-12-07), including names that the local filter already found and half-typed text. Costs are controlled first by not starting runs, then by limiting each run, then by capping all runs together.

- **Before a run:** the 3-character minimum, the key of equivalent questions, the reuse in the browser, and no automatic retries or refetches.
- **Within a run:**
  - Retrieval first, so a simple question needs one call to Claude instead of two.
  - Adaptive thinking at `effort: "low"`.
  - Prompt caching of the system prompt and tools, and of the conversation between rounds.
  - At most 4 tool rounds and 6 tool calls, an input-token budget, and a time budget.
  - One embedding per distinct text.
  - The stop on a closed stream.
- **All runs together:** the route's throttling, and the monthly spending limit on the Anthropic account. Past that limit the visitor sees the retrieved cards.
- **No cache on the server.** A cache of questions, embeddings, retrieved results, or answers on the server would store what visitors type, which "Privacy" rules out. A cache in the Lambda's memory is also long-lived state between invocations (AGENTS.md). Equivalent questions are reused only in the browser that asked them.
- **Fresh data.** The retrieved context holds no hours and no open status. The tools compute them when called, so no reuse serves an open status older than the 2-minute window in the browser.
- **Estimate, to be measured with the eval.**
  - A run that needs no tool: about US$0.008 to US$0.011, for about 4,000 input tokens (half of them the cacheable prefix) and 300 output tokens.
  - A run with one tool round: about US$0.013 to US$0.022.
  - A search costs one run per pause, and how many pauses a search takes is unknown until the logs count runs by trigger.

  The previous version estimated US$0.024 per question asked with Enter.
- **Measured from the logs:** runs by trigger, tool rounds, tokens, cache reads, and fallbacks. If runs per search turn out too costly, starting after a pause only when the local filter finds nothing, the alternative discarded on 2026-12-07, is a small change of its own, and so is a longer pause.

## Changes from the previous version

The version of commit `878d3c8` (2026-12-07) had two levels of search by meaning. This version:

- **Removes "Relacionados por significado"** and its route in the HTTP API, with its throttling, its 6 results, and its rule of not repeating businesses from "Coincidencias".
- **Starts the assistant after every 750 ms pause,** not only on Enter, which reverses decision R3.
- **Adds the retrieval step** before the first call to Claude, and keeps hours and open status out of the retrieved context.
- **Adds the retrieved cards** for when Claude cannot answer, including when the spending limit is reached.
- **Changes the invitation row** to "Buscar con el asistente ↵", shown only until a run starts.
- **Moved "Asistente" below "Coincidencias",** until 2026-12-11, when the answer went back above one list of results.
- **Narrows the category rule.** It filters the results, the only list left, and the assistant still does not receive it.
- **Adds cost controls:**
  - The key of equivalent questions and the reuse in the browser.
  - No retries or refetches.
  - The cap on tool calls and the input-token budget.
  - Prompt caching and reserved concurrency.
  - The stop on a closed stream and the trigger in the logs.
- **Keeps:**
  - Voyage AI and `voyage-4`, pgvector in Aurora, and the hybrid search.
  - Claude Sonnet 5.5, the three tools, the manual loop, and `zod`.
  - Streaming through the REST API, and cards from stored rows.
  - The privacy rules and the spending limit.

## Risks and limitations

- **Cost follows typing, not questions.** A visitor who pauses three times pays three runs, and a name lookup pays one. The spending limit stops the bill, and past it visitors get the retrieved cards with no answer until the next month.
- **Answers to half-typed text.** "piz" has 3 characters and starts a run. Answers start and are replaced while the visitor keeps typing, and "Buscar con el asistente ↵" shows only between keys.
- **Latency.** These are estimates, measured with the eval:
  - About 2 to 3 seconds from the pause to the first word when no tool is needed.
  - About 1.5 to 3 seconds more per tool round, plus a cold start.

  The previous related list arrived in under a second.
- **Billing goes on after cancelling.** See "Cancelling is not stopping".
- **A shared quota.** Throttling counts all visitors together, and pauses spend it faster than Enter did. A throttled request shows the error message, not the retrieved cards, since it never reaches the Lambda.
- **The retrieved context is partial.** Questions about all, the cheapest, or what is open now need a tool, and Claude has to choose it. The system prompt says so, and the eval measures it.
- **More text leaves the site.** Every pause sends what the visitor typed to Voyage AI and Anthropic.
- **Text in the context.** Business descriptions and catalogs reach Claude as data. They come from the team's import and reviewed catalogs, and the tools only read.
- **An experimental helper.** TanStack Query's `experimental_streamedQuery` may change in a minor version. The query may instead write the streamed parts with `setQueryData`, as decided in `design.md`.

## Owner decisions

2026-12-06:

- **An agent with tools** for the assistant, over a search field that only turns a question into filters and over a fixed two-call pipeline.
- **One field** for every level, over replacing the local filter. A full replacement would make every lookup by name cost money, take seconds, and fail whenever the model fails.
- **Depend on `add-store-open-status`** for the definition of "open now", so the assistant and the store page never disagree.
- **Copy the open status function into the backend** (`backend/src/domain/`), with both copies tested against the scenarios of "Store open status". A shared workspace package was discarded for now: the function is small and pure, and the spec is the shared source of truth.
- **Add `zod`** to define each tool once: the JSON Schema sent to Claude, the validation of the input, and the TypeScript type. The agent recommended writing these three by hand, as `openingHoursPrompt.ts` does. The owner chose `zod` (AGENTS.md hard boundary 5: recorded in `docs/dependencies.md` in this change).

2026-12-07, first:

- **Two levels of search by meaning (R3), superseded later that day by "One flow for the pause and Enter".** The cheap related search ran on its own while the visitor typed, and the assistant ran only on Enter. Running the assistant after every pause was discarded then: a visitor who pauses three times would start three answers, about US$0.07, and cancelling in the browser does not stop the work, or the bill, on the server.
- **Hybrid search with pgvector in Aurora, in this change,** so embeddings live in the same rows as the data they describe, with no second store to keep in sync.
- **Voyage AI for embeddings,** for its free tier, with its key in SSM.
- **Keep Voyage AI's free tokens without opting out of training, for now.** By default Voyage AI may use what it receives to train its models (terms of service, Section 3(iii)), and opting out needs a payment method and "may" void the free tokens. What visitors type, and the published catalogs, may train its models. Discarded: opting out with a payment method, which the agent recommended, and a provider inside AWS such as Amazon Bedrock, which changes the scope. Opting out later is a setting of the Voyage AI account and a payment method, with no change to the code.
- **Each environment recomputes all its embeddings,** over computing them when the text is written and copying them with promotion, which the agent recommended, and over computing them on demand inside a search. The owner chose it for simplicity: publishing, promotion, and import do not change, and `dev` can be tested without touching `prod`. Recomputing only what changed is its own change if the data grows.
- **The search by meaning covers businesses and products, with a minimum similarity,** as the agent recommended, over businesses only, which misses what catalogs sell, and over always taking the nearest rows, which brings unrelated businesses when nothing is related. Decided for the related search, it now applies to the retrieval step.
- **Sold-out products are returned, marked "Agotado",** over leaving them out, which the agent recommended, because the store page of `add-product-availability` also keeps a sold-out product in its place. Moved to `add-product-availability` on 2026-12-08.
- **Logs with counts only,** over no metrics, so the tools can be improved from how they are used without knowing what anyone asked.
- **Cost control: a monthly spending limit on the Anthropic account,** as the agent recommended, over an AWS budget alarm, which warns but stops nothing and does not see the Anthropic or Voyage AI bills. The alarm is its own change, later.
- **The selected category filters the lists, not the assistant.** The assistant does not receive it. Discarded: sending it to the assistant too, which would hide input from Claude, make its answers harder to predict and to measure with the eval, and miss a pizza asked for while "Barbería" is still selected. With "Relacionados por significado" removed, the category filters only "Coincidencias".
- **The four technical questions, with the agent's recommendations:**
  - A REST API with response streaming for the assistant route, over a Lambda function URL, a second public entry point with no throttling.
  - Throttling of the route, over WAF rate rules by IP, which `infrastructure` excludes, cost a monthly fee, and may block neighbors who share an IP.
  - A manual agent loop, over the SDK's beta `toolRunner`, which would need hooks for streaming, citations, the time budget, and the logs, and whose `betaZodTool` sends constraints that strict tools reject.
  - One text as the tools' search input, over a list of terms, which would need one embedding per term and a cap.
- **A single question,** no conversation.
- **A short answer:** 2 to 4 sentences, up to 5 cards.
- **The agent drafts the Spanish texts** in the spec delta, quoted exactly, for the owner to correct.
- **The proposed limits:** 300 characters, 4 tool rounds, a time budget under the timeouts.
- **Streaming:** the text appears as it is written.
- **Claude Sonnet 5.5** for the assistant, then estimated at about US$0.024 per question (about 9,000 input and 600 output tokens). "Cost control" has the estimate per run with retrieval first.
- **A small invented set** of businesses and catalogs for the eval.
- **Order of work:** approve and implement `add-store-open-status` first, then finish this change's specs.

2026-12-07, one smart search:

- **One flow for the pause and Enter, superseding R3.** After a pause without typing (450 ms, changed to 750 ms on 2026-12-08) with 3 characters or more, or on Enter, the same route retrieves and runs the agent, and the visitor always gets the assistant's answer. Discarded: keeping the two levels of R3; starting after a pause only when "Coincidencias" is empty, which the agent recommended so that lookups by name cost nothing; and a pause of about 1 second. The owner accepts that every such pause is a paid run, including names that "Coincidencias" already found and half-typed text, and that cancelling in the browser does not stop it.
- **No list by meaning without the assistant.** "Relacionados por significado" and its route are removed.
- **Retrieval before the agent (RAG),** with Claude deciding whether the retrieved data is enough or which tools to call, and chaining tools within the limits.
- **The retrieved cards with a notice when the assistant cannot answer,** as the agent recommended, over the error message alone, so the search by meaning still works when Claude fails or the spending limit is reached.
- **Every cited business gets its card, superseded on 2026-12-11 by one list of results,** as the agent recommended, over leaving out businesses already in "Coincidencias", since the card shows the cited product and price.
- **The invitation text "Buscar con el asistente ↵",** shown until a run starts.
- **"Asistente" after "Coincidencias", superseded on 2026-12-11,** as the agent proposed, over the answer above them, which the previous version proposed. A run now starts at every pause, so an answer above would push the local results down each time. A question with no local match shows a short empty state in "Coincidencias", so its answer is still near the top.
- **Keep the stack and rules already decided:**
  - Voyage AI and `voyage-4`, pgvector in Aurora, and the hybrid search.
  - Claude Sonnet 5.5, the three tools, the manual loop, and `zod`.
  - Streaming, and cards from stored rows.
  - The privacy and security rules, and the REST API for the stream.

2026-12-07, the agent's proposals, all accepted by the owner:

- Typing again removes the answer at once. Clearing the field removes everything.
- (Superseded on 2026-12-11.) The empty state of "Coincidencias" stays short while "Asistente" shows something, since the visitor still has something to look at.
- The highlight in "Coincidencias" ignores accents and case, as the filter does: "cafe" highlights "Café". It is a pure function that maps the normalized text back to the original letters.
- The key of equivalent questions, the 2-minute reuse, Enter trying a failed run again once, and no automatic retries or refetches ("Triggers, deduplication, and cancellation").
- Questions under 3 characters start nothing, by a pause or by Enter.
- A status line in the skeleton while a tool runs.
- The retrieved cards replace the text when a run fails after its text appeared, since its citations were never checked.
- Screen readers hear the answer once, when it is complete.
- The retrieved context holds only static data: names, categories, descriptions, products, and prices. Hours and the open status reach Claude only through its tools. ("Agotado" was in this list until 2026-12-08.)
- The retrieval returns up to 6 businesses, each with the product that matched, as the related search did.
- One embedding per distinct text within a run.
- Prompt caching of the system prompt and tools, and of the conversation between rounds.
- The loop stops before each new call to Claude if the stream to the visitor has closed.
- A reserved concurrency on the assistant's Lambda, next to the route's throttling. (Left out on 2026-12-11.)
- At most 6 tool calls per run, counting parallel calls, and an input-token budget, next to the 4 rounds.
- The log line adds the trigger, whether the run ended with the retrieved cards, and the cache reads.
- The assistant route's body is a list of messages that, in this change, accepts exactly one question, plus its trigger, so a conversation can be added later without breaking its contract.
- Voyage AI is called with Node.js's built-in `fetch`, with no SDK package.
- The embedding model is `voyage-4` with its default 1024 dimensions, with `input_type` `document` for stored text and `query` for what the visitor types. It is chosen over `voyage-4-lite` for quality, since the cost after the free tokens is cents (about US$0.09 per 100,000 embeddings of a question).
- No vector index while the tables hold hundreds of rows: an exact scan takes milliseconds and never misses a result. An HNSW index is its own change when the data grows.
- Claude Sonnet 5.5 runs with adaptive thinking, `effort: "low"` set explicitly, and `tool_choice: "auto"`. The default effort, `high`, thinks before almost every reply, which delays the first word. Forcing a tool returns a 400 on this model.
- A refusal (`stop_reason: "refusal"`) shows the retrieved cards with the notice, with no server-side fallback to another model. The server-side fallback retries only the `cyber` and `frontier_llm` categories, and a declined directory question would most likely fall under `general_harms`.
- The tools' `zod` schemas declare no constraint that strict tools reject (`minLength`, `maxLength`, `minimum`, `maximum`), and the service checks those limits after `zod` parses the input. The alternative is a small function that strips them from the JSON Schema. The SDK has one (`transformJSONSchema`), but it is internal and undocumented, and `betaZodTool` does not apply it.
- The assistant route has its own handler that writes the stream, outside the Express app. `serverless-http` cannot stream, and API Gateway returns a 500 when the Lambda behind a streaming integration does not answer in the streaming format.

2026-12-08:

- **A pause of 750 ms before the assistant starts,** over 450 ms, so that fewer runs start on half-typed text and the bill is lower. It adds 300 ms before the first word, which already takes about 2 to 3 seconds, and "Buscar con el asistente ↵" stays in view longer between words. Enter still starts a run at once. The logs' runs by trigger show whether it saves enough.
- **Sold-out products are left to `add-product-availability`,** over waiting for it to be archived before writing this change's specs. A delta can only modify what is already in `openspec/specs/`, and a requirement that applies only "if another change is archived first" cannot be tested. In this change, every published product is available, as on the store page today, and "Product availability" is a deliberate exclusion of `directory-assistant`.

2026-12-10:

- **Example questions typed in the search field's placeholder,** one after another, as if someone were typing, over the fixed "Buscar negocios o categorías". They stop at the first focus, so visitors can stop the movement (WCAG 2.1, success criterion 2.2.2), and reduced motion keeps the fixed text. Discarded: questions the visitor can tap, which would each start a paid run.

2026-12-11, after seeing group 4 in the browser:

- **One list of results,** over "Coincidencias" and the assistant's cards as two lists, which showed the same businesses twice for a search such as "barberia". The matches come first and the assistant's businesses are added after them, joined by their id, so no tile changes its place in the list.
- **The answer above the results, with no title,** over "Asistente" after "Coincidencias". The owner accepts that a long answer moves the tiles down.
- **Only the categories with results can be selected while searching,** and the others are disabled.
- The agent's proposals, accepted with them: typing selects "Todos", so a search starts over every category; the list is titled "Resultados"; and "Ningún negocio coincide por nombre o categoría." is removed, since the answer may name a business right above it.
- **The eval compares Claude Sonnet 5.5 and Claude Haiku 5.5** before anything is deployed, and the owner then chooses the model. Haiku's tokens cost about 20 times less. Discarded: a Claude Pro subscription for the comparison, as the owner asked, since it does not include the API, and Claude Code would add its own instructions and tools.
- **Claude Sonnet 5.5,** after the comparison.
- **A spending limit of US$5 a month,** and no captcha: the limit is the most that a bot can spend.
- **No reserved concurrency for now,** since the account's Lambda quota of 10 does not allow one. Its own change adds it once AWS raises the quota.

## Open questions

The owner decided the behavior on 2026-12-07. These numbers are proposed here and fixed in `design.md` once the eval has measured latency and tokens in `dev`:

1. The time budget and the assistant Lambda's timeout.
2. The input-token budget per run.
3. The route's throttling (rate and burst) and the reserved concurrency.

The owner also reviews the amount of the monthly spending limit, now that every pause is a run.

## Facts checked on 2026-12-07

- **Streaming:** API Gateway HTTP APIs cannot stream. REST APIs can, through proxy integrations, for up to 15 minutes. The Lambda must answer in the streaming format, or API Gateway returns a 500. When the connection closes, "the Lambda function may keep running", so a cancelled answer is still billed.
- **Timeouts:** HTTP APIs allow at most 30 seconds per integration, not adjustable. REST APIs allow 29 seconds without streaming. The Lambda's `Timeout: 10` in `infra/template.yaml` fits the current routes, and the assistant needs its own, longer timeout.
- **Throttling:** per route and stage in HTTP APIs, for all visitors together. Per client only in REST APIs, through API keys.
- **pgvector:** version 0.8.2 in Aurora PostgreSQL 17.11, and `unaccent` 1.1. Migrations run as the Aurora master user (`alameda_admin`), the user AWS's own example creates the extension with. The Data API lists `VECTOR` among its types but does not document how it is encoded. Its responses are capped at 1 MiB, so no query reads an embedding column.
- **Voyage AI:** `voyage-4` (general-purpose and multilingual) and `voyage-4-lite` (latency and cost). 1024 dimensions by default (256, 512, and 2048 too), `input_type` `query` or `document`, up to 32,000 tokens per text and 1,000 texts per request. 200 million free tokens per model and account, which do not renew, then US$0.06 per million tokens (`voyage-4`) or US$0.02 (`voyage-4-lite`). The higher rate limits need a payment method. Training use is on by default.
- **Claude Sonnet 5.5:** US$2 / US$10 per million input / output tokens. A refusal is an HTTP 200 with `stop_reason: "refusal"` and one of five categories, and server-side fallback (beta) retries only `cyber` and `frontier_llm`. `effort` defaults to `high`, and from `medium` up the model thinks before almost every reply. Forcing a tool (`tool_choice` `any` or `tool`) and `thinking: {type: "disabled"}` return a 400. Notes between tool calls arrive as `thinking` blocks, so the streamed text is only the answer.
- **`zod` 4 and strict tools:** checked locally with `zod` 4.6.7. `z.object` produces `additionalProperties: false` and lists only the required fields in `required`. Strict tools accept that: they do not need every property required. It also produces `minLength`, `maxLength`, `minimum`, and `maximum`, which strict tools reject, and the SDK's `betaZodTool` sends them unchanged.
- **TanStack Query 5.105.0** (in `pnpm-lock.yaml`): when a query loses its last observer while fetching, it aborts the request only if the query function read its `AbortSignal` (`removeObserver` in `query-core`). It exports `experimental_streamedQuery`. The app's `QueryClient` retries twice (`frontend/src/queryClient.ts`, "Loading failures"), and TanStack Query refetches on window focus and on reconnect by default.

## Still to check during implementation

- How the Data API passes a `vector`: as text with `CAST(:embedding AS vector)`, in `dev`, as the first test of the migration.
- That a strict tool with an unsupported constraint returns a 400. This is inferred from the documented limits and was not called, since each call costs money.
- How the REST API answers the CORS preflight of the assistant route.
- Whether Voyage AI offers a spending limit, and what the API returns once the Anthropic limit is reached, so the assistant shows the retrieved cards.
- Whether the Lambda notices that the visitor closed the stream through the REST API, by a failed write or a close event, so it can skip the next call to Claude. Also, what Anthropic bills for a stream the Lambda aborts.
- That the system prompt and tools are cached on Claude Sonnet 5.5, whose minimum cacheable prefix is 512 tokens according to Anthropic's reference: `cache_read_input_tokens` above zero on a run's second round.
- The account's Lambda concurrency quota, since a reserved concurrency must leave part of it unreserved, and a new account may have a low quota.
- The assistant's latency at `effort: "low"`, and its tokens with the retrieved context, measured with the eval, to set the numbers of "Open questions". Also the runs per search, from the logs once deployed.

## Out of scope

- Follow-up questions, or any conversation: each question is independent.
- Changing what the local filter matches: it still matches name and category in the browser, with no request.
- A list of results by meaning without the assistant.
- A cache on the server of questions, embeddings, retrieved results, or answers.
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

- `semantic-search`: embeddings stored in Aurora with the model that computed them, the command that recomputes them in each environment, and the hybrid search that the retrieval step and the assistant's tools share. It has no public route of its own.
- `directory-assistant`: the assistant route and its stream, the retrieval step and what its context holds, the tools and their contracts, grounding of citations, the cards, the retrieved cards when the assistant cannot answer, limits, failures, privacy and the log line, the assistant section and its runs from the search field, and its Spanish texts, as `business-editing` holds the admin texts.

### Modified Capabilities

- `directory`:
  - "Public access without an account": what the visitor types is sent to Voyage AI and Anthropic after every pause and on Enter, and Voyage AI may use it for training.
  - "Search": highlighting; a pause sends the text to the assistant, which replaces the scenario "No request while typing"; Enter asks at once.
  - "Screen layout": the assistant section between the category filter and the full list.
  - "Full list": the matches and the assistant's businesses in one list, titled "Resultados" while the search field has text, with no empty state while the assistant section is shown.
  - "Business order": the assistant's businesses come after the matches.
  - "Business tile": the product the assistant cites, with its price.
  - "Category filter": it filters the results, its options without results are disabled, typing selects "Todos", and the assistant does not receive it.
  - "Interface text": the title "Resultados". The assistant's texts are in `directory-assistant`.
  - "Deliberate exclusions": search on the server and by description, products with prices on tiles, and a note that the assistant's logs hold only counts.
- `infrastructure`:
  - "Infrastructure as code": storing the Voyage AI key, and the spending limits set by hand.
  - "Backend deployment": the assistant route in a REST API with response streaming, its own Lambda with its own timeout, and the route's throttling.
  - "Cross-origin access": the same rule for the REST API.
  - "Least privilege and secrets": the Voyage AI key in SSM, and a role of its own for the assistant's Lambda, which cannot read the admin key.
  - "Frontend hosting": the assistant's URL at build time.
  - "Catalog storage": the embedding column of `products`.
  - "Deliberate exclusions": throttling of the assistant route.

## Impact

- **Backend:**
  - Migration `011`, the next free number, since `add-store-open-status` took `010` (`010_add_business_closed_on.sql`). It creates the `vector` extension and adds embedding columns to `businesses` and `products`. If `add-product-availability` is archived first, its migration takes `011` and this one the next number.
  - A Voyage AI client over `fetch`, and the command that recomputes the embeddings of one environment.
  - The hybrid search repository, shared by the retrieval step and the tools.
  - The assistant's own streaming handler, outside the Express app.
  - A service with the retrieval step, the agent loop and its limits, the citation check, the cards, and the retrieved cards for failures.
  - The three tools defined with `zod` schemas, and their repository.
  - `backend/src/domain/openStatus.ts`, copied from `frontend/src/features/store/openStatus.ts`: only the computation of the status, since the Spanish status lines stay in the frontend. It uses the backend's existing `openingHours.ts` and `timeZone.ts`.
  - Eval scripts with their cases.
  - `infra/template.yaml`: the REST API with response streaming for the assistant route, its Lambda with its own timeout, the route's throttling, and the SSM parameter and its permission. The HTTP API gains no route.

  Publishing, promotion, and import do not change.
- **Docs:** `infra/README.md` gains the Voyage AI key in "Secret parameters", the spending limits in "One-time manual setup", and the command that recomputes embeddings, run after each import or promotion.
- **Frontend:**
  - `SearchInput` (Enter, and the example questions), and `Directory` (the answer, the one list of results, and the categories).
  - The highlight function, and the key of equivalent questions.
  - A hook with the 750 ms timer, Enter, and a TanStack Query query that reads the stream, with no retries or refetches.
  - The answer, its status line, the notice, skeletons, the invitation row, and the cited product on the tile.
  - `NoResults` and `strings.ts`.
- **Dependencies:**
  - `zod` for the backend. `@anthropic-ai/sdk` 1.8.0 declares it as an optional peer dependency (`^3.25.0 || ^4.0.0`), and its `betaZodTool` helper imports `zod/v4`. Version 4.6.7 is already in `pnpm-lock.yaml` as a dependency of development tools (`eslint-plugin-react-hooks` and the OpenSpec CLI), so the lockfile gains no new package. The Lambda bundle grows by the part of `zod` the tools import.
  - Voyage AI, a new external service, called without an SDK, without opting out of training for now.
  - Claude Sonnet 5.5, a new row next to Claude Haiku 5.5 under "Anthropic API".
  - The pgvector extension of Aurora PostgreSQL (0.8.2 in 17.11), and `unaccent`.

  All are recorded in `docs/dependencies.md` in this change.
- **Depends on `add-store-open-status`,** archived on 2026-12-08. This change reads its `closed_on` column, the `closedOn` field of "Business list API", and the requirement "Store open status" of the `directory` spec.
- **Interplay with `add-product-availability`** (open on its own branch): sold-out products are not part of this change (owner decision of 2026-12-08). When that change is archived, it adds "Agotado" to the retrieval and to `search_products`, and removes "Product availability" from the deliberate exclusions of `directory-assistant`. Both changes modify "Backend deployment" and "Catalog storage" of `infrastructure`, so whichever is archived second rewrites its `MODIFIED` blocks on the text the first one archived.
- **Cost and the database:**
  - The assistant costs about US$0.01 to US$0.02 per run, with one run per pause ("Cost control"), estimated and to be measured with the eval.
  - Voyage AI costs one short embedding per run, plus one per distinct text a tool searches: about US$0.09 per 100,000 embeddings once the free tokens are gone.
  - The route reads the database on every run and cannot share a cached copy, so it does not fit the idea of pausing `prod` behind a cache (`docs/ideas/cache-public-reads.md`) without a fallback. `prod` keeps a minimum capacity above zero today ("Database capacity and cost").
