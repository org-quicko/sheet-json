package in.org.quicko.moviespace.generated.mixins;

import com.fasterxml.jackson.annotation.JsonSubTypes;
import com.fasterxml.jackson.annotation.JsonSubTypes.Type;

import in.org.quicko.moviespace.generated.workbooks.beans.MoviesWorkbook;

@JsonSubTypes({
	@Type(value = MoviesWorkbook.class, name = "movies_workbook")
})
public abstract class WorkbookMixin
{
}