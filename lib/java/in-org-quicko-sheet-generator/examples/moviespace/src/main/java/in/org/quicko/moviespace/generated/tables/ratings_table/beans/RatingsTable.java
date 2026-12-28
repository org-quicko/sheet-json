package in.org.quicko.moviespace.generated.tables.ratings_table.beans;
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

                @JsonTypeName("ratings_table")
                @JsonIgnoreProperties(ignoreUnknown = true)
                @JsonTypeInfo(use = JsonTypeInfo.Id.NAME, include = JsonTypeInfo.As.EXISTING_PROPERTY, property = "name", visible = true)
                public class RatingsTable extends Table implements Iterable<RatingsRow>
                {
        private static JSONArray header = new JSONArray(
        	Arrays.asList(
        		"movie_id",
			"viewer_id",
			"rating",
			"review"
        	)
        );

        private static final long serialVersionUID = -4266100519957695144L;

        public RatingsTable()
        {
        	super.setHeader(header);
        }

        @Override
        public RatingsRow getRow(int index)
        {
        	JSONArray row = super.getRow(index);
        	if (row instanceof RatingsRow tableRow)
        	{
        		return tableRow;
        	}
        	else
        	{
        		RatingsRow tableRow = new RatingsRow(row);
        		this.replaceRow(index, tableRow);
        		return tableRow;
        	}
        }

        public void addRatings(RatingsRow row)
        {
        	super.addRow(row);
        }

        @Override
        public Iterator<RatingsRow> iterator()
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
        		public RatingsRow next()
        		{
        			if (!hasNext())
        			{
        				throw new NoSuchElementException("No more rows at index " + index);
        			}
        			return getRow(index++);
        		}
        	};
        }

        public Stream<RatingsRow> stream()
        {
        	return StreamSupport.stream(spliterator(), false);
        }

        public Stream<RatingsRow> parallelStream()
        {
        	return StreamSupport.stream(spliterator(), true);
        }

        @Override
        public Spliterator<RatingsRow> spliterator()
        {
        	return Spliterators.spliterator(iterator(), size(),
        			Spliterator.ORDERED | Spliterator.NONNULL | Spliterator.SIZED | Spliterator.SUBSIZED);
        }
}