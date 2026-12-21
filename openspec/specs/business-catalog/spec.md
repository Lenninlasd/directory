# business-catalog Specification

## Purpose
Stores the catalog of a business: products and prices read from its menu, checked by code, reviewed by the admin in `dev`, published there, and promoted unchanged to `prod`. The menu and the extraction stay outside the repository.

## Requirements

### Requirement: Catalog file
The import command SHALL accept only a JSON file of the form `{ "model", "promptVersion", "source", "extraction" }`, holding one menu's extraction. Every field SHALL follow the rules of the first scenario. A file of any other shape SHALL be refused.

#### Scenario: Fields of the file
- **WHEN** a catalog file is checked
- **THEN** it has exactly the fields of this table, and each value follows its rule. A text is trimmed, and the trimmed text is what is checked and stored. Its length is counted in Unicode characters

| Field | Rule |
|---|---|
| `model`, `promptVersion` | Text of 1 to 100 characters |
| `source` | An object with exactly `kind` and `sha256` |
| `source.kind` | `pdf`, `image`, or `text` |
| `source.sha256` | The SHA-256 of the menu file, as 64 lowercase hexadecimal characters |
| `extraction` | An object with exactly `isMenu`, `currency`, and `categories` |
| `extraction.isMenu` | `true` |
| `extraction.currency` | `COP` or `EUR` |
| `extraction.categories` | A list of objects with exactly `name` and `products`, holding 1 to 300 products in total |
| `categories[].name` | `null`, or text of 1 to 120 characters |
| `products[]` | An object with exactly `name`, `variant`, `priceText`, `price`, and `description` |
| `name` | Text of 1 to 120 characters |
| `variant`, `priceText` | `null`, or text of 1 to 120 characters |
| `price` | `null`, or a number from 0 to 9999999999.99 with at most two decimals |
| `description` | `null`, or text of 1 to 500 characters |

#### Scenario: Not a menu
- **WHEN** `extraction.isMenu` is `false`
- **THEN** the file is refused, since the model found no menu in it

#### Scenario: No currency
- **WHEN** `extraction.currency` is `null` or any value other than `COP` or `EUR`
- **THEN** the file is refused

#### Scenario: An unknown or missing field
- **WHEN** the file, its `source`, its `extraction`, a category, or a product has a field that is not listed, or lacks one that is
- **THEN** the file is refused

#### Scenario: Too many or no products
- **WHEN** the file has no product, or more than 300
- **THEN** the file is refused

### Requirement: Catalog import command
A person SHALL store a catalog file as the draft of one active business of `dev` with a command run from their machine, using the connection string of `dev`, read from SSM with their AWS credentials. The command SHALL refuse `prod`, since catalogs reach `prod` only by promotion. Without the apply option, it SHALL only check the file and print its summary, and SHALL write nothing.

#### Scenario: Dry run
- **WHEN** the command runs for `dev` with a business id and a file, without the apply option
- **THEN** it prints the business's name, the number of products, how many have each doubt ("Price doubts"), and whether an open draft would be replaced
- **AND** nothing is written to the database

#### Scenario: Applying a valid file
- **WHEN** the command runs with the apply option and the file passes every check
- **THEN** the file's products become the products under review of a new open draft of that business, in the order of the file, and the command prints the same summary as the dry run

#### Scenario: Importing into `prod`
- **WHEN** the command runs for `prod`
- **THEN** it refuses before reading the file or the database, says that catalogs reach `prod` with the promotion command, and exits with a non-zero code

#### Scenario: Wrong arguments
- **WHEN** the environment is missing or is neither `dev` nor `prod`, the business id or the file path is missing, or the file cannot be read
- **THEN** the command prints the usage or the reason, exits with a non-zero code, and reads and writes nothing in any environment

#### Scenario: An unknown or inactive business
- **WHEN** the business id is not a UUID, or matches no active business of `dev`
- **THEN** the command refuses before writing anything, and exits with a non-zero code

#### Scenario: What the command prints
- **WHEN** the command prints a summary or a list of problems
- **THEN** it shows no product name, price, price text, price note, or description, only the business's name, counts, positions, field names, and whether an open draft would be replaced

