# MovieSpace movies workbook

MovieSpace is a fictional film catalogue where viewers rate films from 1 to 10 and can leave a review. Open the [sample workbook](input/movies_workbook.json) and the [generated MoviesWorkbook](generated/workbook/MoviesWorkbook.ts) side by side to see how the JSON maps to TypeScript.

| Sheet | Block | Purpose |
| --- | --- | --- |
| `movies_sheet` | `movies_table` | One row per film with its ID, title, year, director, genre, runtime, average rating and vote count |
| `movies_sheet` | `summary_list` | Total films, total votes and number of films with votes |
| `ratings_sheet` | `ratings_table` | One row per vote with a movie ID, viewer ID, score and optional review |

## Add a vote

The sample has three films. *Platform Seven* has no votes, so its average is `null`. This example adds its first vote and recalculates the catalogue. Use these imports from the MovieSpace folder.

```ts
import sample from "./input/movies_workbook.json";
import { submitMovieRating } from "./submitMovieRating";

const updated = submitMovieRating(sample, {
    movieId: "MV-003",
    viewerId: "U-04",
    rating: 7,
    review: "The last train scene was worth the wait."
});
```

The average for *Platform Seven* is now 7. The summary shows five votes across three rated films.

1. [Submit a movie rating](submitMovieRating.ts) validates the workbook, creates a typed rating row and adds it to the ratings table. Omit the review to store `null`.
2. [Rebuild the movie catalogue](rebuildMovieCatalogue.ts) matches votes to films by `movie_id`, calculates averages and fills a new workbook. It rejects unknown movie IDs and scores outside the integer range of 1 to 10.

## Run the example

From the generator package directory, run the tests for vote submission, catalogue updates, XLSX export and code generation.

```sh
npm test -- tests/submitMovieRating.test.ts tests/moviesWorkbookGeneration.test.ts
```

## Regenerate the schema and TypeScript

Run these commands from the generator package directory after changing the sample.

```sh
npm run build
cd examples/moviespace
node ../../dist/commands/json-to-schema.cjs --input input --output schema
node ../../dist/commands/schema-to-object.cjs --input schema --output generated
```

The first command after `cd` infers the [JSON Schema](schema/movies_workbook.schema.json). The second writes the [TypeScript files](generated/index.ts). Keep application rules outside `generated/` because regeneration replaces the generated files.
