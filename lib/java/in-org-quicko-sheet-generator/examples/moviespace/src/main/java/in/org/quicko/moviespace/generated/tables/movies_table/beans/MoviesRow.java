package in.org.quicko.moviespace.generated.tables.movies_table.beans;

import java.io.Serializable;
import org.json.JSONArray;
import org.json.JSONObject;

public class MoviesRow extends JSONArray implements Serializable
{
	private static final long serialVersionUID = 5494301805645802712L;

	public MoviesRow()
	{
		super();
	}

	public MoviesRow(JSONArray jsonArray)
	{
		super(jsonArray);
	}

	private static final int MOVIEID_INDEX = 0;

	private static final int TITLE_INDEX = 1;

	private static final int RELEASEYEAR_INDEX = 2;

	private static final int DIRECTOR_INDEX = 3;

	private static final int GENRE_INDEX = 4;

	private static final int CAST_INDEX = 5;

	private static final int PRODUCTION_INDEX = 6;

	private static final int RUNTIMEMINUTES_INDEX = 7;

	private static final int AVERAGERATING_INDEX = 8;

	private static final int VOTECOUNT_INDEX = 9;

	public String getMovieId()
	{
		return this.isNull(MOVIEID_INDEX) ? null : this.getString(MOVIEID_INDEX);
	}

	public void setMovieId(String movieId)
	{
		this.put(MOVIEID_INDEX, movieId);
	}


	public String getTitle()
	{
		return this.isNull(TITLE_INDEX) ? null : this.getString(TITLE_INDEX);
	}

	public void setTitle(String title)
	{
		this.put(TITLE_INDEX, title);
	}


	public Integer getReleaseYear()
	{
		return this.isNull(RELEASEYEAR_INDEX) ? null : this.getInt(RELEASEYEAR_INDEX);
	}

	public void setReleaseYear(Integer releaseYear)
	{
		this.put(RELEASEYEAR_INDEX, releaseYear);
	}


	public String getDirector()
	{
		return this.isNull(DIRECTOR_INDEX) ? null : this.getString(DIRECTOR_INDEX);
	}

	public void setDirector(String director)
	{
		this.put(DIRECTOR_INDEX, director);
	}


	public String getGenre()
	{
		return this.isNull(GENRE_INDEX) ? null : this.getString(GENRE_INDEX);
	}

	public void setGenre(String genre)
	{
		this.put(GENRE_INDEX, genre);
	}


	public java.util.List<String> getCast()
	{
		return this.isNull(CAST_INDEX) ? null : java.util.stream.IntStream.range(0, this.getJSONArray(CAST_INDEX).length()).<String>mapToObj(i -> this.getJSONArray(CAST_INDEX).isNull(i) ? null : this.getJSONArray(CAST_INDEX).getString(i)).toList();
	}

	public void setCast(java.util.List<String> cast)
	{
		this.put(CAST_INDEX, cast == null ? null : new JSONArray(cast));
	}


	public ProductionObject getProduction()
	{
		if (this.isNull(PRODUCTION_INDEX))
		{
			return null;
		}
		if (!(this.get(PRODUCTION_INDEX) instanceof ProductionObject))
		{
			this.put(PRODUCTION_INDEX, new ProductionObject(this.getJSONObject(PRODUCTION_INDEX)));
		}
		return (ProductionObject) this.get(PRODUCTION_INDEX);
	}

	public void setProduction(ProductionObject production)
	{
		this.put(PRODUCTION_INDEX, production);
	}


	public Integer getRuntimeMinutes()
	{
		return this.isNull(RUNTIMEMINUTES_INDEX) ? null : this.getInt(RUNTIMEMINUTES_INDEX);
	}

	public void setRuntimeMinutes(Integer runtimeMinutes)
	{
		this.put(RUNTIMEMINUTES_INDEX, runtimeMinutes);
	}


	public Double getAverageRating()
	{
		return this.isNull(AVERAGERATING_INDEX) ? null : this.getDouble(AVERAGERATING_INDEX);
	}

	public void setAverageRating(Double averageRating)
	{
		this.put(AVERAGERATING_INDEX, averageRating);
	}


	public Long getVoteCount()
	{
		return this.isNull(VOTECOUNT_INDEX) ? null : this.getLong(VOTECOUNT_INDEX);
	}

	public void setVoteCount(Long voteCount)
	{
		this.put(VOTECOUNT_INDEX, voteCount);
	}


	public static class ProductionObject extends JSONObject
	{
		public ProductionObject()
		{
			super();
		}

		public ProductionObject(JSONObject jsonObject)
		{
			super();
			jsonObject.keySet().forEach(key -> this.put(key, jsonObject.get(key)));
		}

		public String getStudio()
		{
			return this.isNull("studio") ? null : this.getString("studio");
		}

		public void setStudio(String studio)
		{
			this.put("studio", studio);
		}

		public java.util.List<String> getCountries()
		{
			return this.isNull("countries") ? null : java.util.stream.IntStream.range(0, this.getJSONArray("countries").length()).<String>mapToObj(i -> this.getJSONArray("countries").isNull(i) ? null : this.getJSONArray("countries").getString(i)).toList();
		}

		public void setCountries(java.util.List<String> countries)
		{
			this.put("countries", countries == null ? null : new JSONArray(countries));
		}

		public java.math.BigDecimal getBudget()
		{
			return this.isNull("budget") ? null : this.getBigDecimal("budget");
		}

		public void setBudget(java.math.BigDecimal budget)
		{
			this.put("budget", budget);
		}
	}

}