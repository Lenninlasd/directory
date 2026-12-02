# Spec Delta

## ADDED Requirements

### Requirement: Catalog storage
The database of each environment SHALL store catalog imports and published products with the rules of the first scenario, enforced by the database itself, so no code path can store a negative price, another currency, a second open draft, or the menu file.

#### Scenario: Tables and rules
- **WHEN** the database of an environment is inspected
- **THEN** it has the tables of this table, each with its rules

| Table | Holds | Rules |
|---|---|---|
| `catalog_imports` | One row per imported menu: the business, status, the menu's kind and SHA-256, model, prompt version, currency, the draft's products as a JSONB list, a revision, and the times it was imported and published | Belongs to an existing business. Status is `draft`, `published`, or `discarded`. Kind is `pdf`, `image`, or `text`. The SHA-256 is 64 lowercase hexadecimal characters. Currency is `COP` or `EUR`. The products are a JSON list. The revision starts at 0 |
| `products` | One row per published product: the business, the import it came from, position, category, name, variant, price, price note, currency, and description | Belongs to an existing business and import. Price is empty or from 0 with two decimals. Currency is `COP` or `EUR`. A product with a price has no price note |

#### Scenario: One open draft per business
- **WHEN** a business already has a catalog import with status `draft`, and another one with status `draft` is written for it
- **THEN** the database refuses the second one

#### Scenario: A negative price or another currency
- **WHEN** a product with a negative price, or a currency other than `COP` or `EUR`, is written
- **THEN** the database refuses it

#### Scenario: A price and a price note
- **WHEN** a product with both a price and a price note is written
- **THEN** the database refuses it

#### Scenario: No menu file
- **WHEN** the columns of both tables are inspected
- **THEN** none holds the menu file or its contents, only its kind and SHA-256

#### Scenario: The deployed backend
- **WHEN** the migrations run right after a stack update, as in "Database migrations"
- **THEN** the previous and the new backend work as before, since neither reads nor writes the new tables
