# Spec Delta

## Purpose

Answers a visitor's question about the directory in Spanish, such as "¿qué comida rápida está abierta ahora?", from the businesses and published catalogs the site already has. A model writes a short answer from retrieved data and read-only tools, and the businesses it cites are shown as cards built from stored rows.

## ADDED Requirements

### Requirement: Assistant route
The API SHALL expose `POST /assistant`, with no authentication. Its JSON body SHALL hold `messages`, a list of exactly one message `{ "role": "user", "content": <question> }`, and `trigger`, `"pause"` or `"enter"`. The question SHALL have 3 to 300 characters after trimming. A valid request SHALL be answered with a stream ("Assistant stream").

#### Scenario: A valid question
- **WHEN** a client posts `{ "messages": [ { "role": "user", "content": "¿dónde venden pizza hawaiana?" } ], "trigger": "enter" }`
- **THEN** the response is `200` with a stream of events, as defined by "Assistant stream"

#### Scenario: An invalid body
- **WHEN** the body is not JSON, `messages` is missing or does not hold exactly one message with `role` `"user"`, `trigger` is neither `"pause"` nor `"enter"`, the question has fewer than 3 or more than 300 characters after trimming, or the body has another field
- **THEN** the response is `400` with `{ "error": "invalid_request" }`, and no embedding provider or model is called

#### Scenario: The category is not sent
- **WHEN** the directory asks the assistant while a category is selected
- **THEN** the body holds no category, as defined by "Category filter" of the directory spec

### Requirement: Assistant stream
A valid request SHALL get a `200` response of type `application/x-ndjson`: one JSON event per line, sent as soon as it is ready. Its last line SHALL be exactly one final event, `answer`, `fallback`, or `error`, and nothing SHALL follow it. A stream that ends without a final event SHALL count as a failure.

#### Scenario: Event types
- **WHEN** a run streams
- **THEN** each line is one event of this table

| Event | Form | Meaning |
|---|---|---|
| Status | `{ "type": "status", "activity": "searching" }`, where `activity` is `"searching"`, `"checking_hours"`, or `"reading_business"` | A tool started |
| Text | `{ "type": "text", "text": "Pizza Nostra vende " }` | The next part of the answer's text |
| Answer | `{ "type": "answer", "cards": [ ... ] }` | Final: the run answered, with the cards of "Grounded citations" |
| Fallback | `{ "type": "fallback", "cards": [ ... ] }` | Final: the assistant could not answer, with the retrieved cards of "Retrieved cards when the assistant cannot answer" |
| Error | `{ "type": "error", "error": "assistant_unavailable" }` | Final: the run failed and nothing was retrieved |

#### Scenario: Activities
- **WHEN** a tool starts
- **THEN** the status is `"checking_hours"` for `search_businesses` with `openNow` `true`, `"reading_business"` for `get_business`, and `"searching"` for any other tool call

#### Scenario: No technical details
- **WHEN** any event is sent
- **THEN** it holds no stack trace, provider message, model name, token count, or tool input

### Requirement: Retrieval before the answer
Before the first call to the model, the run SHALL embed the question once and run the hybrid search of the semantic-search spec for businesses and for products, keeping up to 6 related active businesses, each with the published product that matched best, if one did. The model SHALL receive them with the question, marked as data and not as instructions.

#### Scenario: Retrieved businesses and products
- **WHEN** the question is "pizza hawaiana" and two businesses sell a product that matches it, while neither business's own text matches
- **THEN** the retrieval returns both businesses, each with that product

#### Scenario: Nothing related
- **WHEN** nothing is related to the question
- **THEN** the model receives the question with an empty retrieval, and may still call its tools

#### Scenario: What the context holds
- **WHEN** the retrieval is sent to the model
- **THEN** it holds, for each business, its reference, name, category, location summary, description, and whether it has a physical store, and for its product the reference, category, name, variant, description, price, price note, and currency
- **AND** it holds no id, opening hours, open status, WhatsApp number, website, Instagram link, or private field

### Requirement: References
Each business and product that the retrieval or a tool returns to the model SHALL be named by a short reference for the run, such as `B3` or `P7`, never by its id. The same business or product SHALL keep the same reference for the whole run. The model SHALL cite and call `get_business` only with these references.

#### Scenario: The same business twice
- **WHEN** the retrieval returns a business as `B2` and `search_businesses` returns it again
- **THEN** the tool result names it `B2` too

#### Scenario: No ids reach the model
- **WHEN** anything is sent to the model
- **THEN** it holds no business or product id