### Requirement: All or nothing for catalogs
The import command SHALL check the whole file before it writes anything. If any part breaks a rule, it SHALL refuse the file, list every problem with the product's position and the field, and write nothing. A valid file SHALL be written in one transaction.

#### Scenario: One invalid product
- **WHEN** one product of the file breaks a rule and the others are valid
- **THEN** nothing is written, and the problem is listed with the product's position in the file and the field, without the invalid value

#### Scenario: A failure while writing
- **WHEN** the database fails while a valid file is written
- **THEN** the transaction rolls back, the business's open draft and published catalog are as they were, and the command exits with a non-zero code

### Requirement: One open draft per business
A business SHALL have at most one open draft. Applying a file SHALL discard the open draft, if there is one, and open a new one. Importing SHALL never change the published catalog.

#### Scenario: Importing over an open draft
- **WHEN** a business has an open draft with edited products and a new file is applied
- **THEN** the old draft is discarded with its edits, and the new draft holds only the new file's products

#### Scenario: Importing over a published catalog
- **WHEN** a business has a published catalog and a new file is applied
- **THEN** `GET /businesses/{id}/catalog` returns the same products as before, until the new draft is published

### Requirement: Import record for catalogs
Each applied file SHALL be recorded in the environment's database with the business, `source.kind`, `source.sha256`, `model`, `promptVersion`, the currency, the time it was applied, and whether it is a draft, discarded, or published. Its products under review SHALL stay recorded after it is published or discarded. The menu file itself SHALL never be stored.

#### Scenario: An applied file
- **WHEN** a catalog file is applied
- **THEN** the database has a record of it with those values and its status is draft, and its products are stored as products under review

#### Scenario: A dry run
- **WHEN** the command runs without the apply option
- **THEN** no record is added and no draft changes

### Requirement: Price note
A product with no price SHALL be able to carry a price note: the menu's own words about its price, such as "Precio del día", "Según temporada", or "Consultar". A product with a price SHALL have no price note. On import, the note of a product with no price SHALL be its price text.

#### Scenario: A price that depends on the day
- **WHEN** a file has the product "Sopa del día" with the price `null` and the price text `Precio del día`
- **THEN** its draft product has the price `null` and the price note `Precio del día`, and it is published with both

#### Scenario: A product with a price
- **WHEN** a file has a product with the price 8000 and the price text `8.000`
- **THEN** its price note is `null`

#### Scenario: No price and no text
- **WHEN** a file has a product with no price and no price text
- **THEN** its price note is `null`, and it is published with neither

### Requirement: Reading a price text
The system SHALL read the amount of a price text in the catalog's currency with the rules of the first scenario. It SHALL return no amount when the text does not hold exactly one clear amount, or holds a word or sign it does not know. Free is `0`.

#### Scenario: Price texts and their amounts
- **WHEN** a price text is read
- **THEN** the amount is the one in this table

| Text | Currency | Amount |
|---|---|---|
| `12.000`, `12,000`, `12000`, `12 mil`, `12k`, `12.000,00` | `COP` | 12000 |
| `12,5 mil`, `12.5k` | `COP` | 12500 |
| `1.250.000`, `1'250.000` | `COP` | 1250000 |
| `12`, `12.5` (a bare number under 1000 means thousands) | `COP` | 12000, 12500 |
| `9.50`, `9,5 €`, `1.200,50` | `EUR` | 9.5, 9.5, 1200.5 (never thousands) |
| `2x20.000`, `2 por 20 mil`, `2 en 20k` | `COP` | 20000, the total |
| `gratis`, `sin costo`, `0` | Either | 0 |
| `$ 12.000 c/u`, `12.000 pesos`, `+ 2.000`, `9 € por persona` | Either | The amount: these words and signs change nothing |

#### Scenario: Texts with no clear amount
- **WHEN** the text has no amount, several amounts (`12.000 - 15.000`), a word that could change the amount (`desde 12.000`, `hasta 9 €`, `un millón`), or is an offer (`2x1`, `3x2`)
- **THEN** no amount is read

