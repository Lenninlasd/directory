# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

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
