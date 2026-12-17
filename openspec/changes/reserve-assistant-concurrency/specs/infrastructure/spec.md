# Spec Delta: infrastructure

## MODIFIED Requirements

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
| `POST /assistant` | REST API, streamed | directory-assistant, "Assistant route" |

#### Scenario: The API is reachable (002 AC-2.1)
- **WHEN** a client calls `GET /businesses` on the API URL of an environment over HTTPS
- **THEN** the Lambda function answers through API Gateway

#### Scenario: The editing routes are reachable
- **WHEN** a browser on the frontend origin of an environment calls one of the two opening hours routes, the closed today route, or one of the three admin catalog routes with an `Authorization` header and a JSON body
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
| RDS Proxy, and a Lambda inside the VPC | The Data API replaces both (002 I-4). |

#### Scenario: A change proposes an excluded item
- **WHEN** a change adds an item from the table
- **THEN** the same change removes its row from the table and specifies the new behavior as requirements
