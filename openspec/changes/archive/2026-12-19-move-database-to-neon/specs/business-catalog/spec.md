# Spec Delta

## MODIFIED Requirements

### Requirement: Catalog import command
A person SHALL store a catalog file as the draft of one active business of `dev` with a command run from their machine, using the connection string of `dev`, read from SSM with their AWS credentials. The command SHALL refuse `prod`, since catalogs reach `prod` only by promotion. Without the apply option, it SHALL only check the file and print its summary, and SHALL write nothing.

#### Scenario: Dry run
- **WHEN** the command runs for `dev` with a business id and a file, without the apply option
- **THEN** it prints the business's name, the number of products, how many have each doubt ("Price doubts"), and whether an open draft would be replaced
- **AND** nothing is written to the database

#### Scenario: Applying a valid file
- **WHEN** the command runs with the apply option and the file passes every check
- **THEN** the file's products become the products under review of a new open draft of that business, in the order of the file, and the command prints the same summary as the dry run

#### Scenario: Importing into `prod`
- **WHEN** the command runs for `prod`
- **THEN** it refuses before reading the file or the database, says that catalogs reach `prod` with the promotion command, and exits with a non-zero code

#### Scenario: Wrong arguments
- **WHEN** the environment is missing or is neither `dev` nor `prod`, the business id or the file path is missing, or the file cannot be read
- **THEN** the command prints the usage or the reason, exits with a non-zero code, and reads and writes nothing in any environment

#### Scenario: An unknown or inactive business
- **WHEN** the business id is not a UUID, or matches no active business of `dev`
- **THEN** the command refuses before writing anything, and exits with a non-zero code

#### Scenario: What the command prints
- **WHEN** the command prints a summary or a list of problems
- **THEN** it shows no product name, price, price text, price note, or description, only the business's name, counts, positions, field names, and whether an open draft would be replaced
