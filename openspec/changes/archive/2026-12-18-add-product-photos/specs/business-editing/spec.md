# Spec Delta

## ADDED Requirements

### Requirement: Product photo control
In the `dev` site, every product of a store page in admin mode SHALL have its square, with a button that picks an image from the device and saves it as the product's photo. A photo SHALL still open the product dialog, which SHALL have the same button. The browser SHALL cut the image to a centered square and reduce it to a JPEG of at most 800 × 800 px and 150 KB before sending it. All the rows of the product SHALL get the photo.

#### Scenario: A product without a photo
- **WHEN** a product has no photo in admin mode
- **THEN** its whole square is the button, with a camera icon and "Agregar foto", and it opens no dialog

#### Scenario: A product with a photo
- **WHEN** a product has a photo in admin mode
- **THEN** its square shows the photo with a camera button over its corner: the camera picks another image, and the rest of the photo opens the product dialog

#### Scenario: Changing the photo from the dialog
- **WHEN** the product dialog is open in admin mode
- **THEN** its large photo has a camera button that picks another image, the dialog stays open and shows "Subiendo…" and then the new photo, the square in the catalog shows it too, and any error is shown inside the dialog

#### Scenario: Pressing the buttons
- **WHEN** the admin presses an empty square, a photo, or a camera button with a mouse or a finger
- **THEN** it sinks slightly at once and comes back slowly, so even a quick tap is seen before the window to choose the image opens, and with reduced motion nothing changes size

#### Scenario: Under the pointer
- **WHEN** the pointer is over an empty square or a camera button
- **THEN** the square gets a slightly darker background and border, the camera grows slightly, and neither turns dark

#### Scenario: A catalog with no photos
- **WHEN** no product of the catalog has a photo
- **THEN** admin mode still shows the squares, so the first photo can be added

#### Scenario: Saving a photo
- **WHEN** the admin chooses an image
- **THEN** the square shows "Subiendo…", the photo is stored, the product gets it, and the square shows it without reloading the page
- **AND** the order being prepared in the page does not change

#### Scenario: A large or rotated photo
- **WHEN** the chosen image is a 12 megapixel photo taken with the phone upright
- **THEN** it is stored upright, within the limits, and without the location or any other data of the original file

#### Scenario: A small image
- **WHEN** the shorter side of the chosen image is under 800 px
- **THEN** it is cut to a square and not enlarged

#### Scenario: A file that is not a usable image
- **WHEN** the browser cannot read the file as an image
- **THEN** nothing is sent, the text "No pudimos leer esta imagen. Prueba con otra." is shown under the product, and the product keeps the photo it had

#### Scenario: The photo cannot be saved
- **WHEN** storing the photo or giving it to the product fails
- **THEN** "No pudimos guardar la foto. Inténtalo de nuevo." is shown under the product, and the product keeps the photo it had

#### Scenario: The catalog was published again
- **WHEN** saving answers `409` with `catalog_changed`
- **THEN** that same text is shown and the catalog is loaded again, so the next attempt uses the current products

#### Scenario: No key yet
- **WHEN** the admin chooses an image and no key is kept for the tab
- **THEN** the key dialog of "Admin mode" opens, and the photo is sent once a key is entered

#### Scenario: A wrong key
- **WHEN** storing or saving answers `401`
- **THEN** the kept key is forgotten, the key dialog opens showing "Clave incorrecta", and the same photo is sent once a new key is entered

#### Scenario: While it is sent
- **WHEN** the photo of a product is being sent
- **THEN** its buttons that pick an image do nothing, the one used keeps keyboard focus also once the photo is saved, and the other products work as usual

#### Scenario: Keyboard and names
- **WHEN** a person uses a keyboard or assistive technology
- **THEN** the button that picks an image is named "Agregar foto de {nombre}" or "Cambiar foto de {nombre}", apart from the photo, named "Ver foto de {nombre}", each with a visible focus and at least 44 px wide, and the result or the error is announced

#### Scenario: The `prod` site
- **WHEN** a store page of `prod` is opened in admin mode
- **THEN** its products are as visitors see them, since the photos of `prod` come with the promotion

## MODIFIED Requirements

### Requirement: Admin mode
The directory SHALL enter admin mode when the page is opened with the `admin` query parameter, and SHALL stay out of it otherwise. Admin mode SHALL only change the detail dialog, the store page's "Información del negocio" dialog, and the squares of its products, and SHALL be kept while moving between the directory and a store page. Its key SHALL be kept only for the current tab and never put in the URL.

#### Scenario: A visitor
- **WHEN** the directory is opened without the `admin` query parameter
- **THEN** no editing control or admin text is shown anywhere

#### Scenario: Opening admin mode
- **WHEN** the directory is opened with `?admin`
- **THEN** the list, search, and filter work as usual, the detail dialog shows the "Editar con IA" button, and a catalog tile opens its store page in admin mode

#### Scenario: A store page in admin mode
- **WHEN** a store page is shown in admin mode
- **THEN** its "Información del negocio" dialog shows the "Editar con IA" button and the "Recibir pedidos hoy" switch, its products follow "Product photo control", and the rest of the page is as visitors see it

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

### Requirement: Editing interface text
All editing text SHALL be in Spanish, with the exact wording of the table in the first scenario.

#### Scenario: Wording table
- **WHEN** admin mode shows a text for one of the places in this table
- **THEN** it is exactly the text of that row, with the same wording and characters

| Where | Text |
|---|---|
| Edit button, next to a magic pencil icon | "Editar con IA" |
| "Horario" row of a business without hours, in admin mode | "Sin horario registrado" |
| Text box label | "¿Qué cambia en el horario?" |
| Text box placeholder | "Ej.: de lunes a viernes de 8 a. m. a 6 p. m., o el sábado cerramos a las 2 p. m." |
| Panel close button accessible name | "Cancelar" |
| While interpreting | "Interpretando…" |
| Proposal title | "Nuevo horario" |
| Changed days | "Días con cambios: {días}", with the day names in lowercase, joined by ", " and the last two by " y ", for example "Días con cambios: lunes, miércoles y sábado" |
| A proposal with no changes | "No hay cambios en el horario." |
| Save button | "Guardar" |
| While saving | "Guardando…" |
| Saved | "Horario actualizado" |
| Not understood | "No entendí el cambio. Intenta escribirlo de otra forma." |
| Interpretation failure | "No pudimos procesar el cambio. Inténtalo de nuevo." |
| Save failure | "No pudimos guardar el horario. Inténtalo de nuevo." |
| Key dialog title and key field accessible name | "Clave de administrador" |
| Key dialog close button accessible name | "Cerrar" |
| Key button | "Continuar" |
| Wrong key | "Clave incorrecta" |
| Square of a product without a photo | "Agregar foto" |
| Button that picks a photo, accessible name | "Agregar foto de {nombre}" / "Cambiar foto de {nombre}", where `{nombre}` is the product's name without its variant |
| While a photo is sent | "Subiendo…" |
| Photo saved, announced to assistive technology | "Foto guardada" |
| A file that is not a usable image | "No pudimos leer esta imagen. Prueba con otra." |
| A photo that was not saved | "No pudimos guardar la foto. Inténtalo de nuevo." |
