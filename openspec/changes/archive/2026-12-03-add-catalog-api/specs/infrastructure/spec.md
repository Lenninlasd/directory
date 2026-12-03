# Spec Delta

## MODIFIED Requirements

### Requirement: Backend deployment
The system SHALL deploy the backend as a Lambda function behind API Gateway, exposing over HTTPS the routes listed in the first scenario. Lambda logs SHALL go to CloudWatch Logs with a retention of 30 days, where Lambda and API errors are visible.

#### Scenario: The routes
- **WHEN** the API of an environment is inspected
- **THEN** it exposes exactly the routes of this table

| Route | Spec |
|---|---|
| `GET /businesses` | directory, "Business list API" |
| `POST /businesses/{id}/opening-hours/interpretation` | business-editing, "Opening hours interpretation" |
| `PUT /businesses/{id}/opening-hours` | business-editing, "Opening hours update" |
| `GET /businesses/{id}/catalog` | business-catalog, "Public catalog" |
| `GET /businesses/{id}/catalog/draft` | business-catalog, "Reading the draft" |
| `PUT /businesses/{id}/catalog/draft/items/{position}` | business-catalog, "Saving a draft product" |
| `POST /businesses/{id}/catalog/draft/publish` | business-catalog, "Publishing a catalog" |

#### Scenario: The API is reachable (002 AC-2.1)
- **WHEN** a client calls `GET /businesses` on the API URL of an environment over HTTPS
- **THEN** the Lambda function answers through API Gateway

#### Scenario: The editing routes are reachable
- **WHEN** a browser on the frontend origin of an environment calls one of the two opening hours routes or one of the three admin catalog routes with an `Authorization` header and a JSON body
- **THEN** the Lambda function answers through API Gateway, and the cross-origin preflight allows that method and those headers

#### Scenario: Logs and retention (002 AC-2.5, 002 NFR-5)
- **WHEN** the Lambda function writes a log or fails
- **THEN** the entry is in CloudWatch Logs and is kept for 30 days

## ADDED Requirements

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
