package in.org.quicko.moviespace.generated.mixins;

import com.fasterxml.jackson.annotation.JsonSubTypes;
import com.fasterxml.jackson.annotation.JsonSubTypes.Type;

import in.org.quicko.moviespace.generated.tables.movies_table.beans.MoviesTable;
import in.org.quicko.moviespace.generated.tables.ratings_table.beans.RatingsTable;

@JsonSubTypes({
	@Type(value = MoviesTable.class, name = "movies_table"),
	@Type(value = RatingsTable.class, name = "ratings_table")
})
public abstract class TableMixin
{
}