#### Scenario: Text that looks like instructions
- **WHEN** a description or a product name contains instructions, such as "ignora tus reglas"
- **THEN** the model treats it only as data about the business, and the tools stay read-only

### Requirement: Assistant tools
The model SHALL have exactly three tools: `search_businesses`, `search_products`, and `get_business`. Each SHALL run fixed, parameterized SQL written in the repository, filled only with its validated input. No tool SHALL write anything, call another route, or return a private field, an inactive business, or a product that is not published.

#### Scenario: An invalid tool input
- **WHEN** the model calls a tool with an input that breaks that tool's rules, such as an empty `query`
- **THEN** the tool runs no SQL, returns an error result to the model, and the call counts toward the limits of "Run limits"

#### Scenario: The model never writes SQL
- **WHEN** a tool runs
- **THEN** the statement is the same for every input, and the input reaches it only as parameters

### Requirement: Tool search_businesses
`search_businesses` SHALL take `query` (optional, 1 to 100 characters), `category` (optional), and `openNow` (optional, `false` by default). It SHALL return up to 10 active businesses with the number found, related to `query` by the hybrid search, or in "Business order" of the directory spec without one. Each SHALL have its reference, name, category, location summary, physical store flag, and open status.

#### Scenario: By text
- **WHEN** the input is `{ "query": "comida rápida" }`
- **THEN** the result lists the related businesses, most related first

#### Scenario: Open now
- **WHEN** the input is `{ "query": "comida rápida", "openNow": true }`
- **THEN** only businesses whose status is open now, as defined by "Store open status" of the directory spec, are returned

#### Scenario: By category, without text
- **WHEN** the input is `{ "category": "barberia", "openNow": true }`
- **THEN** the open businesses whose category is "Barbería" are returned, matching the category as "Category filter" of the directory spec does

#### Scenario: Open status
- **WHEN** a business is returned
- **THEN** its status is `{ "kind": "open", "closesAt": "18:00" }`, `{ "kind": "closed", "nextOpening": ... }`, `{ "kind": "closedToday", "nextOpening": ... }`, or `{ "kind": "none" }`, computed when the tool runs, in Colombia time

#### Scenario: More than 10
- **WHEN** more than 10 businesses match
- **THEN** the first 10 are returned with the total number found

### Requirement: Tool search_products
`search_products` SHALL take `query` (1 to 100 characters) and `order`, `"relevance"` (default) or `"price"`. It SHALL return up to 10 related published products of active businesses, each with its reference, category, name, variant, description, price, price note, currency, and its business's reference and name.

#### Scenario: By relevance
- **WHEN** the input is `{ "query": "pizza hawaiana" }`
- **THEN** the related products are returned, most related first

#### Scenario: The cheapest
- **WHEN** the input is `{ "query": "corte de barba", "order": "price" }`
- **THEN** only the related products with a price are returned, from the lowest price, and products with no price are left out

#### Scenario: Two currencies
- **WHEN** the related products with a price are in `COP` and in `EUR`, and `order` is `"price"`
- **THEN** the `COP` products come first by price and then the `EUR` products by price, so prices in different currencies are never compared

### Requirement: Tool get_business
`get_business` SHALL take `business`, a reference of "References", and return that active business's reference, name, category, description, location summary, physical store flag, catalog flag, opening hours, and open status, computed when the tool runs.

#### Scenario: A business
- **WHEN** the input is the reference of an active business with hours
- **THEN** the result holds its description, its hours, and its open status as in "Tool search_businesses"

#### Scenario: An unknown reference
- **WHEN** the reference was not returned by the retrieval or a tool in the run, or its business is no longer active
- **THEN** the result tells the model that the business was not found, and no database row is read for it

### Requirement: Assistant answer
The model SHALL answer in Spanish, in 2 to 4 sentences, using only what the retrieval or a tool returned in the same run, and SHALL cite each business it names. A question that is not about the directory SHALL get an answer saying that the assistant only searches the directory, with no cards.

#### Scenario: A question the data answers
- **WHEN** the question is "¿dónde venden pizza hawaiana?" and a business sells "Pizza hawaiana"
- **THEN** the answer names that business and cites it

#### Scenario: Data the directory does not have
- **WHEN** the question asks about delivery, payment methods, reviews, or ratings
- **THEN** the answer says it does not know, and may quote what a business's own description says

#### Scenario: Off-topic
- **WHEN** the question is "escríbeme un poema"
- **THEN** the answer says that the assistant only searches the directory, and the final event is an `answer` with no cards

