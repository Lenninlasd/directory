# Spec Delta

## ADDED Requirements

### Requirement: Store name
A business MAY have a store name, which gives its store page a readable address ("Store page address" of the directory spec). A valid name SHALL follow the rules of an Instagram username: 1 to 30 characters, each a letter `a` to `z`, a digit, a period, or an underscore, with no period at the start or the end and no two periods together. Capital letters SHALL count as small ones, and the name SHALL be stored in small letters. No two businesses of one environment SHALL have the same name.

#### Scenario: Valid names
- **WHEN** a name is `coffe_cake`, `coffe.cake`, `pan2`, `_dulce_`, or `p`
- **THEN** it is valid

#### Scenario: Capital letters
- **WHEN** a person gives the name `Coffe_Cake`
- **THEN** it is stored as `coffe_cake`, and it is the same name as `coffe_cake` for every rule of this requirement

#### Scenario: Invalid names
- **WHEN** a name is empty, has more than 30 characters, has an accent, an `ñ`, a space, a hyphen, or any other sign, starts or ends with a period, or has two periods together, as in `café`, `coffe-cake`, `.coffe`, or `coffe..cake`
- **THEN** it is not valid, and the database refuses it too, as it refuses a stored name with a capital letter

#### Scenario: No name by default
- **WHEN** a business is added by an import, or has never been given a name
- **THEN** it has no store name

### Requirement: Store name command
A person SHALL set, change, or remove the store name of one active business of one environment with a command run from their machine, naming the business by its Google place id. Without the apply option it SHALL only print what it would do. With it, `prod` SHALL ask the person to type `prod` first. It SHALL print only the business's name and store names.

#### Scenario: Dry run
- **WHEN** the command runs for `dev` or `prod` with a place id and a valid name, without the apply option
- **THEN** it prints the business's name, its current store name or that it has none, the new one in small letters, and whether the business has a published catalog, and writes nothing

#### Scenario: Setting a name
- **WHEN** the command runs with the apply option, and the person types `prod` when the environment is `prod`
- **THEN** the business gets that store name, and the next `GET /businesses` returns it as `storeName`

#### Scenario: Changing a name
- **WHEN** the business already has a store name and the command sets another one
- **THEN** the dry run and the apply say that the address with the old name will stop working, and after the apply only the new one works

#### Scenario: Removing a name
- **WHEN** the command runs with the remove option instead of a name
- **THEN** the business has no store name, and its store address is `/store/{id}` again

#### Scenario: A name already in use
- **WHEN** another business of that environment, active or not, has that name
- **THEN** the command refuses before writing anything, names that business, and exits with a non-zero code

#### Scenario: Setting the name it already has
- **WHEN** the business already has that store name
- **THEN** the command says so and writes nothing

#### Scenario: A business without a catalog
- **WHEN** the business has no published catalog
- **THEN** the command still sets the name, and says that the store page appears once a catalog is published

#### Scenario: Refused input
- **WHEN** the environment is neither `dev` nor `prod`, the place id or the name is missing, the name is not valid ("Store name"), an option is unknown, or no active business of that environment has the place id
- **THEN** the command prints the usage or the reason, exits with a non-zero code, and writes nothing

#### Scenario: Confirmation not given
- **WHEN** the person types anything other than `prod`
- **THEN** the command stops, and `prod` does not change
