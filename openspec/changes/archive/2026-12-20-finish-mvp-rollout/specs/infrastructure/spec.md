# Spec Delta

## MODIFIED Requirements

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