### Requirement: Price doubts
The system SHALL compute the doubts of each draft product with the rules of the first scenario, every time the draft is read, from the stored values, and from the file for the import command's summary. Doubts in a file SHALL never be used. A product the admin has saved SHALL have no `mismatch`, `unverified`, or `no_source`, since the admin typed its price.

#### Scenario: Doubts and their rules
- **WHEN** the doubts of a product are computed
- **THEN** it has the doubts of this table whose rule applies, in this order

| Doubt | Rule |
|---|---|
| `half_name` | No price, no price text, and no description, and the product just before or after it in the same category has a price: it is likely half of a name written in two lines. An excluded product next to it counts as no neighbor, and the search does not go past it. A product with this doubt has no other |
| `missing_price` | No price |
| `no_source` | A price with no price text |
| `unverified` | A price whose price text gives no amount under "Reading a price text" |
| `mismatch` | A price that differs from the amount of its price text |
| `unlikely` | In `COP`, a price above 0 and under 1000, or with decimals. In `EUR`, a price above 500 |

#### Scenario: A price that matches its text
- **WHEN** a `COP` product has the price 12000 and the price text `12 mil`
- **THEN** it has no doubts

#### Scenario: A conversion mistake
- **WHEN** a `COP` product has the price 12 and the price text `12 mil`
- **THEN** its doubts are `mismatch` and `unlikely`

#### Scenario: A price saved by the admin
- **WHEN** the admin saved a product with the price 15000, and its price text from the file is `12 mil`
- **THEN** it has no `mismatch`

#### Scenario: Excluded products
- **WHEN** a product is excluded from publishing
- **THEN** its doubts are still shown, but they never block publishing, and it is not a neighbor for `half_name`

### Requirement: Admin catalog routes
The routes `GET /businesses/{id}/catalog/draft`, `PUT /businesses/{id}/catalog/draft/items/{position}`, and `POST /businesses/{id}/catalog/draft/publish` SHALL follow "Admin key" and "Editing an inactive or unknown business" of the business-editing spec. Each request SHALL write one log line with no headers, key, or body text.

#### Scenario: No key
- **WHEN** a client calls a catalog admin route without the admin key
- **THEN** the response is `401` with `{ "error": "unauthorized" }`, and nothing is read or written

#### Scenario: An unknown or inactive business
- **WHEN** an authorized client calls a catalog admin route with an id that matches no active business, or is not a UUID
- **THEN** the response is `404` with `{ "error": "not_found" }`

#### Scenario: No open draft
- **WHEN** an authorized client calls a catalog admin route for an active business with no open draft, which is always the case in `prod`
- **THEN** the response is `404` with `{ "error": "no_draft" }`

#### Scenario: Server failure
- **WHEN** a catalog admin route cannot read or write the database
- **THEN** the response is `500` with `{ "error": "internal_error" }` and the details are written only to the logs

### Requirement: Reading the draft
`GET /businesses/{id}/catalog/draft` SHALL return the open draft of an active business: its currency, the time it was imported, its revision, whether it can be published, and every product under review in file order with its position, values, price text, price note, its photo name, whether it is excluded or was saved by the admin, and its doubts.

#### Scenario: A draft with a doubt
- **WHEN** an authorized client reads a draft whose second product has the price 12 and the price text `12 mil`
- **THEN** the response is `200` with a body of the form `{ "draft": { "currency": "COP", "importedAt": "2026-12-01T15:04:05.000Z", "revision": 0, "canPublish": false, "items": [ { "position": 0, "category": "Bebidas", "name": "Limonada", "variant": null, "priceText": "8.000", "price": 8000, "priceNote": null, "description": null, "photo": "c0535e4be2b79ffd93291305436bf889314e4a3faec05ecffcbb7df31ad9e51a.jpg", "excluded": false, "edited": false, "doubts": [] }, { "position": 1, "category": "Bebidas", "name": "Jugo natural", "variant": "Lulo", "priceText": "12 mil", "price": 12, "priceNote": null, "description": null, "photo": null, "excluded": false, "edited": false, "doubts": ["mismatch", "unlikely"] } ] } }`

