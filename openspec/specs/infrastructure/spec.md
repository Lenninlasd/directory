# infrastructure Specification

## Purpose
How the directory reaches the public: two environments (`dev` and `prod`) on AWS, with the frontend on Cloudflare Pages, all infrastructure described as code, a database that only accepts encrypted connections with a password, and a documented deployment run by a person. Ids in parentheses, such as (002 AC-2.1), name the acceptance criterion or decision of the archived spec that a scenario came from.

## Requirements

### Requirement: Environments
The system SHALL have two environments, `dev` and `prod`, each with its own full set of resources, separated by name: AWS resources in one account, in region `us-east-1` and tagged, one Neon project, and one Cloudflare Pages project. `prod` is created from the same template when the directory launches.

#### Scenario: Separate resources (002 I-1)
- **WHEN** a resource is created for one environment
- **THEN** it is not shared with the other environment, and its name, and its tags in AWS, identify its environment, except the Pages project of "Address of the `prod` site"

#### Scenario: Address of the `prod` site
- **WHEN** the frontend of `prod` is published
- **THEN** it goes to the Pages project `alamedapp`, and visitors open it at `https://alamedapp.pages.dev`

#### Scenario: One template for both (002 AC-1.2)
- **WHEN** the template is deployed to `dev` or to `prod`
- **THEN** only parameters differ, for example the environment name and the allowed origin, apart from the resources of "Retired Aurora cluster", which only `dev` has

#### Scenario: Region (002 I-6)
- **WHEN** an AWS resource or a Neon project is created
- **THEN** it is in `us-east-1`

### Requirement: Infrastructure as code
The system SHALL define all AWS resources of both environments in an AWS SAM template stored in the repository, and SHALL NOT require resources to be created or changed by hand in the AWS console. The only exception is the secret values of "Least privilege and secrets", which a person stores with a documented command, since their values must not be in the repository.

#### Scenario: Resources come from the template (002 AC-1.1, 002 I-2)
- **WHEN** an AWS resource of an environment exists
- **THEN** it is defined in the SAM template in the repository

#### Scenario: Manual steps are documented (002 AC-1.3, 002 AC-1.3a)
- **WHEN** something must be done by hand, such as a one-time account setup, creating the Cloudflare Pages project of an environment with Wrangler, or creating its Neon project in the Neon console
- **THEN** that step is listed in the deployment documentation

#### Scenario: Storing a secret value
- **WHEN** an environment needs its database connection string, admin key, Anthropic API key, or Voyage AI API key stored or replaced
- **THEN** a person runs the command in the deployment documentation from their terminal, and the value is never written to a file in the repository

#### Scenario: Spending limits of the providers
- **WHEN** the monthly spending limit of the Anthropic account, or a limit of the Voyage AI account, is set or changed
- **THEN** a person sets it in that provider's console, and the deployment documentation lists the step and the amount under its one-time manual setup

#### Scenario: Recreating an environment (002 NFR-4)
- **WHEN** an environment is destroyed and created again from the template
- **THEN** the result is the same, apart from data and the stored secret values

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

### Requirement: Cross-origin access
Each API SHALL allow cross-origin requests only from the frontend origin of the same environment, and never from `*` in `prod`.

#### Scenario: The frontend of the same environment (002 AC-2.4)
- **WHEN** a browser on the frontend origin of an environment calls that environment's HTTP API or assistant API
- **THEN** the response allows that origin

#### Scenario: Another origin (002 AC-2.4, 002 EC-2)
- **WHEN** a browser on any other origin calls either API
- **THEN** the response allows no origin and the browser blocks the call

### Requirement: Least privilege and secrets
The repository SHALL contain no credentials, tokens, account IDs, or database passwords. The database connection string, the admin key, the Anthropic API key, and the Voyage AI API key SHALL be encrypted SSM parameters per environment, read at run time. Each Lambda role SHALL have only the permissions its function needs.

#### Scenario: Lambda permissions (002 AC-2.3)
- **WHEN** the API function's execution role is inspected
- **THEN** it can only write logs, call `ssm:GetParameter` on this environment's database connection string, admin key, and Anthropic API key, and call `kms:Decrypt` only through SSM and only for those three parameters

