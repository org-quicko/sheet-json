package in.org.quicko.sheet.beans;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.annotation.JsonTypeInfo;
import com.fasterxml.jackson.annotation.JsonTypeName;

import java.util.ArrayList;
import java.util.List;

import org.json.JSONArray;

/**
 * Represents a table block containing rows and headers.
 */
@JsonTypeName("table")
@JsonIgnoreProperties(ignoreUnknown = true)
@JsonTypeInfo(use = JsonTypeInfo.Id.NAME, include = JsonTypeInfo.As.EXISTING_PROPERTY, property = "name", visible = true)
public class Table<R extends JSONArray> extends Block
{

	private static final long serialVersionUID = 1448946789438450220L;

	@JsonProperty("header")
	private JSONArray header;

	@JsonProperty("rows")
	private List<R> rows = new ArrayList<>();

	/**
	 * Default constructor.
	 */
	public Table()
	{
		super("table");
	}

	/**
	 * Retrieves the table header.
	 *
	 * @return JSONArray representing the table header.
	 */
	public JSONArray getHeader()
	{
		if (this.header == null)
		{
			this.header = new JSONArray();
		}
		return header;
	}

	public void setHeader(JSONArray header)
	{
		if (this.header == null)
		{
			this.header = header;
		}
		else
		{
			this.header.clear();

			this.header.put(header);
		}

	}

	public List<R> getRows()
	{
		return rows;
	}

	public R getRow(int index)
	{
		return rows.get(index);
	}

	public void addRow(R row)
	{
		rows.add(row);
	}

	public void addRows(List<? extends R> rows)
	{
		this.rows.addAll(rows);
	}

	public void replaceRow(int index, R row)
	{
		rows.set(index, row);
	}

	public void removeRow(int index)
	{
		rows.remove(index);
	}

	public int size()
	{
		return rows.size();
	}
}
