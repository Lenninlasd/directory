# Spec Delta

## ADDED Requirements

### Requirement: Photo storage
Each environment SHALL keep the photos of its catalogs in its own private Cloudflare R2 bucket, and serve them only through `/photos/{name}` of that environment's site. Photos SHALL be added only by the commands of the business-catalog spec, with the developer's `wrangler login`. No photo of a real business SHALL be committed to the repository.

#### Scenario: One bucket per environment
- **WHEN** the photo storage of an environment is inspected
- **THEN** it is the bucket `alameda-{env}-photos`, with no public address of its own, read only by that environment's Pages project

#### Scenario: A stored photo
- **WHEN** a browser requests `/photos/{name}` with the name of a stored photo
- **THEN** the site answers `200` with the photo, its content type (`image/jpeg` or `image/webp`), `X-Content-Type-Options: nosniff`, and `Cache-Control: public, max-age=604800, immutable`

#### Scenario: No such photo
- **WHEN** the name has another form than 64 lowercase hexadecimal characters and `.jpg` or `.webp`, or no stored photo has it
- **THEN** the site answers `404` with no body and `Cache-Control: no-store`, and never with the app's page

#### Scenario: Cloudflare's cache
- **WHEN** a photo is requested again in the same Cloudflare data center while its cached copy is valid
- **THEN** it can be answered from the cache, without reading the bucket

#### Scenario: Withdrawing a photo
- **WHEN** a business asks to remove a photo
- **THEN** the deployment documentation gives the steps: publish and promote the catalog without it, and delete it from the buckets by its name, after which cached copies last 7 days at most

#### Scenario: Creating the storage
- **WHEN** an environment needs its photo storage
- **THEN** a person enables R2 once for the account, creates the bucket, and connects it to the Pages project, and the deployment documentation lists those steps

#### Scenario: No new secret
- **WHEN** the repository, the Lambda functions, and the SSM parameters are inspected
- **THEN** none holds a key of the photo storage, and no Lambda function can read or write it

## MODIFIED Requirements

### Requirement: Frontend hosting
The system SHALL host the built frontend as static files on Cloudflare Pages, in one Pages project per environment, deployed by direct upload from the developer's machine. No AWS resource stores or serves the frontend. The site SHALL be served over HTTPS. A path with no matching file SHALL be answered with the app's page, so the app decides what to show, except the photo addresses of "Photo storage".

#### Scenario: HTTPS only (002 AC-4.2)
- **WHEN** a browser requests the site over HTTP
- **THEN** it is redirected to HTTPS

#### Scenario: One project per environment (002 AC-4.1, 002 I-3)
- **WHEN** the frontend of an environment is published
- **THEN** it goes to that environment's Pages project, with no Git integration

#### Scenario: API address at build time (002 AC-4.4)
- **WHEN** the frontend is built for an environment
- **THEN** the build receives that environment's API base URL as `VITE_API_BASE_URL`, and its assistant API URL as `VITE_ASSISTANT_URL`

#### Scenario: A new version is published (002 AC-4.5, 002 EC-5)
- **WHEN** a new frontend version is deployed while visitors have the old one cached
- **THEN** new visits get the new version without waiting for stale cache entries

#### Scenario: A store page address
- **WHEN** a browser requests or reloads `/store/{id}`, or any other path with no matching file and outside `/photos/{name}`
- **THEN** the site answers `200` with the app's page, and the app shows the store page or the directory as defined by "Store page address" of the directory spec

#### Scenario: Code in the hosting
- **WHEN** the code that runs on Cloudflare Pages is inspected
- **THEN** it is only the function that answers `/photos/{name}`, deployed with the site, and every other request is served as a static file without running code

#### Scenario: No custom not-found page
- **WHEN** the built frontend is inspected
- **THEN** it has no top-level `404.html`, since that file would replace the app's page for unknown paths

### Requirement: Catalog storage
The database of each environment SHALL store catalog imports, the products under review, and the published products in separate tables, with the rules of the first scenario enforced by the database itself. No code path can store a negative price, another currency, a second open draft, a published import without its fingerprint, or the menu file.

#### Scenario: Tables and rules
- **WHEN** the database of an environment is inspected
- **THEN** it has the tables of this table, each with its rules

| Table | Holds | Rules |
|---|---|---|
| `catalog_imports` | One row per imported or promoted menu: the business, status, the menu's kind and SHA-256, model, prompt version, currency, revision, the SHA-256 of the published content, the import it was promoted from, and the times it was imported and published | Belongs to an existing business. Status is `draft`, `published`, or `discarded`. Kind is `pdf`, `image`, or `text`. Both SHA-256 values are 64 lowercase hexadecimal characters. Currency is `COP` or `EUR`. The revision starts at 0. A published import has its content SHA-256 |
| `catalog_import_items` | One row per product under review: the import, position, category, name, variant, price text, price, price note, description, photo name, and whether it is excluded or was saved by the admin | Belongs to an existing import. One product per position in an import. Price is empty or from 0 with two decimals. A product with a price has no price note. The photo name is empty or has the form of "Photo upload" in the business-catalog spec |
| `products` | One row per published product: the business, the import it came from, position, category, name, variant, price, price note, currency, description, photo name, and its embedding with the model that computed it | Belongs to an existing business and import. Price is empty or from 0 with two decimals. Currency is `COP` or `EUR`. A product with a price has no price note. The photo name is empty or has that same form. The embedding and its model are empty until the embeddings command fills them ("Stored embeddings" of the semantic-search spec) |

#### Scenario: One open draft per business
- **WHEN** a business already has a catalog import with status `draft`, and another one with status `draft` is written for it
- **THEN** the database refuses the second one

#### Scenario: A negative price or another currency
- **WHEN** a product under review or a published product has a negative price, or a published product has a currency other than `COP` or `EUR`
- **THEN** the database refuses it

#### Scenario: A price and a price note
- **WHEN** a product under review or a published product has both a price and a price note
- **THEN** the database refuses it

#### Scenario: A published import without its fingerprint
- **WHEN** a catalog import is marked as published without a content SHA-256
- **THEN** the database refuses it

#### Scenario: Review columns stay out of the live catalog
- **WHEN** the columns of `products` are inspected
- **THEN** it has no price text, excluded flag, or saved-by-admin flag, since those belong only to the products under review

#### Scenario: No menu file
- **WHEN** the columns of the three tables are inspected
- **THEN** none holds the menu file or its contents, only its kind and SHA-256

#### Scenario: The deployed backend
- **WHEN** the migrations run right after a stack update, as in "Database migrations"
- **THEN** the previous and the new backend work as before, since neither reads nor writes the new tables

#### Scenario: No photo file
- **WHEN** the columns of the three tables are inspected
- **THEN** none holds a photo or its original path, only its stored name

#### Scenario: Adding the photo columns
- **WHEN** the migrations that add the photo columns run right after a stack update
- **THEN** the previous backend works as before, since the new columns are empty and nothing it reads or writes needs them

#### Scenario: Adding the embedding columns
- **WHEN** the migration that adds the embedding columns to `businesses` and `products` runs right after a stack update
- **THEN** the previous backend works as before, since the new columns are empty and nothing it reads or writes needs them
