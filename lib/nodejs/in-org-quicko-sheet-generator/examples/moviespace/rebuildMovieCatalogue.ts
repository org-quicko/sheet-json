import {
	MoviesRowUtil, MoviesSheetUtil, MoviesTableUtil, MoviesWorkbook, MoviesWorkbookUtil,
	RatingsRowUtil, RatingsSheetUtil, RatingsTableUtil, SummaryListUtil,
} from "./generated";

/** Rebuild the MovieSpace catalogue and its summary from the individual votes. */
export function rebuildMovieCatalogue(input: MoviesWorkbook): MoviesWorkbook {
	const moviesSheet = MoviesWorkbookUtil.getMoviesSheet(input);
	const ratingsSheet = MoviesWorkbookUtil.getRatingsSheet(input);
	const movies = moviesSheet && MoviesSheetUtil.getMoviesTable(moviesSheet);
	const ratings = ratingsSheet && RatingsSheetUtil.getRatingsTable(ratingsSheet);
	if (!movies || !ratings) throw new Error("MovieSpace requires both the movies and ratings tables.");

	const output = MoviesWorkbookUtil.create();
	const catalogue = MoviesWorkbookUtil.getMoviesSheet(output)!;
	const movieTable = MoviesSheetUtil.getMoviesTable(catalogue)!;
	const summary = MoviesSheetUtil.getSummaryList(catalogue)!;
	const ratingTable = RatingsSheetUtil.getRatingsTable(MoviesWorkbookUtil.getRatingsSheet(output)!)!;

	const votes = new Map<string, { sum: number; count: number }>();
	for (const movie of movies.rows) {
		votes.set(MoviesRowUtil.getMovieId(movie), { sum: 0, count: 0 });
	}

	for (const row of ratings.rows) {
		const movieId = RatingsRowUtil.getMovieId(row);
		const total = votes.get(movieId);
		if (!total) throw new Error(`Unknown movie: ${movieId}`);
		const rating = RatingsRowUtil.getRating(row);
		if (!Number.isInteger(rating) || rating < 1 || rating > 10) {
			throw new RangeError("A rating must be an integer from 1 to 10.");
		}
		total.sum += rating;
		total.count++;
		RatingsTableUtil.addRow(ratingTable, row);
	}

	let ratedMovies = 0;
	for (const movie of movies.rows) {
		const { sum, count } = votes.get(MoviesRowUtil.getMovieId(movie))!;
		MoviesRowUtil.setVoteCount(movie, count);
		MoviesRowUtil.setAverageRating(movie, count ? sum / count : null);
		if (count) ratedMovies++;
		MoviesTableUtil.addRow(movieTable, movie);
	}

	SummaryListUtil.addTotalMovies(summary, movieTable.rows.length);
	SummaryListUtil.addTotalVotes(summary, ratingTable.rows.length);
	SummaryListUtil.addRatedMovies(summary, ratedMovies);
	SummaryListUtil.addGenres(summary, [...new Set(movies.rows.map((movie) => MoviesRowUtil.getGenre(movie)))].sort());
	return output;
}
