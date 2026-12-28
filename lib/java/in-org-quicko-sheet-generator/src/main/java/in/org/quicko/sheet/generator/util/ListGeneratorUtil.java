package in.org.quicko.sheet.generator.util;

import tools.jackson.databind.JsonNode;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

class ListGeneratorUtil
{

	/**
	 * Generate list class from block schema
	 * 
	 * @param blockSchema
	 *            The block schema to generate from
	 * @param blockName
	 *            The name of the block
	 * @param listsDir
	 *            The directory to output list classes to
	 * @param classNames
	 *            Map to track generated class names
	 * @throws IOException
	 *             If there's an error writing files
	 */
	public static void generate(JsonNode blockSchema, String blockName, String listsDir,
	        Map<String, String[]> classNames, String packageName, Boolean isCommon) throws IOException
	{

		String listDirectory = listsDir + "/" + blockName + "/beans";
		String listPackage = packageName + (isCommon ? ".lists.common." : ".lists.") + blockName + ".beans";

		String className =
		        GeneratorUtil.sanitizeName(GeneratorUtil.capitalize(GeneratorUtil.toCamelCase(blockName)), "List");

		// Get properties from schema
		JsonNode properties = blockSchema.path("properties").path("items").path("items").path("properties");
		if (properties.isMissingNode())
		{
			return;
		}

		// Generate getters and setters for each property
		List<String> gettersSetters = new ArrayList<>();
		properties.properties().forEach(field -> {
			String key = field.getKey();
			JsonNode value = field.getValue();
			checkValue(value, key, blockName);

			String type = FieldGeneratorUtil.getType(value, "");
			String camelKey = GeneratorUtil.toCamelCase(key);
			String capitalizedKey = GeneratorUtil.capitalize(camelKey);

			gettersSetters.add(FieldGeneratorUtil.isArray(value)
			        ? generateArrayGetterSetter(value, key, type, capitalizedKey, camelKey)
			        : generateGetterSetter(key, type, capitalizedKey, camelKey));
		});

		String listClass = generateListClass(listPackage, blockName, className, gettersSetters);

		Files.createDirectories(Paths.get(listDirectory));
		Files.writeString(Paths.get(listDirectory, className + ".java"), listClass);

		// track for mixin generation
		GeneratorUtil.updateClassNames(classNames, "list", listPackage, className);
	}

	/**
	 * Refuses a value that a list item cannot have.
	 *
	 * @throws IllegalArgumentException
	 *             If the value is an object, or an array that contains objects or arrays
	 */
	private static void checkValue(JsonNode value, String key, String blockName)
	{
		List<String> types = FieldGeneratorUtil.getValueTypes(value);
		List<String> itemTypes = FieldGeneratorUtil.getValueTypes(value.path("items"));
		if (types.contains("object") || (types.contains("array")
		        && (types.size() > 1 || itemTypes.contains("object") || itemTypes.contains("array"))))
		{
			throw new IllegalArgumentException(String.format(
			        "The key \"%s\" of the list \"%s\" has a value that is not valid. The value of a list item must be a string, a number, a boolean, null, or an array of these.",
			        key, blockName));
		}
	}

	private static String generateArrayGetterSetter(JsonNode value, String key, String type, String capitalizedKey,
	        String camelKey)
	{
		return String.format("""
		        \t// "%1$s"
		        \tpublic %2$s valueOf%3$s()
		        \t{
		        \t\tItem item = this.getItem("%1$s");
		        \t\tif (item == null || item.getValue() == null)
		        \t\t{
		        \t\t\treturn null;
		        \t\t}
		        \t\torg.json.JSONArray values = new org.json.JSONArray((java.util.Collection<?>) item.getValue());
		        \t\treturn %4$s;
		        \t}

		        \tpublic void add%3$s(%2$s %5$s)
		        \t{
		        \t\tthis.addItem(new Item("%1$s", (Object) %5$s));
		        \t}""", key, type, capitalizedKey, FieldGeneratorUtil.getListReader(value, "", "values", 0), camelKey);
	}

	private static String generateGetterSetter(String key, String type, String capitalizedKey, String camelKey)
	{
		String listGetter = switch (type)
		{
			case "String" -> "getStringValue()";
			case "BigDecimal", "java.math.BigDecimal" -> "getBigDecimalValue()";
			case "BigInteger", "java.math.BigInteger" -> "getBigIntegerValue()";
			case "Long" -> "getLongValue()";
			case "Boolean" -> "getBooleanValue()";
			case "Integer", "int" -> "getIntegerValue()";
			case "Double", "double" -> "getDoubleValue()";
			default -> "getValue()";
		};

		return String.format("""
		        \t// "%s"
		        \tpublic %s valueOf%s()
		        \t{
		        \t\tItem item = this.getItem("%s");
		        \t\treturn item != null ? item.%s : null;
		        \t}

		        \tpublic void add%s(%s %s)
		        \t{
		        \t\tthis.addItem("%s", %s);
		        \t}""", key, type, capitalizedKey, key, listGetter, capitalizedKey, type, camelKey, key, camelKey);
	}

	private static String generateListClass(String listPackage, String blockName, String className,
	        List<String> gettersSetters)
	{

		return String
		        .format("""
		                package %s;

		                import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
		                import com.fasterxml.jackson.annotation.JsonTypeInfo;
		                import com.fasterxml.jackson.annotation.JsonTypeName;

		                import in.org.quicko.sheet.beans.List;
		                import in.org.quicko.sheet.beans.Item;

		                @JsonTypeName("%s")
		                @JsonIgnoreProperties(ignoreUnknown = true)
		                @JsonTypeInfo(use = JsonTypeInfo.Id.NAME, include = JsonTypeInfo.As.EXISTING_PROPERTY, property = "name", visible = true)
		                public class %s extends List
		                {

		                \tprivate static final long serialVersionUID = %dL;

		                \tpublic static final String name = "%s";

		                %s
		                }
		                """,
		                listPackage, blockName, className, GeneratorUtil.generateSerialVersionUID(), blockName,
		                String.join("\n\n", gettersSetters))
		        .trim();
	}
}
