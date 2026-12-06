## ADDED Requirements

### Requirement: Unavailable products
A product with `available` `false` in the public catalog SHALL stay in its place on the store page, grayed and labeled "Agotado", and SHALL NOT be added to the order. A line of the order whose product is unavailable SHALL stay in the order panel, marked "Agotado", but SHALL be left out of the order's count, total, announcement, and message.

#### Scenario: In the catalog
- **WHEN** the store page shows an unavailable product
- **THEN** its row keeps its place, name, description, and price in muted text, shows "Agotado", and the counts of the header and of its section do not change

#### Scenario: Adding
- **WHEN** the user activates the "+" of an unavailable product
- **THEN** nothing is added, and the "+" keeps its accessible name "Agregar {producto}", stays reachable by keyboard, and is announced as unavailable

#### Scenario: Sizes
- **WHEN** "Jugo natural" has rows for "Lulo" and "Mora" and only "Mora" is unavailable
- **THEN** only the "Mora" row is grayed and labeled "Agotado", and "Lulo" can be added as usual

#### Scenario: A line of the order
- **WHEN** the order has 2 "Limonada" and 1 "Pan de bono", and the catalog shown says "Pan de bono" is unavailable
- **THEN** the panel keeps the "Pan de bono" line with "Agotado" in place of its amount, its "−" and remove button work, its "+" does nothing, and the notice "Los productos agotados no se incluyen en tu pedido." is shown above the total

#### Scenario: Count and total
- **WHEN** that order is in `COP`, with "Limonada" at `8000`
- **THEN** the panel's heading, the bar at the bottom, and the announcement count 2 units, and the total is `$ 16.000`

#### Scenario: Only unavailable lines
- **WHEN** every line of the order is unavailable
- **THEN** the panel shows the lines and the notice, with no total and no "Enviar pedido por WhatsApp", and on screens narrower than 1280 px no bar at the bottom is shown

#### Scenario: Available again
- **WHEN** the product of an unavailable line is available in the catalog shown
- **THEN** the line counts again in the count, the total, and the message, and the notice is gone when no line is unavailable

#### Scenario: Look and contrast
- **WHEN** an unavailable product or line is shown
- **THEN** "Agotado" is written, so the state does not rely on color, and its muted text still meets the AA contrast ratio of "Store page look"

#### Scenario: Wording
- **WHEN** the store page shows a text of this table
- **THEN** it is exactly that text

| Where | Text |
|---|---|
| Label of an unavailable product and line | "Agotado" |
| Notice in the order panel | "Los productos agotados no se incluyen en tu pedido." |

## MODIFIED Requirements

### Requirement: Store page order message
"Enviar pedido por WhatsApp" SHALL open a WhatsApp conversation with the business's number, as "WhatsApp contact" defines, with the order prefilled as a list in place of the greeting: a first line with the business name, a blank line, one line per order line of an available product in catalog order, a blank line, and the total. Bold text SHALL use WhatsApp's `*` marks, and prices SHALL use the formats of "Store page prices".

#### Scenario: Message format
- **WHEN** the order of "Panadería La Esquina" has 2 "Limonada" at `8000` and 1 "Sopa del día" with no price, in `COP`
- **THEN** the prefilled message is exactly this text, six lines with the second and the fifth blank:

```
Hola, quiero hacer este pedido en *Panadería La Esquina*:

- 2 × Limonada: $ 16.000
- 1 × Sopa del día: precio a consultar

*Total: $ 16.000* + lo que falta consultar
```

#### Scenario: Only products with no price
- **WHEN** no product of the order has a price
- **THEN** the last line is `*Total: precio a consultar*`

#### Scenario: All products with a price
- **WHEN** every product of the order has a price
- **THEN** the last line is the total alone, for example `*Total: $ 20.500*`

#### Scenario: An unavailable line
- **WHEN** the order of "Panadería La Esquina" has 2 "Limonada" at `8000` and 1 unavailable "Pan de bono" at `2500`, in `COP`
- **THEN** the message has the line `- 2 × Limonada: $ 16.000` and no line for "Pan de bono", and its last line is `*Total: $ 16.000*`

#### Scenario: After sending
- **WHEN** the user activates "Enviar pedido por WhatsApp"
- **THEN** WhatsApp opens in a new tab or in its app, and the store page stays open with the same order
