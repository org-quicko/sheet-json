package in.org.quicko.moviespace.generated.tables.ratings_table.beans;

import java.io.Serializable;
import org.json.JSONArray;

public class RatingsRow extends JSONArray implements Serializable
{
	private static final long serialVersionUID = 2203698038851719332L;

	public RatingsRow()
	{
		super();
	}

	public RatingsRow(JSONArray jsonArray)
	{
		super(jsonArray);
	}

	private static final int MOVIEID_INDEX = 0;

	private static final int VIEWERID_INDEX = 1;

	private static final int RATING_INDEX = 2;

	private static final int REVIEW_INDEX = 3;

	public String getMovieId()
	{
		return this.isNull(MOVIEID_INDEX) ? null : this.getString(MOVIEID_INDEX);
	}

	public void setMovieId(String movieId)
	{
		this.put(MOVIEID_INDEX, movieId);
	}


	public String getViewerId()
	{
		return this.isNull(VIEWERID_INDEX) ? null : this.getString(VIEWERID_INDEX);
	}

	public void setViewerId(String viewerId)
	{
		this.put(VIEWERID_INDEX, viewerId);
	}


	public Double getRating()
	{
		return this.isNull(RATING_INDEX) ? null : this.getDouble(RATING_INDEX);
	}

	public void setRating(Double rating)
	{
		this.put(RATING_INDEX, rating);
	}


	public String getReview()
	{
		return this.isNull(REVIEW_INDEX) ? null : this.getString(REVIEW_INDEX);
	}

	public void setReview(String review)
	{
		this.put(REVIEW_INDEX, review);
	}

}