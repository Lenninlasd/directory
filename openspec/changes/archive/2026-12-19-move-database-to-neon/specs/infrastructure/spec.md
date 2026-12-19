# Spec Delta

## MODIFIED Requirements

### Requirement: Environments
The system SHALL have two environments, `dev` and `prod`, each with its own full set of resources, separated by name: AWS resources in one account, in region `us-east-1` and tagged, one Neon project, and one Cloudflare Pages project. `prod` is created from the same template when the directory launches.

#### Scenario: Separate resources (002 I-1)
- **WHEN** a resource is created for one environment
- **THEN** it is not shared with the other environment, and its name, and its tags in AWS, identify its environment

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
The databases of both environments SHALL scale to zero when idle and resume by themselves on the next query. Each SHALL use the smallest compute size available as its minimum, and a fixed maximum that limits the cost. `prod` SHALL NOT be suspended for using up a monthly allowance.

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

## ADDED Requirements

### Requirement: Managed database
The system SHALL use one Neon project per environment, with PostgreSQL 18, as its database. A database SHALL accept only connections over TLS with the password of its role, and its connection string SHALL be known only to that environment's Lambda functions and to the people who deploy it.

#### Scenario: Access from the internet (002 AC-3.1, 002 AC-3.2)
- **WHEN** anything connects to the database without TLS or without the password
- **THEN** the connection is refused

#### Scenario: Encryption (002 AC-3.3)
- **WHEN** data is stored or sent
- **THEN** storage is encrypted at rest and connections are encrypted in transit

#### Scenario: Backups (002 AC-3.4)
- **WHEN** `prod` is running
- **THEN** its data can be restored to any moment of the last 7 days, and `dev` may keep less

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

## REMOVED Requirements

### Requirement: Private database
**Reason**: A Neon database is reached over the internet, so it cannot be in private subnets with no network access. "Managed database" replaces this requirement and keeps its rules on encryption, backups, and versions.
**Migration**: The data of `dev` is copied to its Neon project, and its old cluster follows "Retired Aurora cluster". `prod` was never created, so it has nothing to move.