#### Scenario: Can it be published
- **WHEN** a draft is read
- **THEN** `canPublish` is `true` only when at least one product is not excluded, and no product that is not excluded has `mismatch`, `unverified`, or `no_source`

### Requirement: Saving a draft product
`PUT /businesses/{id}/catalog/draft/items/{position}` SHALL take `{ "category", "name", "variant", "price", "priceNote", "description", "excluded" }`, with the rules of "Catalog file" and "Price note", and replace that product of the open draft. It SHALL keep the price text and the photo, mark the product as saved by the admin, add 1 to the revision, and return the whole draft.

#### Scenario: Correcting a price
- **WHEN** an authorized client saves the second product of a draft with the price 12000
- **THEN** the response is `200` with the draft as in "Reading the draft", where that product has the price 12000, `"edited": true`, and no `mismatch`, and the revision is 1 higher

#### Scenario: The photo is kept
- **WHEN** an authorized client saves a product that has a photo
- **THEN** the product keeps its photo, and a body with a `photo` field is refused with `invalid_item`, since a photo changes only with "Product photo update"

#### Scenario: Excluding a product
- **WHEN** an authorized client saves a product with `"excluded": true`
- **THEN** it stays in the draft, and it is not published

#### Scenario: Writing a price note
- **WHEN** an authorized client saves a product with the price `null` and the price note `Según temporada`
- **THEN** the response is `200`, and that product has that note and no `mismatch`, `unverified`, or `no_source`

#### Scenario: An invalid product
- **WHEN** the body is not a JSON object with exactly those seven fields, a value breaks its rule, `priceNote` is not `null` or a text of 1 to 120 characters, `excluded` is not `true` or `false`, or the product has both a price and a price note
- **THEN** the response is `400` with `{ "error": "invalid_item" }`, and the draft does not change

#### Scenario: A position outside the draft
- **WHEN** the position is not a whole number from 0 to the number of products minus 1
- **THEN** the response is `404` with `{ "error": "not_found" }`, and the draft does not change

#### Scenario: Saving twice
- **WHEN** the same product is saved twice with the same values
- **THEN** both responses are `200` with the same product, and the revision is 2 higher than before

#### Scenario: The draft closes while saving
- **WHEN** the draft is published or replaced after the request arrives and before the product is saved
- **THEN** the response is `404` with `{ "error": "no_draft" }`, and no product under review changes

#### Scenario: Order of the checks when saving
- **WHEN** a request to save a product breaks more than one rule
- **THEN** after the admin key, the response is the first that fails of: the body (`invalid_item`), the business (`not_found`), the open draft (`no_draft`), and the position (`not_found`)

### Requirement: Content fingerprint
The fingerprint of a published catalog SHALL be the SHA-256, as 64 lowercase hexadecimal characters, of the UTF-8 bytes of a JSON list with no spaces. The list SHALL have one list per product, ordered by position, holding position, category, name, variant, price, price note, currency, and description, in that order, and then the photo name only when the product has one. A price SHALL be text with two decimals. Ids SHALL never be part of it.

#### Scenario: A known catalog
- **WHEN** a `COP` catalog has "Pan de bono" in "Panes" at 2500 in position 0, and "Sopa del día" in "Almuerzos" with no price and the price note `Precio del día` in position 1, with no variants or descriptions
- **THEN** the list is `[[0,"Panes","Pan de bono",null,"2500.00",null,"COP",null],[1,"Almuerzos","Sopa del día",null,null,"Precio del día","COP",null]]`, and the fingerprint is `d84e1e04ab3c93b78f9d6be4f6b3b2b63d902353e6aaa9e8078205e6ed2610ad`

#### Scenario: A known catalog with a photo
- **WHEN** the same catalog has the photo `c0535e4be2b79ffd93291305436bf889314e4a3faec05ecffcbb7df31ad9e51a.jpg` in its first product
- **THEN** the list is `[[0,"Panes","Pan de bono",null,"2500.00",null,"COP",null,"c0535e4be2b79ffd93291305436bf889314e4a3faec05ecffcbb7df31ad9e51a.jpg"],[1,"Almuerzos","Sopa del día",null,null,"Precio del día","COP",null]]`, and the fingerprint is `e9e3d55da5183d523796426d6f5481b8346a7fe03ed5d1113f5eff7a7bd2c7df`

