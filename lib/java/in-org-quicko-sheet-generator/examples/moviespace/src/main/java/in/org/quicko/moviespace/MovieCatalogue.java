package in.org.quicko.moviespace;

import in.org.quicko.moviespace.generated.lists.summary_list.beans.SummaryList;
import in.org.quicko.moviespace.generated.sheets.movies_sheet.beans.MoviesSheet;
import in.org.quicko.moviespace.generated.sheets.ratings_sheet.beans.RatingsSheet;
import in.org.quicko.moviespace.generated.tables.movies_table.beans.MoviesRow;
import in.org.quicko.moviespace.generated.tables.movies_table.beans.MoviesTable;
import in.org.quicko.moviespace.generated.tables.ratings_table.beans.RatingsRow;
import in.org.quicko.moviespace.generated.tables.ratings_table.beans.RatingsTable;
import in.org.quicko.moviespace.generated.workbooks.beans.MoviesWorkbook;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import in.org.quicko.sheet.mapper.JsonMapper;

/** Reads the MovieSpace workbook, and calculates its averages and its summary from the votes. */
public class MovieCatalogue
{
	private static final tools.jackson.databind.json.JsonMapper MAPPER = new JsonMapper().rebuild()
	        .registerSubtypes(MoviesSheet.class, RatingsSheet.class, MoviesTable.class, RatingsTable.class,
	                SummaryList.class)
	        .build();

	public static MoviesWorkbook read(String json)
	{
		return MAPPER.readValue(json, MoviesWorkbook.class);
	}

	public static String write(MoviesWorkbook workbook)
	{
		return MAPPER.writeValueAsString(workbook);
	}

	/** Records the vote of a viewer, and returns the updated catalogue. The review can be null. */
	public static MoviesWorkbook submitRating(String json, String movieId, String viewerId, double rating, String review)
	{
		MoviesWorkbook workbook = read(json);

		RatingsRow row = new RatingsRow();
		row.setMovieId(movieId);
		row.setViewerId(viewerId);
		row.setRating(rating);
		row.setReview(review);
		workbook.getRatingsSheet().getRatingsTable().addRatings(row);

		return rebuild(workbook);
	}

	/** Fills a new workbook with the films, their average ratings, the votes and the summary. */
	public static MoviesWorkbook rebuild(MoviesWorkbook input)
	{
		MoviesTable movies = input.getMoviesSheet().getMoviesTable();
		RatingsTable ratings = input.getRatingsSheet().getRatingsTable();
		MoviesWorkbook output = new MoviesWorkbook();

		Map<String, List<Double>> votes = new HashMap<>();
		movies.forEach(movie -> votes.put(movie.getMovieId(), new ArrayList<>()));
		for (RatingsRow row : ratings)
		{
			if (!votes.containsKey(row.getMovieId()))
			{
				throw new IllegalArgumentException("Unknown movie: " + row.getMovieId());
			}
			double rating = row.getRating();
			if (rating != Math.rint(rating) || rating < 1 || rating > 10)
			{
				throw new IllegalArgumentException("A rating must be an integer from 1 to 10.");
			}
			votes.get(row.getMovieId()).add(rating);
			output.getRatingsSheet().getRatingsTable().addRatings(row);
		}

		for (MoviesRow movie : movies)
		{
			List<Double> movieVotes = votes.get(movie.getMovieId());
			movie.setVoteCount((long) movieVotes.size());
			movie.setAverageRating(movieVotes.isEmpty()
			        ? null
			        : movieVotes.stream().mapToDouble(Double::doubleValue).average().getAsDouble());
			output.getMoviesSheet().getMoviesTable().addMovies(movie);
		}

		SummaryList summary = output.getMoviesSheet().getSummaryList();
		summary.addTotalMovies((long) movies.size());
		summary.addTotalVotes((long) ratings.size());
		summary.addRatedMovies(votes.values().stream().filter(movieVotes -> !movieVotes.isEmpty()).count());
		summary.addGenres(movies.stream().map(MoviesRow::getGenre).distinct().sorted().toList());
		return output;
	}

	/** Adds the budgets of the films, without a loss of decimals. */
	public static BigDecimal totalBudget(MoviesWorkbook workbook)
	{
		return workbook.getMoviesSheet().getMoviesTable().stream().map(movie -> movie.getProduction().getBudget())
		        .filter(Objects::nonNull).reduce(BigDecimal.ZERO, BigDecimal::add);
	}
}
