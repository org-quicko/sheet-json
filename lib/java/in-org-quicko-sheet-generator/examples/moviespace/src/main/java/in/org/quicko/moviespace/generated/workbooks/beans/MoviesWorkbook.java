package in.org.quicko.moviespace.generated.workbooks.beans;

// This file was auto-generated. Do not modify it manually

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonTypeInfo;
import com.fasterxml.jackson.annotation.JsonTypeName;
import in.org.quicko.sheet.beans.Workbook;
import in.org.quicko.moviespace.generated.sheets.movies_sheet.beans.MoviesSheet;
import in.org.quicko.moviespace.generated.sheets.ratings_sheet.beans.RatingsSheet;

@JsonTypeName("movies_workbook")
@JsonIgnoreProperties(ignoreUnknown = true)
@JsonTypeInfo(use = JsonTypeInfo.Id.NAME, include = JsonTypeInfo.As.EXISTING_PROPERTY, property = "name", visible = true)
public class MoviesWorkbook extends Workbook {

	private static final long serialVersionUID = -3158262212683014737L;

	@JsonIgnore
	public MoviesSheet getMoviesSheet()
	{
		if (super.getSheet("movies_sheet") == null)
		{
			super.addSheet(new MoviesSheet());
		}
		return (MoviesSheet) super.getSheet("movies_sheet");
	}

	public void addMoviesSheet(MoviesSheet moviesSheet)
	{
		super.addSheet(moviesSheet);
	}


    	@JsonIgnore
	public RatingsSheet getRatingsSheet()
	{
		if (super.getSheet("ratings_sheet") == null)
		{
			super.addSheet(new RatingsSheet());
		}
		return (RatingsSheet) super.getSheet("ratings_sheet");
	}

	public void addRatingsSheet(RatingsSheet ratingsSheet)
	{
		super.addSheet(ratingsSheet);
	}

}