#### Scenario: Catalogs published before photos existed
- **WHEN** a catalog without photos was published before this rule included them
- **THEN** its fingerprint is the same as before, so it can still be promoted and compared

#### Scenario: A photo changed after publishing
- **WHEN** a photo changes with "Product photo update"
- **THEN** the fingerprint is computed again from the published products and stored in the import record, all at once

#### Scenario: Any visible change
- **WHEN** a price, a text, a photo, the currency, the order, or the set of products of a catalog changes
- **THEN** its fingerprint changes

#### Scenario: The same content in two environments
- **WHEN** two catalogs have the same products in the same order, with different ids and business ids
- **THEN** they have the same fingerprint

### Requirement: Publishing a catalog
`POST /businesses/{id}/catalog/draft/publish` SHALL take `{ "revision" }`, the revision the admin reviewed. When the draft can be published, it SHALL, all at once: replace the business's published products with the draft's products that are not excluded, in file order; mark the draft as published; and store the fingerprint of what it published. It SHALL return the published catalog.

#### Scenario: Publishing a reviewed draft
- **WHEN** an authorized client publishes a draft that can be published, with its current revision
- **THEN** the response is `200` with `{ "catalog": ... }` in the form of "Public catalog", `GET /businesses/{id}/catalog` returns those products from then on, and the import record holds their fingerprint under "Content fingerprint"

#### Scenario: Doubtful prices
- **WHEN** a product that is not excluded has `mismatch`, `unverified`, or `no_source`
- **THEN** the response is `409` with `{ "error": "doubtful_prices", "positions": [...] }`, listing those products' positions, and nothing changes

#### Scenario: A product with no price
- **WHEN** a product that is not excluded has no price and no blocking doubt
- **THEN** the draft can be published, and that product is published with a `null` price and its price note

#### Scenario: Everything excluded
- **WHEN** every product of the draft is excluded
- **THEN** the response is `409` with `{ "error": "empty_draft" }`, and nothing changes

#### Scenario: The draft changed after it was reviewed
- **WHEN** `revision` differs from the draft's current revision, for example because a product was saved in another tab
- **THEN** the response is `409` with `{ "error": "draft_changed" }`, and nothing changes

#### Scenario: Order of the checks when publishing
- **WHEN** a request to publish breaks more than one rule
- **THEN** after the admin key, the response is the first that fails of: the body (`invalid_request`), the business (`not_found`), the open draft (`no_draft`), the revision (`draft_changed`), an empty draft (`empty_draft`), and doubtful prices (`doubtful_prices`)

#### Scenario: Several problems at once
- **WHEN** `revision` differs from the draft's current revision, and a product that is not excluded also has `mismatch`
- **THEN** the response is `409` with `{ "error": "draft_changed" }`, since the doubts of a revision the admin did not review are not useful, and nothing changes

#### Scenario: A missing or invalid revision
- **WHEN** the body has no `revision`, or it is not a whole number
- **THEN** the response is `400` with `{ "error": "invalid_request" }`, and nothing changes

#### Scenario: Publishing replaces the catalog
- **WHEN** a business with a published catalog publishes a new draft
- **THEN** only the new draft's products are published, and they have new ids

### Requirement: Catalog promotion
A person SHALL copy the catalog published in `dev` for one business to `prod` with a command run from their machine, naming the business by its Google place id. It SHALL write in `prod` exactly the products it read from `dev`, in one transaction, and SHALL check the result against the `dev` fingerprint before committing. It is the only way a catalog reaches `prod`.

#### Scenario: Dry run
- **WHEN** the command runs with a place id, without the apply option
- **THEN** it prints the business's name, the number of products of the `dev` catalog, the `dev` fingerprint, and the fingerprint of the current `prod` catalog or that there is none, and writes nothing