#### Scenario: Assistant function permissions
- **WHEN** the assistant function's execution role is inspected
- **THEN** it can only write logs, call `ssm:GetParameter` on this environment's database connection string, Anthropic API key, and Voyage AI API key, and call `kms:Decrypt` only through SSM and only for those three parameters
- **AND** it cannot read the admin key

#### Scenario: Database access path (002 AC-2.2, 002 I-4, 002 I-5)
- **WHEN** a Lambda function reads the database
- **THEN** it reads the connection string from SSM, connects over TLS after checking the server's certificate, and closes the connection before the request ends
- **AND** a connection string that does not ask for that check is refused

#### Scenario: Nothing secret in the repository (002 section 3, 002 NFR-2)
- **WHEN** the repository or the Lambda environment variables are inspected
- **THEN** they contain no credential, token, account ID, or password, and environment-specific values come from deploy-time parameters and environment variables

#### Scenario: Secret parameters
- **WHEN** the database connection string, the admin key, the Anthropic API key, or the Voyage AI API key of an environment is inspected
- **THEN** it is an SSM `SecureString` parameter under that environment's path, the Lambda environment variables hold only the parameter names, and the other environment cannot read it

#### Scenario: The admin key in Cloudflare
- **WHEN** the settings of the Pages projects are inspected
- **THEN** the `dev` project holds a copy of the admin key of `dev` as an encrypted secret, the `prod` project holds none, and the deployment documentation says to replace both copies when the key is rotated

#### Scenario: Cloudflare authentication (002 section 3)
- **WHEN** the developer deploys the frontend
- **THEN** they authenticate with `wrangler login`, and no Cloudflare key is stored in files or environment variables

#### Scenario: Rotating the database password
- **WHEN** the database password of an environment has to be replaced
- **THEN** a person follows the steps in the deployment documentation, and the next request uses the new value without a deploy

#### Scenario: A database error in the logs
- **WHEN** a query fails and the error is logged
- **THEN** the entry has the database's message and error code, and never the connection string or the detail that quotes a stored row

### Requirement: Database capacity and cost
The databases of both environments SHALL scale to zero when idle and resume by themselves on the next query. Each SHALL use the smallest compute size available as its minimum, and a fixed maximum that limits the cost. On a plan with a monthly allowance of compute, a person SHALL check its use and move to a plan without one before `prod` runs out.

#### Scenario: Idle `dev` (002 NFR-3)
- **WHEN** `dev` receives no queries for 5 minutes
- **THEN** its database scales to zero, and compute is not charged until the next query

#### Scenario: Idle `prod`
- **WHEN** `prod` receives no queries for 5 minutes
- **THEN** its database scales to zero in the same way

#### Scenario: A visit to `prod` (002 NFR-3)
- **WHEN** a visitor opens the directory in `prod` after a quiet period
- **THEN** the database resumes by itself, and the list is shown without an error, within the time of "First visit after a quiet period"

#### Scenario: Performance budget (002 NFR-1)
- **WHEN** the first load is measured on a throttled mobile connection, with a cold Lambda start or a database that was scaled to zero, but not both
- **THEN** the infrastructure does not prevent the list from being visible in about 3 seconds

#### Scenario: First visit after a quiet period
- **WHEN** the first load is measured in the same way, with both a cold Lambda start and a database that was scaled to zero
- **THEN** the infrastructure does not prevent the list from being visible in about 4 seconds, and no error is shown

#### Scenario: The monthly allowance runs out
- **WHEN** a database has used up the compute that its plan allows in a month
- **THEN** the site shows its load error until the next month or until a person moves to a plan without an allowance, which needs no deploy and loses no data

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

### Requirement: Database migrations
The system SHALL provide a documented, repeatable way to apply `backend/migrations/*.sql` to the database of each environment: a script in the repository, run by the deploy command from the developer's machine, that applies them with the environment's connection string, which the script reads from SSM with the developer's AWS credentials.

