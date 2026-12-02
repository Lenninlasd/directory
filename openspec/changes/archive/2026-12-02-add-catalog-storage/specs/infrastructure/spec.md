# Spec Delta

## ADDED Requirements

### Requirement: Catalog storage
The database of each environment SHALL store catalog imports, the products under review, and the published products in separate tables, with the rules of the first scenario enforced by the database itself. No code path can store a negative price, another currency, a second open draft, a published import without its fingerprint, or the menu file.

#### Scenario: Tables and rules
- **WHEN** the database of an environment is inspected
- **THEN** it has the tables of this table, each with its rules

| Table | Holds | Rules |
|---|---|---|
| `catalog_imports` | One row per imported or promoted menu: the business, status, the menu's kind and SHA-256, model, prompt version, currency, revision, the SHA-256 of the published content, the import it was promoted from, and the times it was imported and published | Belongs to an existing business. Status is `draft`, `published`, or `discarded`. Kind is `pdf`, `image`, or `text`. Both SHA-256 values are 64 lowercase hexadecimal characters. Currency is `COP` or `EUR`. The revision starts at 0. A published import has its content SHA-256 |
| `catalog_import_items` | One row per product under review: the import, position, category, name, variant, price text, price, price note, description, and whether it is excluded or was saved by the admin | Belongs to an existing import. One product per position in an import. Price is empty or from 0 with two decimals. A product with a price has no price note |
| `products` | One row per published product: the business, the import it came from, position, category, name, variant, price, price note, currency, and description | Belongs to an existing business and import. Price is empty or from 0 with two decimals. Currency is `COP` or `EUR`. A product with a price has no price note |

#### Scenario: One open draft per business
- **WHEN** a business already has a catalog import with status `draft`, and another one with status `draft` is written for it
- **THEN** the database refuses the second one

#### Scenario: A negative price or another currency
- **WHEN** a product under review or a published product has a negative price, or a published product has a currency other than `COP` or `EUR`
- **THEN** the database refuses it

#### Scenario: A price and a price note
- **WHEN** a product under review or a published product has both a price and a price note
- **THEN** the database refuses it

#### Scenario: A published import without its fingerprint
- **WHEN** a catalog import is marked as published without a content SHA-256
- **THEN** the database refuses it

#### Scenario: Review columns stay out of the live catalog
- **WHEN** the columns of `products` are inspected
- **THEN** it has no price text, excluded flag, or saved-by-admin flag, since those belong only to the products under review

#### Scenario: No menu file
- **WHEN** the columns of the three tables are inspected
- **THEN** none holds the menu file or its contents, only its kind and SHA-256

#### Scenario: The deployed backend
- **WHEN** the migrations run right after a stack update, as in "Database migrations"
- **THEN** the previous and the new backend work as before, since neither reads nor writes the new tables