#### Scenario: Promoting a catalog
- **WHEN** the command runs with the apply option, and the person types `prod` when asked
- **THEN** `prod` gets a published import record with the source kind, menu SHA-256, model, prompt version, currency, and fingerprint of the `dev` import and the id of that import, and its published products become those of `dev`, with new ids

#### Scenario: Photos of the catalog
- **WHEN** a catalog with photos is promoted
- **THEN** the photos that `prod` does not use yet are copied from the photo storage of `dev` to the one of `prod`, after the person types `prod` and before the transaction, and the dry run prints how many would be copied

#### Scenario: A photo cannot be copied
- **WHEN** a photo is missing in `dev`, its content does not match its name, or it cannot be stored in `prod`
- **THEN** the command stops before the transaction, the catalog of `prod` is as it was, and the command exits with a non-zero code

#### Scenario: The result does not match
- **WHEN** the fingerprint computed from the products written in `prod` differs from the `dev` fingerprint
- **THEN** the transaction rolls back, `prod` is as it was, and the command exits with a non-zero code

#### Scenario: Already up to date
- **WHEN** the latest published import of that business in `prod` has the same fingerprint as in `dev`
- **THEN** the command says so and writes nothing, so running it twice changes nothing

#### Scenario: Nothing to promote
- **WHEN** the place id matches no active business in `dev` or in `prod`, or the `dev` business has no published catalog
- **THEN** the command refuses before writing anything, and exits with a non-zero code

#### Scenario: Confirmation not given
- **WHEN** the person types anything other than `prod`
- **THEN** the command stops, and `prod` does not change

#### Scenario: Comparing the environments
- **WHEN** the latest published import of a business has the same fingerprint in `dev` and in `prod`
- **THEN** both environments publish the same catalog for that business

#### Scenario: What the command prints
- **WHEN** the command prints anything
- **THEN** it shows no product name, price, price note, description, or photo name, only the business's name, counts, and fingerprints

### Requirement: Public catalog
The API SHALL expose `GET /businesses/{id}/catalog`, with no authentication, returning the published products of an active business in file order, with the catalog's currency. Each product SHALL have exactly `id`, `category`, `name`, `variant`, `price`, `priceNote`, `description`, and `photo`, the stored name of its photo or `null`. No product under review, price text, or doubt SHALL be returned.

#### Scenario: A published catalog
- **WHEN** a client calls `GET /businesses/{id}/catalog` for an active business with a published catalog
- **THEN** the response is `200` with a body of the form `{ "currency": "COP", "products": [ { "id": "4f1c2b7e-0a7d-4c55-9d1e-6b2f8e3a9c10", "category": "Bebidas", "name": "Limonada", "variant": null, "price": 8000, "priceNote": null, "description": null, "photo": "c0535e4be2b79ffd93291305436bf889314e4a3faec05ecffcbb7df31ad9e51a.jpg" }, { "id": "9a3d5e21-7c4b-4f0e-8b6a-2d1c0f9e8a77", "category": "Almuerzos", "name": "Sopa del día", "variant": null, "price": null, "priceNote": "Precio del día", "description": null, "photo": null } ] }`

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
| A catalog editor in admin mode | The admin routes exist. The editor comes in its own change. The published catalog is shown, and ordered from, on the store page of the directory spec. |
| Importing or reviewing a catalog in `prod` | Catalogs are reviewed in `dev` and promoted ("Catalog promotion"). |
| Promoting several businesses at once, or promoting from `prod` to `dev` | One business per run, in one direction. |
| Reading menu files in AWS: uploads, file storage, queues, or model calls from the API | The extraction runs in `catalog-lab`, outside AWS. |
| Storing the menu file | Only its SHA-256 and kind are kept. The menu belongs to its owner. |
| Adding a product through the API | A missing product is added to the file, which is imported again. |
| Keeping product ids across publishes | The store page addresses a business, never a product. An order kept in a browser tab drops the products a new publish replaced ("Store page order memory" of the directory spec). |
| Drops, reservations, stock, "Agotado", and changes by prompt | Later steps of the store. The store page orders only from the published products. |
| Undoing a publish | The previous file is imported, published, and promoted again. |
| Photos uploaded by the owners of the businesses or by visitors | The team adds them in admin mode. |
| Several photos per product, and photos in the catalog file | One photo per product, added in admin mode, which reduces it. An import keeps the published ones ("Photos kept by an import"). |
| Currencies other than `COP` and `EUR` | |