#### Scenario: Running migrations (002 AC-5.1, 002 AC-5.2, 002 AC-5.2a)
- **WHEN** the deploy command runs for an environment
- **THEN** the pending migrations are applied in order over TLS, and the connection string is never printed or written to a file

#### Scenario: Compatibility with both backend versions (002 AC-5.3)
- **WHEN** a migration is written
- **THEN** it is compatible with both the previous and the new backend version (add first, remove in a later release), because migrations run right after the stack update

#### Scenario: A migration fails halfway (002 EC-4)
- **WHEN** a migration fails
- **THEN** its transaction rolls back and the release stops

### Requirement: Deployment process
A documented command sequence SHALL deploy the backend, run migrations, build the frontend, and publish it for a chosen environment. Deployment is run by a person from a terminal.

#### Scenario: Deploying an environment (002 AC-6.1)
- **WHEN** a team member runs the documented deploy for an environment
- **THEN** the backend is deployed, migrations run, and the frontend is built and published, giving a working public URL

#### Scenario: Production is explicit (002 AC-6.2)
- **WHEN** `dev` is deployed
- **THEN** `prod` does not change, and deploying to `prod` needs an explicit action by a person

#### Scenario: Rolling back (002 AC-6.3)
- **WHEN** a release has to be undone
- **THEN** the deployment documentation explains how to return to the previous backend and frontend version

### Requirement: Business data loading
Business rows of every environment SHALL be added, changed, or deactivated only with the import command of the business-import spec, run by a person from their machine, and reviewed in `dev` before `prod`. No business values SHALL be committed to the repository. The one exception is opening hours, which may also be changed through the editing routes of the business-editing spec.

#### Scenario: Adding or changing a business (002 AC-7.1)
- **WHEN** a business has to be added, changed, or deactivated
- **THEN** it is changed in the pipeline's handoff file and loaded with the import command, never by hand in the database and never with a committed data migration

#### Scenario: Changing opening hours
- **WHEN** a business's opening hours change
- **THEN** they may be changed through the editing routes in admin mode, following "Opening hours for writing", or arrive with the next import, as defined in "Opening hours edited in admin mode" of the business-import spec

#### Scenario: Only public business data (002 AC-7.2)
- **WHEN** a file is committed to the repository
- **THEN** the only business data it holds is invented and public in form, for tests and the `dev` seed: never a value of a real business, never a private field value, and no visitor data

#### Scenario: Review before prod
- **WHEN** businesses are loaded into `prod`
- **THEN** they come from the file last imported into `dev`, as defined in "Review in dev before prod" of the business-import spec

#### Scenario: The `dev` seed (002 AC-7.3)
- **WHEN** the migration script runs in `prod`
- **THEN** the sample rows of `backend/seeds/dev_businesses.sql` are not applied, since the seed is separate from data migrations and is only for `dev`

### Requirement: Continuous integration
On every pull request to `main`, a CI workflow SHALL install with the frozen lockfile and run lint, type check, tests, and the validation of the OpenSpec specs and changes. A failure SHALL block the merge. CI SHALL have no AWS credentials and SHALL NOT deploy.

#### Scenario: Checks on a pull request (002 AC-8.1)
- **WHEN** a pull request to `main` is opened or updated
- **THEN** CI runs `pnpm install --frozen-lockfile`, `pnpm -r lint`, `pnpm -r typecheck`, and `pnpm -r test`, and a failure blocks the merge

#### Scenario: Specs are validated
- **WHEN** a pull request to `main` is opened or updated
- **THEN** CI runs `pnpm spec:validate` (`openspec validate --all --strict`, plus a check that no scenario heading has fewer than four `#`), and a spec or change with a format error blocks the merge

#### Scenario: No deployment from CI (002 AC-8.2)
- **WHEN** the CI workflow runs
- **THEN** it has no AWS credentials and deploys nothing

### Requirement: Deliberate exclusions
The infrastructure SHALL NOT include the items in the table of the first scenario. Each was left out on purpose, and a change that adds one SHALL remove it from this table.

#### Scenario: Excluded items (002 section 8)
- **WHEN** an environment is inspected
- **THEN** none of the items in this table exists

