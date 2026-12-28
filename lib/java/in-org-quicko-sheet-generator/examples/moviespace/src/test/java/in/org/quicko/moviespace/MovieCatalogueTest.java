package in.org.quicko.moviespace;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

import in.org.quicko.moviespace.generated.tables.movies_table.beans.MoviesRow;
import in.org.quicko.moviespace.generated.workbooks.beans.MoviesWorkbook;

import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.List;

import org.junit.jupiter.api.Test;

import tools.jackson.databind.ObjectMapper;

class MovieCatalogueTest
{
	private final String sample = readSample();

	@Test
	void aFirstVote_shouldUpdateTheFilmAndTheSummary()
	{
		MoviesWorkbook updated = MovieCatalogue.read(MovieCatalogue
		        .write(MovieCatalogue.submitRating(sample, "MV-003", "U-04", 7, null)));
		MoviesRow movie = updated.getMoviesSheet().getMoviesTable().getRow(2);
		var summary = updated.getMoviesSheet().getSummaryList();
		var ratings = updated.getRatingsSheet().getRatingsTable();

		assertEquals(7.0, movie.getAverageRating());
		assertEquals(1L, movie.getVoteCount());
		assertEquals(3L, summary.valueOfRatedMovies());
		assertEquals((long) ratings.size(), summary.valueOfTotalVotes());
		assertEquals(List.of("Drama", "Mystery", "Science fiction"), summary.valueOfGenres());
		assertNull(ratings.getRow(ratings.size() - 1).getReview());
	}

	@Test
	void theCastAndTheProduction_shouldHaveTheirTypes()
	{
		MoviesWorkbook workbook = MovieCatalogue.read(sample);
		MoviesRow movie = workbook.getMoviesSheet().getMoviesTable().getRow(0);

		assertEquals(List.of("Isha Menon", "Kabir Sen"), movie.getCast());
		assertEquals("Blue Lantern", movie.getProduction().getStudio());
		assertEquals(List.of("IN"), movie.getProduction().getCountries());
		assertEquals(new BigDecimal("48500000.75"), MovieCatalogue.totalBudget(workbook));

		movie.getProduction().setBudget(new BigDecimal("0.10"));
		assertEquals(new BigDecimal("0.10"), MovieCatalogue.totalBudget(MovieCatalogue.read(MovieCatalogue.write(workbook))));
	}

	@Test
	void theRowsAndTheItems_shouldStayTheSameWhenTheyAreReadAndWritten()
	{
		ObjectMapper mapper = new ObjectMapper();
		var before = mapper.readTree(sample);
		var after = mapper.readTree(MovieCatalogue.write(MovieCatalogue.read(sample)));
		assertEquals(before.findValues("rows"), after.findValues("rows"));
		assertEquals(before.findValues("items"), after.findValues("items"));
	}

	@Test
	void aVoteThatIsNotValid_shouldBeRefused()
	{
		assertThrows(IllegalArgumentException.class, () -> MovieCatalogue.submitRating(sample, "missing", "U-04", 8, null));
		for (double rating : new double[] { 0, 7.5, 11 })
		{
			assertThrows(IllegalArgumentException.class,
			        () -> MovieCatalogue.submitRating(sample, "MV-001", "U-04", rating, null));
		}
	}

	private static String readSample()
	{
		try (var input = MovieCatalogueTest.class.getResourceAsStream("/movies_workbook.json"))
		{
			return new String(input.readAllBytes(), StandardCharsets.UTF_8);
		}
		catch (IOException exception)
		{
			throw new IllegalStateException(exception);
		}
	}
}
