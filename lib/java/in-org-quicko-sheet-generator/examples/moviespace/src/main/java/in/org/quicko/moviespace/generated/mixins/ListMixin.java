package in.org.quicko.moviespace.generated.mixins;

import com.fasterxml.jackson.annotation.JsonSubTypes;
import com.fasterxml.jackson.annotation.JsonSubTypes.Type;

import in.org.quicko.moviespace.generated.lists.summary_list.beans.SummaryList;

@JsonSubTypes({
	@Type(value = SummaryList.class, name = "summary_list")
})
public abstract class ListMixin
{
}