#### Scenario: A change proposes an excluded item
- **WHEN** a change adds an item from the table
- **THEN** the same change removes its row from the table and specifies the new behavior as requirements

### Requirement: Photo upload
A photo SHALL be stored under a name made from its content: its SHA-256 as 64 lowercase hexadecimal characters, then `.jpg` or `.webp`. The database SHALL keep only that name. Photos come in only from the store page in admin mode ("Product photo control" of the business-editing spec), and SHALL be the business's own, used with its permission.

#### Scenario: The same photo twice
- **WHEN** the same image is stored twice, or for two products
- **THEN** it has one name, and it is stored once

#### Scenario: A changed photo
- **WHEN** a product's photo is replaced by another image
- **THEN** the new image is stored under its own name, and the old one stays stored with no product of `dev` using it

#### Scenario: Whose photos
- **WHEN** a photo is added to the catalog of a real business
- **THEN** it is the business's own photo, used with its permission, and never a stock photo or one taken from another site

### Requirement: Photos kept by an import
The import command SHALL give each product of the file the photo of the business's published product with the same category and name, the first by position that has one. The catalog file SHALL have no photos: a photo changes or is removed only with "Product photo update".

#### Scenario: A new menu over a catalog with photos
- **WHEN** a photo was added to "Napoleón" from the store page, and a new file has "Napoleón" in the same category with another price
- **THEN** the draft has the new price and the same photo

#### Scenario: A new size of the same product
- **WHEN** the published "Napoleón" has a photo and only the size "1 Libra", and the new file has "1 Libra" and "1/2 Libra"
- **THEN** both sizes have that photo in the draft

#### Scenario: A renamed or moved product
- **WHEN** the file has the product with another name or in another category
- **THEN** it has no photo in the draft

#### Scenario: A file with a photo field
- **WHEN** a product of the file has a `photo` field
- **THEN** the file is refused as in "Catalog file", since that field is not listed

#### Scenario: What the dry run says
- **WHEN** the command runs without the apply option
- **THEN** its summary also has how many products would keep a published photo, and nothing is written

### Requirement: Product photo update
`PUT /businesses/{id}/catalog/photo` SHALL take `{ "productIds", "photo" }`, with 1 to 50 ids of published products and a stored name in the form of "Photo upload", or `null` to remove the photo. It SHALL set the photo of those products, in the published catalog and in the open draft, all at once, and return `200` with the published catalog. It SHALL follow "Admin key" and "Editing an inactive or unknown business" of the business-editing spec.

#### Scenario: Adding a photo to a published product
- **WHEN** an authorized client sends the ids of the two sizes of "Napoleón" and a stored name
- **THEN** the response is `200` with the body of "Public catalog", both products have that photo from then on, and no id, price, text, or position changes

#### Scenario: The fingerprint follows
- **WHEN** a photo of a published catalog changes with this route
- **THEN** the import record of that catalog holds the fingerprint of its products with the new photo, so `promote-catalog` sees a change and can promote it

#### Scenario: An open draft
- **WHEN** the business has an open draft with products of the same category and name
- **THEN** those get the same photo, and the revision of the draft is 1 higher

#### Scenario: Two photos at the same time
- **WHEN** two requests change photos of different products of a business at the same time
- **THEN** both photos are stored, and the fingerprint covers both

#### Scenario: An invalid request
- **WHEN** the body has another field, lacks one, has no ids, more than 50, a repeated id, or one that is not a UUID, or the photo has another form
- **THEN** the response is `400` with `{ "error": "invalid_photo" }`, and nothing changes

#### Scenario: Products that are no longer published
- **WHEN** one of the ids is not a published product of that business, for example because its catalog was published again
- **THEN** the response is `409` with `{ "error": "catalog_changed" }`, and nothing changes

