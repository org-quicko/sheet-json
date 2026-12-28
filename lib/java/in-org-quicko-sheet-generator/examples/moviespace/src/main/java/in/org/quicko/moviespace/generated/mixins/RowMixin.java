package in.org.quicko.moviespace.generated.mixins;

import com.fasterxml.jackson.annotation.JsonSubTypes;
import com.fasterxml.jackson.annotation.JsonSubTypes.Type;

import in.org.quicko.moviespace.generated.tables.movies_table.beans.MoviesRow;
import in.org.quicko.moviespace.generated.tables.ratings_table.beans.RatingsRow;

@JsonSubTypes({
	@Type(value = MoviesRow.class, name = "movies_row"),
	@Type(value = RatingsRow.class, name = "ratings_row")
})
public abstract class RowMixin
{
}