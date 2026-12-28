package in.org.quicko.moviespace.generated.lists.summary_list.beans;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonTypeInfo;
import com.fasterxml.jackson.annotation.JsonTypeName;

import in.org.quicko.sheet.beans.List;
import in.org.quicko.sheet.beans.Item;

@JsonTypeName("summary_list")
@JsonIgnoreProperties(ignoreUnknown = true)
@JsonTypeInfo(use = JsonTypeInfo.Id.NAME, include = JsonTypeInfo.As.EXISTING_PROPERTY, property = "name", visible = true)
public class SummaryList extends List
{

	private static final long serialVersionUID = -665518393499270477L;

	public static final String name = "summary_list";

	// "total_movies"
	public Long valueOfTotalMovies()
	{
		Item item = this.getItem("total_movies");
		return item != null ? item.getLongValue() : null;
	}

	public void addTotalMovies(Long totalMovies)
	{
		this.addItem("total_movies", totalMovies);
	}

	// "total_votes"
	public Long valueOfTotalVotes()
	{
		Item item = this.getItem("total_votes");
		return item != null ? item.getLongValue() : null;
	}

	public void addTotalVotes(Long totalVotes)
	{
		this.addItem("total_votes", totalVotes);
	}

	// "rated_movies"
	public Long valueOfRatedMovies()
	{
		Item item = this.getItem("rated_movies");
		return item != null ? item.getLongValue() : null;
	}

	public void addRatedMovies(Long ratedMovies)
	{
		this.addItem("rated_movies", ratedMovies);
	}

	// "genres"
	public java.util.List<String> valueOfGenres()
	{
		Item item = this.getItem("genres");
		if (item == null || item.getValue() == null)
		{
			return null;
		}
		org.json.JSONArray values = new org.json.JSONArray((java.util.Collection<?>) item.getValue());
		return java.util.stream.IntStream.range(0, values.length()).<String>mapToObj(i -> values.isNull(i) ? null : values.getString(i)).toList();
	}

	public void addGenres(java.util.List<String> genres)
	{
		this.addItem(new Item("genres", (Object) genres));
	}
}