#### Scenario: A promoted catalog
- **WHEN** the published catalog was written by `promote-catalog`, which is always the case in `prod`
- **THEN** the response is `409` with `{ "error": "promoted_catalog" }`, and nothing changes, since a catalog reaches `prod` only by promotion

#### Scenario: Order of the checks when changing a photo
- **WHEN** a request breaks more than one rule
- **THEN** after the admin key, the response is the first that fails of: the body (`invalid_photo`), the business (`not_found`), a promoted catalog (`promoted_catalog`), and the ids (`catalog_changed`)

#### Scenario: Logs and failures
- **WHEN** the route is called
- **THEN** it writes one log line as the other admin catalog routes do, and a failure of the database is answered with `500` and `{ "error": "internal_error" }`

### Requirement: Store name
A business MAY have a store name, which gives its store page a readable address ("Store page address" of the directory spec). A valid name SHALL follow the rules of an Instagram username: 1 to 30 characters, each a letter `a` to `z`, a digit, a period, or an underscore, with no period at the start or the end and no two periods together. Capital letters SHALL count as small ones, and the name SHALL be stored in small letters. No two businesses of one environment SHALL have the same name.

#### Scenario: Valid names
- **WHEN** a name is `coffe_cake`, `coffe.cake`, `pan2`, `_dulce_`, or `p`
- **THEN** it is valid

#### Scenario: Capital letters
- **WHEN** a person gives the name `Coffe_Cake`
- **THEN** it is stored as `coffe_cake`, and it is the same name as `coffe_cake` for every rule of this requirement

#### Scenario: Invalid names
- **WHEN** a name is empty, has more than 30 characters, has an accent, an `ñ`, a space, a hyphen, or any other sign, starts or ends with a period, or has two periods together, as in `café`, `coffe-cake`, `.coffe`, or `coffe..cake`
- **THEN** it is not valid, and the database refuses it too, as it refuses a stored name with a capital letter

#### Scenario: No name by default
- **WHEN** a business is added by an import, or has never been given a name
- **THEN** it has no store name

### Requirement: Store name command
A person SHALL set, change, or remove the store name of one active business of one environment with a command run from their machine, naming the business by its Google place id. Without the apply option it SHALL only print what it would do. With it, `prod` SHALL ask the person to type `prod` first. It SHALL print only the business's name and store names.

#### Scenario: Dry run
- **WHEN** the command runs for `dev` or `prod` with a place id and a valid name, without the apply option
- **THEN** it prints the business's name, its current store name or that it has none, the new one in small letters, and whether the business has a published catalog, and writes nothing

#### Scenario: Setting a name
- **WHEN** the command runs with the apply option, and the person types `prod` when the environment is `prod`
- **THEN** the business gets that store name, and the next `GET /businesses` returns it as `storeName`

#### Scenario: Changing a name
- **WHEN** the business already has a store name and the command sets another one
- **THEN** the dry run and the apply say that the address with the old name will stop working, and after the apply only the new one works

#### Scenario: Removing a name
- **WHEN** the command runs with the remove option instead of a name
- **THEN** the business has no store name, and its store address is `/store/{id}` again

#### Scenario: A name already in use
- **WHEN** another business of that environment, active or not, has that name
- **THEN** the command refuses before writing anything, names that business, and exits with a non-zero code

#### Scenario: Setting the name it already has
- **WHEN** the business already has that store name
- **THEN** the command says so and writes nothing

#### Scenario: A business without a catalog
- **WHEN** the business has no published catalog
- **THEN** the command still sets the name, and says that the store page appears once a catalog is published

#### Scenario: Refused input
- **WHEN** the environment is neither `dev` nor `prod`, the place id or the name is missing, the name is not valid ("Store name"), an option is unknown, or no active business of that environment has the place id
- **THEN** the command prints the usage or the reason, exits with a non-zero code, and writes nothing

#### Scenario: Confirmation not given
- **WHEN** the person types anything other than `prod`
- **THEN** the command stops, and `prod` does not change
