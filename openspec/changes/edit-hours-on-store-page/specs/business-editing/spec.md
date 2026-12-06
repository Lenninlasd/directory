## MODIFIED Requirements

### Requirement: Admin mode
The directory SHALL enter admin mode when the page is opened with the `admin` query parameter, and SHALL stay out of it otherwise. Admin mode SHALL only change what the detail dialog and the store page's "Información del negocio" dialog show, and SHALL be kept while moving between the directory and a store page. Its key SHALL be kept only for the current tab and never put in the URL.

#### Scenario: A visitor
- **WHEN** the directory is opened without the `admin` query parameter
- **THEN** no editing control or admin text is shown anywhere

#### Scenario: Opening admin mode
- **WHEN** the directory is opened with `?admin`
- **THEN** the list, search, and filter work as usual, the detail dialog shows the "Editar con IA" button, and a catalog tile opens its store page in admin mode

#### Scenario: A store page in admin mode
- **WHEN** a store page is shown in admin mode
- **THEN** its "Información del negocio" dialog shows the "Editar con IA" button, and the rest of the page is as visitors see it

#### Scenario: Entering the key
- **WHEN** the admin activates "Editar con IA" and no key is kept for the tab
- **THEN** a second dialog opens over the dialog that holds the button, titled "Clave de administrador", with a field for the key and a "Continuar" button, and the edit panel opens once a key is entered

#### Scenario: Closing the key dialog
- **WHEN** the admin closes the key dialog without entering a key
- **THEN** the dialog under it is as it was before, and no request is sent

#### Scenario: Key kept for the tab
- **WHEN** the key was accepted and the admin edits another business in the same tab, from the directory or from a store page
- **THEN** the key is not asked for again, and closing the tab forgets it

#### Scenario: Wrong key
- **WHEN** an editing route answers `401`
- **THEN** the kept key is forgotten, the key dialog opens again showing "Clave incorrecta", the request text and any proposal already shown are kept, and the request is sent again once a new key is entered