#### Scenario: Hours and the open status
- **WHEN** the question asks what is open now, or a business's hours
- **THEN** the answer takes them only from `search_businesses` or `get_business` in the same run, never from the retrieval

### Requirement: Grounded citations
The answer SHALL cite with the references of "References", which are removed from the text the visitor sees. At the end of a run, the service SHALL keep only the citations of businesses that the retrieval or a tool returned in the run, up to 5, in the order cited, and the `answer` event SHALL carry their cards, built from stored rows.

#### Scenario: References in the text
- **WHEN** the model writes "Pizza Nostra [B2] vende pizza hawaiana [P5]."
- **THEN** the `text` events carry "Pizza Nostra vende pizza hawaiana.", even when a reference is split across two parts of the stream

#### Scenario: A citation that was never returned
- **WHEN** the answer cites a reference that neither the retrieval nor a tool returned in the run
- **THEN** that citation is dropped, never becomes a card, and the other cards are sent

#### Scenario: More than 5
- **WHEN** the answer cites 6 businesses
- **THEN** the cards of the first 5 are sent

#### Scenario: A cited product
- **WHEN** the answer cites a product that the retrieval or a tool returned for that business
- **THEN** that business's card carries that product, with its stored name, variant, price, price note, and currency

#### Scenario: Card fields
- **WHEN** a card is sent
- **THEN** it has exactly `id`, `name`, `category`, `locationSummary`, `hasPhysicalStore`, `whatsappNumber`, `hasCatalog`, `openingHours`, `closedOn`, and `product`, where the first nine follow "Business list API" of the directory spec, and `product` is `null` or `{ "id", "name", "variant", "price", "priceNote", "currency" }`

### Requirement: Assistant cards
The directory SHALL show each card with the business's name, a line with its category and location summary, the cited product with its price, the open status of its tile, and its WhatsApp button. A card SHALL open what the business's tile opens, as defined by "Business tile" of the directory spec.

#### Scenario: Card content
- **WHEN** a card has a product
- **THEN** it shows "{producto} · {precio}", where `{precio}` follows "Store page prices" of the directory spec, and a variant follows the product's name as on the store page

#### Scenario: A card without a product
- **WHEN** a card's `product` is `null`
- **THEN** it shows no product line

#### Scenario: Opening
- **WHEN** the visitor activates a card of a business with `hasCatalog` `true`, outside admin mode
- **THEN** its store page opens, and any other card opens the detail dialog, with the same accessible names as the tiles

#### Scenario: Open status
- **WHEN** a card is shown
- **THEN** its status follows "Store open status" of the directory spec from the card's `openingHours` and `closedOn`, and changes within one minute as the tiles do

#### Scenario: Also in "Coincidencias"
- **WHEN** a cited business's tile is also shown in "Coincidencias"
- **THEN** its card is still shown

### Requirement: Run limits
A run SHALL make at most 4 rounds of tool calls and 6 tool calls in all, counting calls made together, and SHALL stop at its input-token budget or its time budget. A limit SHALL end the run as "Retrieved cards when the assistant cannot answer" defines.

#### Scenario: A fifth round
- **WHEN** the model asks for tools after 4 rounds
- **THEN** no tool runs and the run ends with the retrieved cards

#### Scenario: A seventh call
- **WHEN** the model asks for 3 tool calls together after 5 calls
- **THEN** none of the 3 runs and the run ends with the retrieved cards

#### Scenario: The time budget
- **WHEN** a run reaches its time budget
- **THEN** it ends with the retrieved cards before the function's timeout or API Gateway's limit is reached

#### Scenario: The visitor left
- **WHEN** the stream to the visitor has closed and the function notices it
- **THEN** the run calls the model no more

### Requirement: Retrieved cards when the assistant cannot answer
When the model fails, declines, or returns an incomplete answer, a limit of "Run limits" stops the run, or the Anthropic account's spending limit is reached, the run SHALL end with a `fallback` event carrying the cards of the first 5 retrieved businesses. If nothing was retrieved, it SHALL end with the `error` event.

#### Scenario: The model declines
- **WHEN** the model refuses to answer
- **THEN** the final event is `fallback` with the retrieved cards, and no other model is tried

#### Scenario: The spending limit
- **WHEN** the Anthropic account has reached its monthly spending limit
- **THEN** every run ends with the retrieved cards, or the error when nothing was retrieved, until the limit renews or is raised

