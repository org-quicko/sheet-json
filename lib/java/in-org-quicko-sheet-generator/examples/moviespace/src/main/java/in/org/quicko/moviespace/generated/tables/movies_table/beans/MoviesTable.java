package in.org.quicko.moviespace.generated.tables.movies_table.beans;
                // This file was auto-generated. Do not modify it manually
                import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonTypeInfo;
import com.fasterxml.jackson.annotation.JsonTypeName;
import java.util.Arrays;
import java.util.Iterator;
import java.util.NoSuchElementException;
import java.util.Spliterator;
import java.util.Spliterators;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;
import org.json.JSONArray;
import in.org.quicko.sheet.beans.Table;

                @JsonTypeName("movies_table")
                @JsonIgnoreProperties(ignoreUnknown = true)
                @JsonTypeInfo(use = JsonTypeInfo.Id.NAME, include = JsonTypeInfo.As.EXISTING_PROPERTY, property = "name", visible = true)
                public class MoviesTable extends Table implements Iterable<MoviesRow>
                {
        private static JSONArray header = new JSONArray(
        	Arrays.asList(
        		"movie_id",
			"title",
			"release_year",
			"director",
			"genre",
			"cast",
			"production",
			"runtime_minutes",
			"average_rating",
			"vote_count"
        	)
        );

        private static final long serialVersionUID = -288405584186254317L;

        public MoviesTable()
        {
        	super.setHeader(header);
        }

        @Override
        public MoviesRow getRow(int index)
        {
        	JSONArray row = super.getRow(index);
        	if (row instanceof MoviesRow tableRow)
        	{
        		return tableRow;
        	}
        	else
        	{
        		MoviesRow tableRow = new MoviesRow(row);
        		this.replaceRow(index, tableRow);
        		return tableRow;
        	}
        }

        public void addMovies(MoviesRow row)
        {
        	super.addRow(row);
        }

        @Override
        public Iterator<MoviesRow> iterator()
        {
        	return new Iterator<>()
        	{
        		private int index = 0;

        		@Override
        		public boolean hasNext()
        		{
        			return index < size();
        		}

        		@Override
        		public MoviesRow next()
        		{
        			if (!hasNext())
        			{
        				throw new NoSuchElementException("No more rows at index " + index);
        			}
        			return getRow(index++);
        		}
        	};
        }

        public Stream<MoviesRow> stream()
        {
        	return StreamSupport.stream(spliterator(), false);
        }

        public Stream<MoviesRow> parallelStream()
        {
        	return StreamSupport.stream(spliterator(), true);
        }

        @Override
        public Spliterator<MoviesRow> spliterator()
        {
        	return Spliterators.spliterator(iterator(), size(),
        			Spliterator.ORDERED | Spliterator.NONNULL | Spliterator.SIZED | Spliterator.SUBSIZED);
        }
}