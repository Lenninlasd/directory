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