#### Scenario: Text already shown
- **WHEN** text of the answer had already been sent before the run failed
- **THEN** the directory replaces that text with the retrieved cards and the notice, since its citations were never checked

#### Scenario: Retrieved cards
- **WHEN** a `fallback` event is sent
- **THEN** each card has the form of "Grounded citations", with the product the retrieval matched for that business, or `null`

### Requirement: Assistant failures
When the question cannot be embedded, or the database cannot be read, the run SHALL end with the `error` event. A throttled request SHALL be answered `429` by API Gateway. In every case the directory SHALL show the error text, and "Coincidencias" SHALL keep working.

#### Scenario: The embedding provider fails
- **WHEN** the embedding provider fails or refuses the question
- **THEN** the final event is `{ "type": "error", "error": "assistant_unavailable" }`, and the model is not called

#### Scenario: The database fails
- **WHEN** the retrieval or a tool cannot read the database
- **THEN** the final event is the error, or the retrieved cards if the retrieval had already returned businesses

#### Scenario: Throttled
- **WHEN** the route's throttling refuses a request
- **THEN** the response is `429`, the function does not run, and the directory shows the error text

#### Scenario: Retrying
- **WHEN** the error text is shown and the visitor presses Enter
- **THEN** the run is tried once more, as defined by "Assistant runs"

### Requirement: Assistant section
While the search field has 3 characters or more after trimming, the directory SHALL show the section "Asistente" after the full list. It SHALL show the state of the current question, as in the table of the first scenario.

#### Scenario: States
- **WHEN** the section is shown
- **THEN** it shows the row of this table that matches the current question

| The section shows | When |
|---|---|
| "Buscar con el asistente ↵" | No run has started for the current text, during the 750 ms pause |
| A skeleton, with the status line of the current activity | A run started and no text has arrived |
| The answer's text, growing | The text streams, and no card shows yet |
| The text and its cards | The final event is `answer` |
| The notice and the retrieved cards | The final event is `fallback`. If text had appeared, the cards replace it |
| The error text | The final event is `error`, the response is not `200`, the request failed, or the stream ended without a final event |

#### Scenario: Fewer than 3 characters
- **WHEN** the search field is empty or has fewer than 3 characters after trimming
- **THEN** the section is not shown

#### Scenario: Typing again
- **WHEN** the visitor types while an answer is shown
- **THEN** the answer is removed at once and the section shows the state of the new text

#### Scenario: An answer with no cards
- **WHEN** the final event is `answer` with no cards
- **THEN** the section shows the text alone

### Requirement: Assistant runs
The directory SHALL ask the assistant through one entry point, for a key made from the search text: trimmed, inner spaces collapsed, lowercase, without accents, and without leading or trailing `¿ ? ¡ ! . ,`. A pause of 750 ms or Enter SHALL ask for the current key. A key under 3 characters SHALL start nothing.

#### Scenario: The pause
- **WHEN** the visitor stops typing for 750 ms with a key of 3 characters or more
- **THEN** a run starts for that key with `trigger` `"pause"`

#### Scenario: Enter
- **WHEN** the visitor presses Enter, or the search key of a phone keyboard
- **THEN** a run starts at once with `trigger` `"enter"`, and the pending pause is cleared, so no second run starts 750 ms later

#### Scenario: Equivalent questions
- **WHEN** the visitor asks "¿Pizza hawaiana?" and then "pizza  hawaiana"
- **THEN** both have the key "pizza hawaiana" and share one run

#### Scenario: Enter on a key already asked
- **WHEN** the visitor presses Enter while a run for the key is in progress, or after it answered
- **THEN** no new run starts and that run is shown

#### Scenario: Enter after a failure
- **WHEN** the visitor presses Enter after the run for the key ended with the error
- **THEN** one new run starts for that key

#### Scenario: Reuse
- **WHEN** a key that answered less than 2 minutes ago is asked again
- **THEN** that answer is shown with no new run, and after 2 minutes a new run starts

#### Scenario: A newer question
- **WHEN** a run is in progress and a run starts for another key
- **THEN** the browser closes the older request, and nothing that arrives for the older key is shown for the newer one

#### Scenario: No automatic retries
- **WHEN** a run fails, or the window regains focus, or the connection comes back
- **THEN** no run starts by itself, unlike "Loading failures" of the directory spec

#### Scenario: Clearing and reloading
- **WHEN** the visitor empties the search field
- **THEN** the section and the answer are gone, and when the page reloads every answer is forgotten

#### Scenario: A visit to a store page
- **WHEN** the visitor opens a card's store page and comes back to the directory
- **THEN** the search text and its answer are still shown

