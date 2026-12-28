package in.org.quicko.sheet.generator.util;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import in.org.quicko.sheet.mapper.JsonMapper;

/** Compiles the generated code, and reads and writes values with it. */
class FieldTypesTest
{
	private static final String ADDRESS = """
	        {"type": ["object", "null"], "required": ["city", "pin"], "properties": {
	          "city": {"type": "string"},
	          "pin": {"type": ["integer", "null"]},
	          "rent": {"type": "number", "format": "bigdecimal"},
	          "tags": {"type": "array", "items": {"type": "string"}},
	          "geo": {"type": "object", "properties": {"lat": {"type": "number"}}}}}""";

	@TempDir
	Path tempDir;

	@Test
	void tableColumns_shouldKeepTheValueOfEachType() throws Exception
	{
		assertColumn("{\"type\": \"string\"}", "a");
		assertColumn("{\"type\": \"number\"}", 8.5);
		assertColumn("{\"type\": \"number\", \"format\": \"long\"}", 8.5);
		assertColumn("{\"type\": \"number\", \"format\": \"bigdecimal\"}", new BigDecimal("10.10"));
		assertColumn("{\"type\": \"integer\"}", 7);
		assertColumn("{\"type\": \"integer\", \"format\": \"long\"}", 9_000_000_000L);
		assertColumn("{\"type\": \"boolean\"}", true);
		assertColumn("{\"type\": \"object\"}", Map.of("a", 1));
		assertColumn("{\"type\": \"array\"}", List.of("a", 1));
		assertColumn("{\"type\": \"array\", \"items\": {\"type\": \"string\"}}", List.of("a", "b"));
		assertColumn("{\"type\": \"array\", \"items\": {\"type\": \"number\"}}", List.of(1.5, 2.0));
		assertColumn("{\"type\": \"array\", \"items\": {\"type\": [\"integer\", \"null\"]}}", Arrays.asList(1, null));
		assertColumn("{\"type\": \"array\", \"items\": {\"type\": \"boolean\"}}", List.of(true));
		assertColumn("{\"type\": \"array\", \"items\": {\"type\": \"object\"}}", List.of(Map.of("a", 1)));
		assertColumn("{\"type\": \"array\", \"items\": {\"type\": \"array\"}}", List.of(List.of(1, "a")));
		assertColumn("{\"type\": \"array\", \"items\": {\"type\": \"array\", \"items\": {\"type\": \"integer\"}}}",
		        List.of(List.of(1, 2), List.of()));
	}

	/** Sets the value, writes the row as JSON, and gets the value from a row that was read from that JSON. */
	private void assertColumn(String field, Object value) throws Exception
	{
		Class<?> rowClass = tableRow(field);
		Object row = rowClass.getConstructor().newInstance();
		assertNull(call(row, "getValue"), field);
		set(row, "setValue", value);
		String json = new JsonMapper().writeValueAsString(row);
		Object copy = rowClass.getConstructor(JSONArray.class).newInstance(new JSONArray(json));

		assertEquals(value, call(copy, "getValue"), field);
		set(row, "setValue", null);
		assertNull(call(row, "getValue"), field);
		assertEquals("[null]", row.toString(), field);
	}

	@Test
	void objectKeys_shouldBeReadAndChangedInTheRow() throws Exception
	{
		Object row = tableRow(ADDRESS).getConstructor(JSONArray.class).newInstance(new JSONArray(
		        "[{\"city\": \"Pune\", \"pin\": 411001, \"rent\": 10.10, \"tags\": [\"a\"], \"geo\": {\"lat\": 18.5}, \"zone\": 1}]"));
		Object address = call(row, "getValue");

		assertEquals("Pune", call(address, "getCity"));
		assertEquals(411001, call(address, "getPin"));
		assertEquals(new BigDecimal("10.10"), call(address, "getRent"));
		assertEquals(List.of("a"), call(address, "getTags"));
		assertEquals(18.5, call(call(address, "getGeo"), "getLat"));

		set(address, "setPin", null);
		set(address, "setTags", null);
		set(call(address, "getGeo"), "setLat", 19.0);

		// The required key stays with null, the optional key goes, and a key that is not in the schema is kept
		JSONObject changed = new JSONArray(row.toString()).getJSONObject(0);
		assertTrue(changed.has("pin") && changed.isNull("pin"));
		assertTrue(!changed.has("tags"));
		assertEquals(19.0, changed.getJSONObject("geo").getDouble("lat"));
		assertEquals(1, changed.getInt("zone"));
	}

