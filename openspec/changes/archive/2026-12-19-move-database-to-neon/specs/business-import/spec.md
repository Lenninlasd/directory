# Spec Delta

## MODIFIED Requirements

### Requirement: Import command
A person SHALL load businesses into one environment with a command run from their machine. It reads the pipeline's handoff file from a path outside the repository and writes with that environment's connection string, read from SSM with that person's AWS credentials. Without the apply option, the command SHALL only check the file and print its plan, and SHALL write nothing.

#### Scenario: Dry run
- **WHEN** the command runs for `dev` or `prod` without the apply option
- **THEN** it checks the file and prints how many businesses would be added, changed, deactivated, reactivated, and left unchanged, with the names of the businesses in each group except the unchanged one
- **AND** nothing is written to the database

#### Scenario: Applying a valid file
- **WHEN** the command runs with the apply option and the file passes every check
- **THEN** its plan is written, and the command prints the same counts and names as the dry run

#### Scenario: Wrong arguments
- **WHEN** the environment is not `dev` or `prod`, the file path is missing, or the file cannot be read
- **THEN** the command prints the usage or the reason, exits with a non-zero code, and reads and writes nothing in any environment

#### Scenario: The same file twice
- **WHEN** the same file is applied twice to the same environment
- **THEN** the second run changes no business and reports every business as unchanged
