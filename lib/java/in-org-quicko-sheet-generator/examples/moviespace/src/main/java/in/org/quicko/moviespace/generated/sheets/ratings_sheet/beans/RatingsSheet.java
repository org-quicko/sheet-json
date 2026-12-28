package in.org.quicko.moviespace.generated.sheets.ratings_sheet.beans;

// This file was auto-generated. Do not modify it manually

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonTypeInfo;
import com.fasterxml.jackson.annotation.JsonTypeName;

import in.org.quicko.sheet.beans.Sheet;
import in.org.quicko.moviespace.generated.tables.ratings_table.beans.RatingsTable;

@JsonTypeName("ratings_sheet")
@JsonIgnoreProperties(ignoreUnknown = true)
@JsonTypeInfo(use = JsonTypeInfo.Id.NAME, include = JsonTypeInfo.As.EXISTING_PROPERTY, property = "name", visible = true)
public class RatingsSheet extends Sheet
{

	private static final long serialVersionUID = -4055940973477012079L;

	public void addRatingsTable(RatingsTable ratingsTable)
	{
		this.addBlock(ratingsTable);
	}

	@JsonIgnore
	public RatingsTable getRatingsTable()
	{
		if (super.getBlock("ratings_table") == null)
		{
			super.addBlock(new RatingsTable());
		}
		return (RatingsTable) super.getBlock("ratings_table");
	}

}