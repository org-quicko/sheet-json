package in.org.quicko.moviespace.generated.sheets.movies_sheet.beans;

// This file was auto-generated. Do not modify it manually

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonTypeInfo;
import com.fasterxml.jackson.annotation.JsonTypeName;

import in.org.quicko.sheet.beans.Sheet;
import in.org.quicko.moviespace.generated.tables.movies_table.beans.MoviesTable;
import in.org.quicko.moviespace.generated.lists.summary_list.beans.SummaryList;

@JsonTypeName("movies_sheet")
@JsonIgnoreProperties(ignoreUnknown = true)
@JsonTypeInfo(use = JsonTypeInfo.Id.NAME, include = JsonTypeInfo.As.EXISTING_PROPERTY, property = "name", visible = true)
public class MoviesSheet extends Sheet
{

	private static final long serialVersionUID = 138971581334181506L;

	public void addMoviesTable(MoviesTable moviesTable)
	{
		this.addBlock(moviesTable);
	}

	@JsonIgnore
	public MoviesTable getMoviesTable()
	{
		if (super.getBlock("movies_table") == null)
		{
			super.addBlock(new MoviesTable());
		}
		return (MoviesTable) super.getBlock("movies_table");
	}


		public void addSummaryList(SummaryList summaryList)
	{
		this.addBlock(summaryList);
	}

	@JsonIgnore
	public SummaryList getSummaryList()
	{
		if (super.getBlock("summary_list") == null)
		{
			super.addBlock(new SummaryList());
		}
		return (SummaryList) super.getBlock("summary_list");
	}

}