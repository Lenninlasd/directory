# semantic-search Specification

## Purpose
Finds active businesses and published products related to a text, by meaning and by words, so the directory assistant can retrieve them and its tools can search them. Embeddings are stored in each environment's own database, next to the rows they describe, and recomputed there by a command a person runs.

## Requirements

### Requirement: Stored embeddings
Each business and each published product SHALL have a place in its own row for one embedding of its public text and the name of the model that computed it. Both are empty until the embeddings command fills them. Embeddings SHALL be kept only in the environment's database, with no separate vector store.

#### Scenario: Columns of the rows
- **WHEN** the tables `businesses` and `products` of an environment are inspected
- **THEN** each has an embedding column and an embedding model column, both empty for a row whose embedding was never computed

#### Scenario: Nothing else stores embeddings
- **WHEN** the resources of an environment are inspected
- **THEN** no service or table other than `businesses` and `products` holds an embedding

#### Scenario: Existing writes keep working
- **WHEN** the import command, publishing a catalog, or the catalog promotion command writes a row, as defined in the business-import and business-catalog specs
- **THEN** it works as before, and does not compute, copy, or clear an embedding

### Requirement: Embedded text
The text of a business that is embedded and searched by words SHALL be its name, category, and description. The text of a product SHALL be its category, name, variant, and description. No private field of the business-import spec, no location summary, and no price SHALL be part of either text.

#### Scenario: A business
- **WHEN** the embedding of the business "Panadería La Esquina", category "Panadería", description "Pan artesanal y tortas por encargo.", is computed
- **THEN** the text sent to the embedding provider holds those three values and nothing else about the business

#### Scenario: A product
- **WHEN** the embedding of the product "Pizza hawaiana", variant "Mediana", category "Pizzas", with no description, is computed
- **THEN** the text sent holds "Pizzas", "Pizza hawaiana", and "Mediana", and no price, price note, or currency

#### Scenario: Private fields
- **WHEN** a business has coordinates, a source, a score, or an admin note under `private`
- **THEN** none of them is sent to the embedding provider or matched by a search

### Requirement: Embeddings command
A person SHALL recompute every embedding of one environment with a command run from their machine, with their AWS credentials. It SHALL read the embedding provider's key from that environment's SSM parameter and recompute every business and published product, whether or not it changed. Without the apply option, it SHALL only print how many rows it would embed.

#### Scenario: Dry run
- **WHEN** the command runs for `dev` or `prod` without the apply option
- **THEN** it prints how many businesses and products it would embed, calls no embedding provider, and writes nothing

#### Scenario: Applying
- **WHEN** the command runs with the apply option
- **THEN** every business and every published product of that environment gets a new embedding with the current model's name, and the command prints how many of each it wrote

#### Scenario: Wrong arguments
- **WHEN** the environment is not `dev` or `prod`
- **THEN** the command prints the usage, exits with a non-zero code, and reads and writes nothing in any environment

#### Scenario: The provider fails
- **WHEN** the embedding provider fails or refuses a request while the command runs
- **THEN** the command stops, prints the reason without the key, and exits with a non-zero code, and running it again completes every row

#### Scenario: One environment at a time
- **WHEN** the command runs for `dev`
- **THEN** no embedding of `prod` changes, so `dev` can try another model or text without touching `prod`

#### Scenario: When it is run
- **WHEN** businesses are imported, a catalog is published or promoted, or the embedding model changes in an environment
- **THEN** a person runs the command there afterwards, as the deployment documentation says

### Requirement: Missing or outdated embeddings
A row whose embedding is empty, or was computed by a model other than the current one, SHALL NOT be found by meaning. It SHALL still be found by words, and SHALL never cause a search to fail.

#### Scenario: A new product before the command runs
- **WHEN** a catalog was promoted to `prod` and the embeddings command has not run there since
- **THEN** its new products are found only by words, and every other search works as before

#### Scenario: Another model
- **WHEN** a row's embedding model is not the current model
- **THEN** its embedding is never compared with a question's, since embeddings of different models are not comparable

### Requirement: Hybrid search
The hybrid search SHALL take one text and return the related active businesses, or the related published products of active businesses, in one ranked list. A row SHALL be related when its embedding is at least as similar to the text's as the minimum similarity, or when its text matches the words, and the order SHALL combine both rankings.

#### Scenario: By meaning
- **WHEN** the text is "algo para el almuerzo" and a product "Bandeja paisa" has no word in common with it
- **THEN** that product is returned if its similarity reaches the minimum

#### Scenario: By words
- **WHEN** the text is "hawaiana" and a product's name is "Pizza Hawaiana"
- **THEN** that product is returned, whatever its similarity

#### Scenario: Accents and case
- **WHEN** the text is "cafe con leche"
- **THEN** words match ignoring accents and letter case, so "Café con leche" matches

#### Scenario: Nothing related
- **WHEN** no row reaches the minimum similarity and no row matches the words
- **THEN** the list is empty, rather than holding the nearest unrelated rows

#### Scenario: Only public, active data
- **WHEN** a business is inactive, or a product is only in a draft or a discarded import
- **THEN** the search never returns it, nor any product of an inactive business

#### Scenario: Both in one statement
- **WHEN** a search runs
- **THEN** the database ranks by meaning and by words and merges both rankings in one parameterized statement, with no text of the search written into the statement

### Requirement: Minimum similarity
The minimum similarity SHALL be one fixed value for each embedding model, set in the code and tuned with the assistant's evaluation cases. It SHALL be tuned again whenever the embedding model or the embedded text changes.

#### Scenario: Tuning
- **WHEN** the embedding model changes
- **THEN** the same change runs the retrieval cases of the evaluation and records the new minimum similarity with its results

### Requirement: Embeddings stay in the database
No API response, log line, or command output SHALL include an embedding.

#### Scenario: Responses and logs
- **WHEN** any route answers, any log line is written, or the embeddings command prints its result
- **THEN** none holds an embedding or part of one

### Requirement: Deliberate exclusions
The semantic search SHALL NOT include the items in the table of the first scenario. Each was left out on purpose, and a change that adds one SHALL remove it from this table.

#### Scenario: Excluded items
- **WHEN** the semantic search is inspected
- **THEN** none of the items in this table exists

| Excluded | Notes |
|---|---|
| A public route of its own, or a list of results by meaning without the assistant | Only the assistant's retrieval and tools use it (directory-assistant spec). |
| A separate vector database, Aurora machine learning functions, or another embedding provider | Embeddings live in the rows they describe. |
| A vector index | An exact comparison of every row takes milliseconds with hundreds of rows, and never misses one. To be added when the data grows. |
| Recomputing only the rows that changed, or computing embeddings when a row is written | Each run recomputes all the rows of one environment. |
| Copying embeddings between environments | Each environment computes its own. |
| Searching by location summary or by distance | |

#### Scenario: A change proposes an excluded item
- **WHEN** a change adds an item from the table
- **THEN** the same change removes its row from the table and specifies the new behavior as requirements
