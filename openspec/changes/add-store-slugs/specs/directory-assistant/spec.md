# Spec Delta

## MODIFIED Requirements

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
- **THEN** it has exactly `id`, `name`, `category`, `locationSummary`, `hasPhysicalStore`, `whatsappNumber`, `hasCatalog`, `openingHours`, `closedOn`, `storeName`, and `product`, where the first ten follow "Business list API" of the directory spec, and `product` is `null` or `{ "id", "name", "variant", "price", "priceNote", "currency" }`