| Excluded | Notes |
|---|---|
| A custom domain name and TLS certificate | The default `pages.dev` and API Gateway URLs are used. |
| Continuous deployment | A person deploys from a terminal. CI only runs checks. |
| Alerting, dashboards, distributed tracing | Errors are visible in CloudWatch. |
| Web Application Firewall, rate limiting other than the throttling of the assistant route, DDoS-specific configuration | AWS defaults only, apart from the throttling of "Backend deployment". No limit per visitor or per IP address. |
| Multi-region deployment, disaster recovery beyond automated backups | |
| Caching of API responses | |
| Cost budgets and billing alarms | The Anthropic account's spending limit is set in its own console ("Infrastructure as code"). |
| A Lambda inside a VPC | The database is reached over TLS, and Neon pools the connections (replaces 002 I-4). |
| A list of addresses allowed to reach the database | A Lambda outside a VPC has no fixed address. |
| Automatic rotation of the database password | A person rotates it with the documented steps. |

#### Scenario: A change proposes an excluded item
- **WHEN** a change adds an item from the table
- **THEN** the same change removes its row from the table and specifies the new behavior as requirements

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

### Requirement: Catalog data loading
Catalogs SHALL reach the tables of "Catalog storage" in `dev` only with the import command of the business-catalog spec, and be published there through its admin routes. They SHALL reach `prod` only with its promotion command. Both commands are run by a person from their machine. No catalog value and no menu file SHALL be committed to the repository.

#### Scenario: Loading a catalog
- **WHEN** a business's catalog has to be added or replaced
- **THEN** its catalog file is imported into `dev`, reviewed and published there through the admin routes, and then promoted to `prod`, never by hand in the database and never with a committed data migration

#### Scenario: The same catalog in both environments
- **WHEN** a catalog has been promoted, and `dev` has not published that business's catalog again since
- **THEN** the latest published import of that business has the same content fingerprint in `dev` and in `prod`

#### Scenario: Files in the repository
- **WHEN** a file is committed to the repository
- **THEN** the only catalog data it holds is invented, for tests: never a product, price, or menu of a real business

#### Scenario: Permissions of the Lambda
- **WHEN** the catalog routes run
- **THEN** each of their database calls is a single statement, so the Lambda role keeps exactly the permissions of "Least privilege and secrets"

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

### Requirement: Managed database
The system SHALL use one Neon project per environment, with PostgreSQL 18, as its database. A database SHALL accept only connections over TLS with the password of its role, and its connection string SHALL be known only to that environment's Lambda functions and to the people who deploy it.

#### Scenario: Access from the internet (002 AC-3.1, 002 AC-3.2)
- **WHEN** anything connects to the database without TLS or without the password
- **THEN** the connection is refused

#### Scenario: Encryption (002 AC-3.3)
- **WHEN** data is stored or sent
- **THEN** storage is encrypted at rest and connections are encrypted in transit

#### Scenario: Backups (002 AC-3.4)
- **WHEN** the data of an environment has to be restored
- **THEN** it can be restored to any moment of the last 6 hours, or longer if its plan allows it, and the businesses can be imported again from their file

#### Scenario: Engine version (002 AC-3.5)
- **WHEN** the PostgreSQL version or an extension is chosen or changed
- **THEN** it is one that Neon supports, verified against the official Neon documentation, and recorded in the design of that change

### Requirement: Retired Aurora cluster
Until a later change removes it, `dev` SHALL keep the Aurora cluster that it used before Neon, with its data as it was when it was copied. No code SHALL read or write it. `prod` SHALL never have one.

#### Scenario: Nothing uses it
- **WHEN** the Lambda functions and the scripts of an environment run
- **THEN** none connects to the Aurora cluster, and no Lambda role has permission to reach it or its secret

#### Scenario: It stays private and paused
- **WHEN** the cluster of `dev` is inspected an hour or more after its last query
- **THEN** it is in private subnets with no inbound rules, and its capacity is zero

#### Scenario: The `prod` stack
- **WHEN** the template is deployed to `prod`
- **THEN** it creates no Aurora cluster, VPC, or database secret