	@Test
	void arraysOfObjects_shouldHaveTypedItems() throws Exception
	{
		Object row = tableRow("{\"type\": \"array\", \"items\": " + ADDRESS + "}").getConstructor(JSONArray.class)
		        .newInstance(new JSONArray("[[{\"city\": \"Pune\", \"pin\": 1}, {\"city\": \"Goa\", \"pin\": 2}]]"));
		List<?> addresses = (List<?>) call(row, "getValue");

		assertEquals("Goa", call(addresses.get(1), "getCity"));
		set(row, "setValue", addresses.subList(1, 2));
		assertEquals("Goa", new JSONArray(row.toString()).getJSONArray(0).getJSONObject(0).getString("city"));
	}

	@Test
	void listValues_shouldKeepTheValueOfEachType() throws Exception
	{
		assertListValue("{\"type\": \"number\"}", 8.5);
		assertListValue("{\"type\": \"number\", \"format\": \"bigdecimal\"}", new BigDecimal("10.10"));
		assertListValue("{\"type\": \"integer\", \"format\": \"long\"}", 9_000_000_000L);
		assertListValue("{\"type\": \"array\"}", List.of("a", true));
		assertListValue("{\"type\": \"array\", \"items\": {\"type\": \"string\"}}", List.of("a"));
		assertListValue("{\"type\": \"array\", \"items\": {\"type\": \"integer\"}}", List.of(1, 2));
		assertListValue("{\"type\": \"array\", \"items\": {\"type\": \"number\"}}", List.of(1.5));
	}

	private void assertListValue(String field, Object value) throws Exception
	{
		Class<?> listClass = compile(list(field)).loadClass("test.lists.rules_list.beans.RulesList");
		Object list = listClass.getConstructor().newInstance();
		assertNull(call(list, "valueOfValue"), field);
		set(list, "addValue", value);
		JsonMapper mapper = new JsonMapper();
		String json = mapper.writeValueAsString(call(list, "getItems"));
		Object copy = listClass.getConstructor().newInstance();
		for (var item : mapper.readValue(json, in.org.quicko.sheet.beans.Item[].class))
		{
			((in.org.quicko.sheet.beans.List) copy).addItem(item);
		}

		assertEquals(value, call(copy, "valueOfValue"), field);
	}

	@ParameterizedTest
	@ValueSource(strings = { "{\"type\": \"object\"}", "{\"type\": \"array\", \"items\": {\"type\": \"object\"}}",
	        "{\"type\": \"array\", \"items\": {\"type\": \"array\"}}" })
	void listValues_shouldRefuseObjectsAndNestedArrays(String field)
	{
		var error = assertThrows(IllegalArgumentException.class, () -> compile(list(field)));
		assertTrue(error.getMessage().contains("\"value\" of the list \"rules_list\""), error.getMessage());
	}

	@Test
	void theMovieSpaceExample_shouldHaveTheCodeThatTheGeneratorMakes() throws Exception
	{
		Path example = Path.of("examples", "moviespace", "src", "main");
		var schema = new ObjectMapper()
		        .readTree(example.resolve("resources").resolve("movies_workbook.schema.json").toFile());

		assertEquals(
		        GeneratedSourceTestSupport.generateObjectSources(schema, tempDir, "in.org.quicko.moviespace.generated"),
		        GeneratedSourceTestSupport
		                .readGeneratedSources(example.resolve(Path.of("java", "in", "org", "quicko", "moviespace", "generated"))));
	}

	private Class<?> tableRow(String field) throws Exception
	{
		return compile("""
		        {"properties": {"name": {"enum": ["rules_table"]}, "@entity": {"enum": ["table"]},
		          "header": {"items": [{"enum": ["value"]}]}, "rows": {"items": {"items": [%s]}}}}""".formatted(field))
		        .loadClass("test.tables.rules_table.beans.RulesRow");
	}

	private static String list(String field)
	{
		return """
		        {"properties": {"name": {"enum": ["rules_list"]}, "@entity": {"enum": ["list"]},
		          "items": {"items": {"properties": {"value": %s}}}}}""".formatted(field);
	}

	private ClassLoader compile(String block) throws Exception
	{
		String schema = """
		        {"properties": {"name": {"enum": ["rules_workbook"]}, "sheets": {"type": "array", "items": {"oneOf": [
		          {"properties": {"name": {"enum": ["rules_sheet"]}, "blocks": {"type": "array", "items": {"oneOf": [%s]}}}}]}}}}"""
		        .formatted(block);
		Path sources = Files.createTempDirectory(tempDir, "sources");
		ObjectGeneratorUtil.generate(new ObjectMapper().readTree(schema), sources.toString(), "test");
		return GeneratedSourceTestSupport.compile(sources, Files.createTempDirectory(tempDir, "classes"));
	}

	private static Object call(Object target, String method) throws Exception
	{
		return target.getClass().getMethod(method).invoke(target);
	}

	private static void set(Object target, String method, Object value) throws Exception
	{
		for (var candidate : target.getClass().getMethods())
		{
			if (candidate.getName().equals(method))
			{
				candidate.invoke(target, value);
				return;
			}
		}
		throw new NoSuchMethodException(method);
	}
}
