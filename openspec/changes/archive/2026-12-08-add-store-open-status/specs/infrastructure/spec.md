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
| `PUT /businesses/{id}/closed-today` | business-editing, "Closed today update" |
| `GET /businesses/{id}/catalog` | business-catalog, "Public catalog" |
| `GET /businesses/{id}/catalog/draft` | business-catalog, "Reading the draft" |
| `PUT /businesses/{id}/catalog/draft/items/{position}` | business-catalog, "Saving a draft product" |
| `POST /businesses/{id}/catalog/draft/publish` | business-catalog, "Publishing a catalog" |

#### Scenario: The API is reachable (002 AC-2.1)
- **WHEN** a client calls `GET /businesses` on the API URL of an environment over HTTPS
- **THEN** the Lambda function answers through API Gateway

#### Scenario: The editing routes are reachable
- **WHEN** a browser on the frontend origin of an environment calls one of the two opening hours routes, the closed today route, or one of the three admin catalog routes with an `Authorization` header and a JSON body
- **THEN** the Lambda function answers through API Gateway, and the cross-origin preflight allows that method and those headers

#### Scenario: Logs and retention (002 AC-2.5, 002 NFR-5)
- **WHEN** the Lambda function writes a log or fails
- **THEN** the entry is in CloudWatch Logs and is kept for 30 days
