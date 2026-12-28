# sheet-generator-java
A command-line tool to generate Java objects from Sheet JSON Schemas. 

## Types of the fields

| Schema | Java |
| --- | --- |
| `string` | `String` |
| `number` | `Double`, or `BigDecimal` with the format `bigdecimal` |
| `integer` | `Integer`, or `Long` with the format `long` |
| `boolean` | `Boolean` |
| `array` | `List` of the type of its `items`, or `List<Object>` with no `items` |
| `object` with `properties` | A nested class of the row, with a getter and a setter for each key |
| `object` with no `properties` | `Map<String, Object>` |

The generated classes do not validate a workbook. The value of a list item cannot be an object, or an array of objects or arrays. The generator refuses a schema that has one.

## Example

[MovieSpace](examples/moviespace/) reads a workbook, adds a rating and calculates the averages again.
