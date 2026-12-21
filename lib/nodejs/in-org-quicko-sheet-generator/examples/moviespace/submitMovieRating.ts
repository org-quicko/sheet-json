import { MoviesWorkbook, MoviesWorkbookUtil, RatingsRowUtil, RatingsSheetUtil, RatingsTableUtil } from "./generated";
import { rebuildMovieCatalogue } from "./rebuildMovieCatalogue";

interface MovieRating {
	movieId: string;
	viewerId: string;
	rating: number;
	review?: string;
}

/** Record a viewer's vote and return the updated catalogue without changing the input. */
export function submitMovieRating(json: unknown, vote: MovieRating): MoviesWorkbook {
	const workbook = MoviesWorkbook.parse(json);
	const sheet = MoviesWorkbookUtil.getRatingsSheet(workbook);
	const table = sheet && RatingsSheetUtil.getRatingsTable(sheet);
	if (!table) throw new Error("The ratings table is missing.");

	const row = RatingsRowUtil.create();
	RatingsRowUtil.setMovieId(row, vote.movieId);
	RatingsRowUtil.setViewerId(row, vote.viewerId);
	RatingsRowUtil.setRating(row, vote.rating);
	RatingsRowUtil.setReview(row, vote.review ?? null);
	RatingsTableUtil.addRow(table, row);

	return rebuildMovieCatalogue(workbook);
}
