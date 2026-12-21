# Spec Delta

## MODIFIED Requirements

### Requirement: Matching stored businesses
The command SHALL match each business of the file to a stored one by its place id. A new place id SHALL be added as an active business. A known one SHALL be updated and made active. A stored business whose place id is not in the file SHALL be deactivated, never deleted. Stored businesses without a place id, such as the `dev` seed, SHALL never be changed.

#### Scenario: A new business
- **WHEN** the file has a place id that no stored business has
- **THEN** the business is added as active, with its creation time set once

#### Scenario: A known business
- **WHEN** the file has the place id of a stored business
- **THEN** the stored business takes the file's public and private fields and becomes active, and its id, creation time, and store name do not change, since the file has no store name

#### Scenario: A business missing from the file
- **WHEN** a stored business has a place id that is not in the file
- **THEN** it becomes inactive, keeps all its fields, and is no longer returned by the API

#### Scenario: A business that comes back
- **WHEN** an inactive stored business has a place id that is in the file again
- **THEN** it is updated and becomes active, with its first creation time

#### Scenario: Businesses without a place id
- **WHEN** the database has businesses without a place id, such as the rows of `backend/seeds/dev_businesses.sql`
- **THEN** the command neither changes nor deactivates them

#### Scenario: Order after the first import
- **WHEN** one import adds several businesses
- **THEN** they share their creation time, so "Business order" of the directory spec lists them alphabetically by name
