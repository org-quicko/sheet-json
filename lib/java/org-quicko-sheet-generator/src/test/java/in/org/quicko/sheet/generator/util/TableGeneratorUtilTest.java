package in.org.quicko.sheet.generator.util;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;

import in.org.quicko.sheet.beans.Table;
import in.org.quicko.sheet.mapper.JsonMapper;
import java.net.URL;
import java.net.URLClassLoader;
import javax.tools.ToolProvider;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class TableGeneratorUtilTest
{

	private static final ObjectMapper OBJECT_MAPPER = new ObjectMapper();

	@TempDir
	Path tempDir;

	@Test
	void generate_shouldEmitIterableAndStreamHelpers() throws Exception
	{
		JsonNode schema = OBJECT_MAPPER.readTree("""
				{
				  "properties": {
				    "name": {"type": "string", "enum": ["asset_wise_tax_pnl_summary"]},
				    "@entity": {"type": "string", "enum": ["table"]},
				    "header": {
				      "type": "array",
				      "items": [
				        {"type": "string", "enum": ["instrument_id"]},
				        {"type": "string", "enum": ["pnl"]}
				      ]
				    },
				    "rows": {
				      "type": "array",
				      "items": {
				        "type": "array",
				        "items": [
				          {"type": "string"},
				          {"type": "string"}
				        ]
				      }
				    }
				  }
				}
				""");

		Map<String, String[]> classNames = new HashMap<>();
		String packageName = "in.org.quicko.generated";
		String blockClassName = "AssetWiseTaxPnlSummaryTable";

		TableGeneratorUtil.generate(schema, blockClassName, tempDir.toString(), classNames, packageName, false);

		Path generatedFile = tempDir.resolve("asset_wise_tax_pnl_summary").resolve("beans")
		        .resolve(blockClassName + ".java");
		String rowName = "AssetWiseTaxPnlSummaryRow";
		Path rowFile = generatedFile.resolveSibling(rowName + ".java");
		assertEquals(0, ToolProvider.getSystemJavaCompiler().run(null, null, null,
		        "-d", tempDir.toString(), generatedFile.toString(), rowFile.toString()));
		try (var loader = new URLClassLoader(new URL[]{tempDir.toUri().toURL()}, getClass().getClassLoader()))
		{
			String prefix = packageName + ".tables.asset_wise_tax_pnl_summary.beans.";
			var tableType = loader.loadClass(prefix + blockClassName).asSubclass(Table.class);
			var rowType = loader.loadClass(prefix + rowName);
			var mapper = new JsonMapper();
			String json = """
			        {"name":"asset_wise_tax_pnl_summary","rows":[["ABC","100"]]}
			        """;
			Table<?> table = mapper.readValue(json, tableType);
			var stored = table.getRows().get(0);
			assertTrue(rowType.isInstance(stored));
			assertSame(stored, table.getRow(0));
			stored.put(1, "200");
			Table<?> restored = mapper.readValue(mapper.writeValueAsString(table), tableType);
			assertTrue(rowType.isInstance(restored.getRows().get(0)));
			assertEquals("200", restored.getRow(0).getString(1));
		}

		String generatedSource = Files.readString(generatedFile);
		String normalizedSource = GeneratedSourceTestSupport.normalizeSource(generatedSource);

		assertTrue(generatedSource.contains("implements Iterable<AssetWiseTaxPnlSummaryRow>"),
		        "Table should implement Iterable with the row type");
		assertTrue(generatedSource.contains("Iterator<AssetWiseTaxPnlSummaryRow> iterator()"),
		        "Generated source must expose iterator() override");
		assertTrue(generatedSource.contains("return getRow(index++);"),
		        "Iterator should delegate to typed getRow(int)");
		assertTrue(generatedSource.contains("Stream<AssetWiseTaxPnlSummaryRow> stream()"),
		        "Sequential stream helper must be generated");
		assertTrue(generatedSource.contains("Stream<AssetWiseTaxPnlSummaryRow> parallelStream()"),
		        "Parallel stream helper must be generated");
		assertTrue(generatedSource.contains("Spliterator<AssetWiseTaxPnlSummaryRow> spliterator()"),
		        "Custom spliterator should be emitted");
		assertTrue(generatedSource.contains("Spliterators.spliterator(iterator(), size()"),
		        "Spliterator should be sized and wrap iterator");
		assertTrue(generatedSource.contains("StreamSupport.stream(spliterator(), false)"),
		        "stream() should rely on StreamSupport");
		assertTrue(generatedSource.contains("StreamSupport.stream(spliterator(), true)"),
		        "parallelStream() should request parallel stream");
		assertTrue(normalizedSource.contains("import com.fasterxml.jackson.annotation.JsonIgnoreProperties;"),
		        "Table should preserve the baseline Jackson annotation imports");
		assertTrue(normalizedSource.contains("@JsonTypeName(\"asset_wise_tax_pnl_summary\")"),
		        "Table type name annotation should stay stable across the cutover");
		assertTrue(normalizedSource.contains("private static final long serialVersionUID = <SERIAL>;"),
		        "Table assertions should tolerate non-deterministic serialVersionUID generation");
	}
}
