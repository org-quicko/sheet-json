# MovieSpace movies workbook for Java

This is the Java version of the [MovieSpace example for TypeScript](../../../../nodejs/in-org-quicko-sheet-generator/examples/moviespace/). It uses the same [schema](src/main/resources/movies_workbook.schema.json) and the same [sample workbook](src/main/resources/movies_workbook.json).

## Types of the fields

| Field | Schema | Java |
| --- | --- | --- |
| `release_year` | `integer` | `Integer` |
| `vote_count` | `integer` with the format `long` | `Long` |
| `average_rating` | `number` | `Double` |
| `cast` | `array` with `string` items | `List<String>` |
| `production` | `object` with keys | `MoviesRow.ProductionObject`, with a getter and a setter for each key |
| `budget` in `production` | `number` with the format `bigdecimal` | `BigDecimal` |

`getProduction()` gives the object that is in the row, so a change to it changes the row. `getCast()` gives a copy. To change it, use `setCast(...)`.

## Add a vote

```java
MoviesWorkbook updated = MovieCatalogue.submitRating(json, "MV-003", "U-04", 7, "The last train scene was worth the wait.");
MoviesRow movie = updated.getMoviesSheet().getMoviesTable().getRow(2);

movie.getAverageRating(); // 7.0
movie.getProduction().getStudio(); // "Night Train"
MovieCatalogue.totalBudget(updated); // 48500000.75
```

[MovieCatalogue](src/main/java/in/org/quicko/moviespace/MovieCatalogue.java) reads the workbook, adds the vote and calculates the averages and the summary again. To read a generated workbook, register its sheets, tables and lists with `registerSubtypes`, as this class does.

## Run the example

You need Java 25 and Maven. The example uses the core library and the generator of this repository, so install them first. Run these commands from `lib/java`.

```sh
(cd in-org-quicko-sheet-core && mvn install -Dgpg.skip)
(cd in-org-quicko-sheet-generator && mvn install -Dgpg.skip)
cd in-org-quicko-sheet-generator/examples/moviespace
mvn test
```

## Generate the classes again

After you change the schema, run this command in the folder of the example.

```sh
mvn in.org.quicko.sheet:generator:schema-to-pojo
```

It writes the classes in [`generated`](src/main/java/in/org/quicko/moviespace/generated/). Do not change these files, because the command replaces them.
