## ADDED Requirements

### Requirement: Product availability update
The API SHALL expose `PUT /businesses/{id}/products/{productId}/availability`, an editing route, with a body `{ "available": true }` or `{ "available": false }`. It SHALL set whether that published product of that business is available, and change nothing else. It SHALL work in every environment, with or without an open draft.

#### Scenario: Marking a product unavailable
- **WHEN** an authorized client sends `{ "available": false }` for a published product of an active business
- **THEN** the response is `200` with `{ "available": false }`, and `GET /businesses/{id}/catalog` returns that product with `available` `false`, in the same place and with the same values

#### Scenario: Marking it available again
- **WHEN** an authorized client sends `{ "available": true }` for that product
- **THEN** the response is `200` with `{ "available": true }`, and the public catalog returns it with `available` `true`

#### Scenario: An invalid body
- **WHEN** an authorized client sends a body that is not JSON, has no `available`, has a value that is not `true` or `false`, or has any other field
- **THEN** the response is `400` with `{ "error": "invalid_availability" }`, and nothing is written

#### Scenario: Key and business
- **WHEN** the key is missing or wrong, or the business is unknown or inactive
- **THEN** the route answers as "Admin key" and "Editing an inactive or unknown business" of the business-editing spec define, and nothing is written

#### Scenario: An unknown product
- **WHEN** an authorized client sends a valid body with a product id that is not a UUID, is not a published product, or belongs to another business, for example after the catalog was published again
- **THEN** the response is `404` with `{ "error": "not_found" }`, and nothing is written

#### Scenario: A new publish or promotion
- **WHEN** a catalog is published ("Publishing a catalog") or promoted ("Catalog promotion")
- **THEN** every product it writes is available, whatever the products it replaced were

#### Scenario: Availability is not content
- **WHEN** a product is marked unavailable or available
- **THEN** the fingerprint of the catalog ("Content fingerprint") does not change, and a promotion compares the two environments as before

#### Scenario: Logs
- **WHEN** the route handles a request
- **THEN** it writes one log line with the route template and the outcome, and no headers, key, or body text

## MODIFIED Requirements

### Requirement: Public catalog
The API SHALL expose `GET /businesses/{id}/catalog`, with no authentication, returning the published products of an active business in file order, with the catalog's currency. Each product SHALL have exactly `id`, `category`, `name`, `variant`, `price`, `priceNote`, `description`, and `available`. No product under review, price text, or doubt SHALL be returned.

#### Scenario: A published catalog
- **WHEN** a client calls `GET /businesses/{id}/catalog` for an active business with a published catalog
- **THEN** the response is `200` with a body of the form `{ "currency": "COP", "products": [ { "id": "4f1c2b7e-0a7d-4c55-9d1e-6b2f8e3a9c10", "category": "Bebidas", "name": "Limonada", "variant": null, "price": 8000, "priceNote": null, "description": null, "available": true }, { "id": "9a3d5e21-7c4b-4f0e-8b6a-2d1c0f9e8a77", "category": "Almuerzos", "name": "Sopa del día", "variant": null, "price": null, "priceNote": "Precio del día", "description": null, "available": false } ] }`

#### Scenario: Unavailable products are returned
- **WHEN** a product was marked unavailable through "Product availability update"
- **THEN** it is still returned, in its place, with `available` `false`

#### Scenario: No published catalog
- **WHEN** the business is active and has never published a catalog, even if it has a draft
- **THEN** the response is `200` with `{ "currency": null, "products": [] }`

#### Scenario: An unknown or inactive business
- **WHEN** the id is not a UUID, or matches no active business
- **THEN** the response is `404` with `{ "error": "not_found" }`

#### Scenario: Server failure
- **WHEN** the API cannot read the catalog
- **THEN** the response is `500` with `{ "error": "internal_error" }` and no stack trace or database message, and the details are written only to the logs

### Requirement: Deliberate exclusions
The business catalog SHALL NOT include the items in the table of the first scenario. Each was left out on purpose, and a change that adds one SHALL remove it from this table.

#### Scenario: Excluded items
- **WHEN** the business catalog is used
- **THEN** none of the items in this table is available

| Excluded | Notes |
|---|---|
| A catalog editor in admin mode | The admin routes exist. The editor comes in its own change. The published catalog is shown, and ordered from, on the store page of the directory spec. Only a product's availability can be changed from the store page ("Product availability update"). |
| Importing or reviewing a catalog in `prod` | Catalogs are reviewed in `dev` and promoted ("Catalog promotion"). |
| Promoting several businesses at once, or promoting from `prod` to `dev` | One business per run, in one direction. |
| Reading menu files in AWS: uploads, file storage, queues, or model calls from the API | The extraction runs in `catalog-lab`, outside AWS. |
| Storing the menu file | Only its SHA-256 and kind are kept. The menu belongs to its owner. |
| Adding a product through the API | A missing product is added to the file, which is imported again. |
| Keeping product ids across publishes | The store page addresses a business, never a product. An order kept in a browser tab drops the products a new publish replaced ("Store page order memory" of the directory spec). A product's availability does not survive a publish either. |
| Drops, reservations, stock quantities, availability that expires by itself, and changes by prompt | Later steps of the store. The store page orders only from the published products that are available. |
| Undoing a publish | The previous file is imported, published, and promoted again. |
| Photos of products | Only the owner's own photos, once file storage exists. |
| Currencies other than `COP` and `EUR` | |

#### Scenario: A change proposes an excluded item
- **WHEN** a change adds an item from the table
- **THEN** the same change removes its row from the table and specifies the new behavior as requirements
