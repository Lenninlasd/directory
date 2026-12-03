# Spec Delta

## MODIFIED Requirements

### Requirement: Frontend hosting
The system SHALL host the built frontend as static files on Cloudflare Pages, in one Pages project per environment, deployed by direct upload from the developer's machine. No AWS resource stores or serves the frontend. The site SHALL be served over HTTPS. A path with no matching file SHALL be answered with the app's page, so the app decides what to show.

#### Scenario: HTTPS only (002 AC-4.2)
- **WHEN** a browser requests the site over HTTP
- **THEN** it is redirected to HTTPS

#### Scenario: One project per environment (002 AC-4.1, 002 I-3)
- **WHEN** the frontend of an environment is published
- **THEN** it goes to that environment's Pages project, with no Git integration

#### Scenario: API address at build time (002 AC-4.4)
- **WHEN** the frontend is built for an environment
- **THEN** the build receives that environment's API base URL as `VITE_API_BASE_URL`

#### Scenario: A new version is published (002 AC-4.5, 002 EC-5)
- **WHEN** a new frontend version is deployed while visitors have the old one cached
- **THEN** new visits get the new version without waiting for stale cache entries

#### Scenario: A store page address
- **WHEN** a browser requests or reloads `/negocios/{id}`, or any other path with no matching file
- **THEN** the site answers `200` with the app's page, and the app shows the store page or the directory as defined by "Store page address" of the directory spec

#### Scenario: No custom not-found page
- **WHEN** the built frontend is inspected
- **THEN** it has no top-level `404.html`, since that file would replace the app's page for unknown paths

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
| Web Application Firewall, rate limiting, DDoS-specific configuration | AWS defaults only. |
| Multi-region deployment, disaster recovery beyond automated backups | |
| Caching of API responses | |
| Cost budgets and billing alarms | |
| RDS Proxy, and a Lambda inside the VPC | The Data API replaces both (002 I-4). |

#### Scenario: A change proposes an excluded item
- **WHEN** a change adds an item from the table
- **THEN** the same change removes its row from the table and specifies the new behavior as requirements
