# Spec Delta

## ADDED Requirements

### Requirement: Photo storage
Each environment SHALL keep the photos of its catalogs in its own private Cloudflare R2 bucket, and serve them only through `/photos/{name}` of that environment's site. Photos SHALL be added only by `POST /photos` of the `dev` site, and copied to `prod` only by the promotion command of the business-catalog spec, with the developer's `wrangler login`. No photo of a real business SHALL be committed to the repository.

#### Scenario: One bucket per environment
- **WHEN** the photo storage of an environment is inspected
- **THEN** it is the bucket `alameda-{env}-photos`, with no public address of its own, reached only by that environment's Pages project and the promotion command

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
- **THEN** the deployment documentation gives the steps: remove it with "Product photo update" of the business-catalog spec, promote the catalog, and delete it from the buckets by its name, after which cached copies last 7 days at most

#### Scenario: Creating the storage
- **WHEN** an environment needs its photo storage
- **THEN** a person enables R2 once for the account, creates the bucket, and connects it to the Pages project, stores the admin key in the `dev` one, and the deployment documentation lists those steps

#### Scenario: No key of the storage
- **WHEN** the repository, the Lambda functions, and the SSM parameters are inspected
- **THEN** none holds a key of the photo storage, and no Lambda function can read or write it

### Requirement: Photo upload route
`POST /photos` of the `dev` site SHALL take the bytes of one JPEG or WebP photo of at most 150 KB (153,600 bytes) with the header `Authorization: Bearer {key}`, store it under the name of "Photo upload" of the business-catalog spec, and return `201` with `{ "photo": "{name}" }`. It SHALL check the admin key of `dev` before it reads the body.

#### Scenario: Storing a photo
- **WHEN** a client with the admin key sends a valid photo
- **THEN** it is stored with its content type, and `/photos/{name}` answers it

#### Scenario: The same photo twice
- **WHEN** the same bytes are sent twice
- **THEN** both responses are `201` with the same name, and the photo is stored once

#### Scenario: No key or a wrong key
- **WHEN** the header is missing or the key is not the admin key of `dev`
- **THEN** the response is `401` with `{ "error": "unauthorized" }`, the body is not read, and nothing is stored

#### Scenario: Not a valid photo
- **WHEN** the body is empty, over 150 KB, or not a JPEG or WebP by its first bytes
- **THEN** the response is `400` with `{ "error": "invalid_photo" }`, and nothing is stored

#### Scenario: The storage fails
- **WHEN** the photo cannot be stored
- **THEN** the response is `500` with `{ "error": "internal_error" }`

#### Scenario: The `prod` site
- **WHEN** a client calls `POST /photos` on the `prod` site
- **THEN** the response is `404` with no body, and nothing is stored, since the `prod` project has no admin key and its photos come with "Catalog promotion"

#### Scenario: Nothing secret in logs
- **WHEN** the route handles any request
- **THEN** it logs no header, no key, and no content of the photo

## MODIFIED Requirements

### Requirement: Frontend hosting
The system SHALL host the built frontend as static files on Cloudflare Pages, in one Pages project per environment, deployed by direct upload from the developer's machine. No AWS resource stores or serves the frontend. The site SHALL be served over HTTPS. A path with no matching file SHALL be answered with the app's page, so the app decides what to show, except `/photos` and the photo addresses.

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
- **WHEN** a browser requests or reloads `/store/{id}`, or any other path with no matching file and outside `/photos`
- **THEN** the site answers `200` with the app's page, and the app shows the store page or the directory as defined by "Store page address" of the directory spec

#### Scenario: Code in the hosting
- **WHEN** the code that runs on Cloudflare Pages is inspected
- **THEN** it is only the functions of `/photos` and `/photos/{name}`, deployed with the site, and every other request is served as a static file without running code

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

### Requirement: Backend deployment
The system SHALL deploy the backend as two Lambda functions: the API function behind an API Gateway HTTP API, and the assistant function behind an API Gateway REST API with response streaming. Together they SHALL expose over HTTPS the routes listed in the first scenario. Lambda logs SHALL go to CloudWatch Logs with a retention of 30 days, where Lambda and API errors are visible.

#### Scenario: The routes
- **WHEN** the APIs of an environment are inspected
- **THEN** they expose exactly the routes of this table

| Route | API | Spec |
|---|---|---|
| `GET /businesses` | HTTP API | directory, "Business list API" |
| `POST /businesses/{id}/opening-hours/interpretation` | HTTP API | business-editing, "Opening hours interpretation" |
| `PUT /businesses/{id}/opening-hours` | HTTP API | business-editing, "Opening hours update" |
| `PUT /businesses/{id}/closed-today` | HTTP API | business-editing, "Closed today update" |
| `GET /businesses/{id}/catalog` | HTTP API | business-catalog, "Public catalog" |
| `GET /businesses/{id}/catalog/draft` | HTTP API | business-catalog, "Reading the draft" |
| `PUT /businesses/{id}/catalog/draft/items/{position}` | HTTP API | business-catalog, "Saving a draft product" |
| `POST /businesses/{id}/catalog/draft/publish` | HTTP API | business-catalog, "Publishing a catalog" |
| `PUT /businesses/{id}/catalog/photo` | HTTP API | business-catalog, "Product photo update" |
| `POST /assistant` | REST API, streamed | directory-assistant, "Assistant route" |

