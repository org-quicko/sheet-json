package in.org.quicko.moviespace.generated.mixins;

import com.fasterxml.jackson.annotation.JsonSubTypes;
import com.fasterxml.jackson.annotation.JsonSubTypes.Type;

import in.org.quicko.moviespace.generated.sheets.ratings_sheet.beans.RatingsSheet;
import in.org.quicko.moviespace.generated.sheets.movies_sheet.beans.MoviesSheet;

@JsonSubTypes({
	@Type(value = MoviesSheet.class, name = "movies_sheet"),
	@Type(value = RatingsSheet.class, name = "ratings_sheet")
})
public abstract class SheetMixin
{
}