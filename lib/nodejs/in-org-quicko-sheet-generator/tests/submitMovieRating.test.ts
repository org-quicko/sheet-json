import { describe, expect, it } from "vitest";
import { submitMovieRating } from "../examples/moviespace/submitMovieRating";
import { WorkbookConverter } from "@in-org-quicko/sheet-core";
import {
	MoviesRowUtil, MoviesSheetUtil, MoviesWorkbook, MoviesWorkbookUtil,
	RatingsRowUtil, RatingsSheetUtil, SummaryListUtil,
} from "../examples/moviespace/generated";
import sample from "../examples/moviespace/input/movies_workbook.json";

describe("MovieSpace", () => {
	it("updates only the selected movie and the summary after its first vote", () => {
		const input = MoviesWorkbook.parse(sample);
		const catalogue = MoviesWorkbookUtil.getMoviesSheet(input)!;
		const movies = MoviesSheetUtil.getMoviesTable(catalogue)!;
		const ratings = RatingsSheetUtil.getRatingsTable(MoviesWorkbookUtil.getRatingsSheet(input)!)!;
		const movie = movies.rows.find((row) => MoviesRowUtil.getAverageRating(row) === null)!;
		const vote = { movieId: MoviesRowUtil.getMovieId(movie), viewerId: "new-viewer", rating: 7 };
		const result = MoviesWorkbook.parse(submitMovieRating(input, vote));
		const updated = RatingsSheetUtil.getRatingsTable(MoviesWorkbookUtil.getRatingsSheet(result)!)!;
		expect(updated.rows).toHaveLength(ratings.rows.length + 1);
		expect(RatingsRowUtil.getReview(updated.rows[updated.rows.length - 1])).toBeNull();
		expect(input).toEqual(sample);
		const sheet = MoviesWorkbookUtil.getMoviesSheet(result)!;
		const rows = MoviesSheetUtil.getMoviesTable(sheet)!.rows;
		const summary = MoviesSheetUtil.getSummaryList(sheet)!;
		const index = movies.rows.indexOf(movie);
		expect(MoviesRowUtil.getAverageRating(rows[index])).toBe(vote.rating);
		expect(MoviesRowUtil.getVoteCount(rows[index])).toBe(1);
		expect(rows.filter((_, i) => i !== index)).toEqual(movies.rows.filter((row) => row !== movie));
		expect(SummaryListUtil.valueOfTotalVotes(summary)).toBe(updated.rows.length);
		expect(SummaryListUtil.valueOfRatedMovies(summary)).toBe(rows.length);
	});

	it("includes a new review in the average and exports both sheets", () => {
		const vote = { movieId: "MV-001", viewerId: "U-04", rating: 10, review: "Beautiful photography." };
		const result = submitMovieRating(sample, vote);
		const movies = MoviesSheetUtil.getMoviesTable(MoviesWorkbookUtil.getMoviesSheet(result)!)!;
		const movie = movies.rows.find((row) => MoviesRowUtil.getMovieId(row) === vote.movieId)!;
		expect(MoviesRowUtil.getAverageRating(movie)).toBe((8 + 9 + vote.rating) / 3);
		const ratings = RatingsSheetUtil.getRatingsTable(MoviesWorkbookUtil.getRatingsSheet(result)!)!;
		expect(ratings.rows.some((row) => RatingsRowUtil.getReview(row) === vote.review)).toBe(true);
		expect(new WorkbookConverter().toXlsx(result).SheetNames).toEqual(result.sheets.map((sheet) => sheet.name));
	});

	it("rejects votes for missing films", () => {
		expect(() => submitMovieRating(sample, { movieId: "missing", viewerId: "U-04", rating: 8 })).toThrow(/Unknown movie/);
	});

	it.each([0, 7.5, 11])("rejects a rating of %s", (rating) => {
		expect(() => submitMovieRating(sample, { movieId: "MV-001", viewerId: "U-04", rating })).toThrow(RangeError);
	});
});