#### Scenario: The API is reachable (002 AC-2.1)
- **WHEN** a client calls `GET /businesses` on the API URL of an environment over HTTPS
- **THEN** the Lambda function answers through API Gateway

#### Scenario: The editing routes are reachable
- **WHEN** a browser on the frontend origin of an environment calls one of the two opening hours routes, the closed today route, one of the three admin catalog routes, or the product photo route with an `Authorization` header and a JSON body
- **THEN** the Lambda function answers through API Gateway, and the cross-origin preflight allows that method and those headers

#### Scenario: The assistant route streams
- **WHEN** a browser on the frontend origin of an environment posts a JSON body to `POST /assistant` on the assistant API URL
- **THEN** the assistant function answers through the REST API, each event reaches the browser as it is written, and the cross-origin preflight allows that method and the `Content-Type` header

#### Scenario: The assistant function's limits
- **WHEN** the assistant function is inspected
- **THEN** its timeout is longer than a run's time budget, while the API function keeps its own timeout
- **AND** 5 simultaneous runs are reserved for it in each environment, which is also the most it can use, and the API function has no reservation

#### Scenario: The assistant is busy
- **WHEN** a question arrives at `POST /assistant` while the 5 reserved runs are in use
- **THEN** it is refused with an error status that the frontend origin can read, without running the assistant function, and the directory shows the error text of "Assistant failures" of the directory-assistant spec
- **AND** the routes of the HTTP API are not affected

#### Scenario: Throttling of the assistant route
- **WHEN** requests to `POST /assistant` exceed the rate or the burst set in the template, counting all visitors together
- **THEN** API Gateway answers `429` without running the assistant function, and the routes of the HTTP API are not affected

#### Scenario: Logs and retention (002 AC-2.5, 002 NFR-5)
- **WHEN** either Lambda function writes a log or fails
- **THEN** the entry is in CloudWatch Logs and is kept for 30 days

### Requirement: Least privilege and secrets
The repository SHALL contain no credentials, tokens, account IDs, or database passwords, and the application SHALL never read the database password. All database access SHALL go through the RDS Data API, controlled by IAM permissions and the Aurora-managed secret. The admin key, the Anthropic API key, and the Voyage AI API key SHALL be encrypted SSM parameters per environment, read at run time. Each Lambda role SHALL have only the permissions its function needs.

#### Scenario: Lambda permissions (002 AC-2.3)
- **WHEN** the API function's execution role is inspected
- **THEN** it can only write logs, call `rds-data:ExecuteStatement` on this environment's cluster, call `secretsmanager:GetSecretValue` on this environment's database secret, call `ssm:GetParameter` on this environment's admin key and Anthropic API key, and call `kms:Decrypt` only through SSM and only for those two parameters

#### Scenario: Assistant function permissions
- **WHEN** the assistant function's execution role is inspected
- **THEN** it can only write logs, call `rds-data:ExecuteStatement` on this environment's cluster, call `secretsmanager:GetSecretValue` on this environment's database secret, call `ssm:GetParameter` on this environment's Anthropic API key and Voyage AI API key, and call `kms:Decrypt` only through SSM and only for those two parameters
- **AND** it cannot read the admin key

#### Scenario: Database access path (002 AC-2.2, 002 I-4, 002 I-5)
- **WHEN** a Lambda function reads the database
- **THEN** it uses the RDS Data API over HTTPS, runs outside the VPC, and opens no database connection

#### Scenario: Nothing secret in the repository (002 section 3, 002 NFR-2)
- **WHEN** the repository or the Lambda environment variables are inspected
- **THEN** they contain no credential, token, account ID, or password, and environment-specific values come from deploy-time parameters and environment variables

#### Scenario: Secret parameters
- **WHEN** the admin key, the Anthropic API key, or the Voyage AI API key of an environment is inspected
- **THEN** it is an SSM `SecureString` parameter under that environment's path, the Lambda environment variables hold only the parameter names, and the other environment cannot read it

#### Scenario: The admin key in Cloudflare
- **WHEN** the settings of the Pages projects are inspected
- **THEN** the `dev` project holds a copy of the admin key of `dev` as an encrypted secret, the `prod` project holds none, and the deployment documentation says to replace both copies when the key is rotated

#### Scenario: Cloudflare authentication (002 section 3)
- **WHEN** the developer deploys the frontend
- **THEN** they authenticate with `wrangler login`, and no Cloudflare key is stored in files or environment variables