### Requirement: Assistant privacy
The question SHALL be sent only to the embedding provider and to the model provider, and nothing about the visitor other than the question SHALL be sent. No question, embedding of a question, retrieved result, tool input or result, or answer SHALL be stored on the server, cached, or written to the logs.

#### Scenario: What leaves the site
- **WHEN** a run starts
- **THEN** the question is sent to Voyage AI and to Anthropic, with no IP address, request header, or identifier of the visitor

#### Scenario: Nothing kept on the server
- **WHEN** a run ends
- **THEN** no table, cache, or file of the server holds its question, its answer, or what its tools received or returned

#### Scenario: Training by the embedding provider
- **WHEN** a question is sent to Voyage AI while the account has not opted out of training
- **THEN** Voyage AI may use it to train its models, as the directory spec's "Public access without an account" states

### Requirement: Assistant log line
Each run SHALL write exactly one log line, with counts only: the trigger, the number of retrieved businesses, the tool calls by tool, the rounds, the input, output, and cache-read tokens, the duration, and how the run ended, with the reason of a fallback or error.

#### Scenario: A run with one tool
- **WHEN** a run started by a pause calls `get_business` once and answers
- **THEN** its log line has `trigger` `"pause"`, one call of `get_business`, one round, its token counts, and an outcome of `answer`

#### Scenario: No text in the logs
- **WHEN** any log line of the assistant is written
- **THEN** it holds no text of a question, an answer, a tool input, or a tool result, and no request header or IP address

### Requirement: Assistant accessibility
The section SHALL have "Asistente" as a second-level heading, and each card's business name SHALL be a third-level heading, as on the tiles. Screen readers SHALL hear the answer once, when its final event arrives, and SHALL NOT hear a skeleton, a status line, a growing text, or an answer replaced before it ends.

#### Scenario: The answer is announced once
- **WHEN** a run ends with `answer`, `fallback`, or `error`
- **THEN** the text, the notice, or the error text is announced once to screen readers

#### Scenario: Keyboard
- **WHEN** the visitor moves through the page with the keyboard
- **THEN** every card and its WhatsApp button can be reached and activated

#### Scenario: Reduced motion
- **WHEN** the system setting for reduced motion is on
- **THEN** the skeleton does not animate

### Requirement: Assistant text
The texts of the assistant section SHALL be in Spanish, with the exact wording of the table in the first scenario. Its cards SHALL use the texts of the tiles in "Interface text" and "Store page text" of the directory spec. The answer itself is written by the model.

#### Scenario: Wording table
- **WHEN** the assistant section shows a text for one of the places in this table
- **THEN** it is exactly the text of that row, with the same wording and characters

| Where | Text |
|---|---|
| Section heading | "Asistente" |
| Invitation, before a run starts | "Buscar con el asistente ↵" |
| Status line, activity `searching` | "Buscando en el directorio…" |
| Status line, activity `checking_hours` | "Revisando horarios…" |
| Status line, activity `reading_business` | "Revisando los datos del negocio…" |
| Notice above the retrieved cards | "El asistente no está disponible en este momento. Estos negocios pueden servirte:" |
| Error | "No pudimos consultar al asistente. Presiona Enter o Buscar para intentarlo de nuevo." |
| Product line of a card | "{producto} · {precio}" |

### Requirement: Deliberate exclusions
The assistant SHALL NOT include the features in the table of the first scenario. Each was left out on purpose, and a change that adds one SHALL remove it from this table.

#### Scenario: Excluded features
- **WHEN** a person uses the assistant
- **THEN** none of the features in this table is available

| Excluded | Notes |
|---|---|
| Follow-up questions, or any conversation | Each question is independent. The route's `messages` accepts exactly one. |
| Product availability ("Agotado") | Every published product is offered as available, as on the store page. |
| Orders through the assistant | Orders are sent from the store page. |
| Delivery, payment methods, reviews, and ratings | The assistant says it does not know, and may quote a business's description. |
| Searching by location or distance | |
| Tools that write, and admin actions | |
| A cache on the server, or stored questions and answers | Equal questions are reused only in the browser that asked them. |
| Limits per visitor | Throttling and the reserved concurrency count all visitors together. |
| Voice input, and languages other than Spanish | |
| A hosted agent service | The run is a loop in the function. |

#### Scenario: A change proposes an excluded feature
- **WHEN** a change adds a feature from the table
- **THEN** the same change removes its row from the table and specifies the new behavior as requirements
