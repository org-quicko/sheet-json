package in.org.quicko.sheet.generator.util;

import tools.jackson.databind.JsonNode;

import java.util.ArrayList;
import java.util.List;
import java.util.stream.StreamSupport;

/**
 * Writes the Java type of a field (a table column, a list value, a key of an object or an item of an array) and the code
 * that reads it from and writes it to a JSONArray or a JSONObject.
 */
class FieldGeneratorUtil
{

	/**
	 * Gets the Java type of a field. An array is a list of the type of its items. An object that has properties has a
	 * class of its own.
	 *
	 * @param schema
	 *            The JSON Schema of the field
	 * @param objectClass
	 *            The name of the class for an object that has properties
	 * @return The Java type
	 */
	static String getType(JsonNode schema, String objectClass)
	{
		if (hasClass(schema))
		{
			return objectClass;
		}
		if (isArray(schema) && hasTypedItems(schema))
		{
			return "java.util.List<" + getType(schema.path("items"), objectClass) + ">";
		}
		return GeneratorUtil.getJavaType(schema.path("type"), schema.path("format").asText());
	}

	/**
	 * Writes the expression that reads a field which is not null.
	 *
	 * @param schema
	 *            The JSON Schema of the field
	 * @param objectClass
	 *            The name of the class for an object that has properties
	 * @param container
	 *            The expression of the JSONArray or the JSONObject that has the field
	 * @param position
	 *            The expression of the index or the key of the field
	 * @return The source code of the expression
	 */
	static String getReader(JsonNode schema, String objectClass, String container, String position)
	{
		if (hasClass(schema))
		{
			return String.format("new %s(%s.getJSONObject(%s))", objectClass, container, position);
		}
		if (isArray(schema))
		{
			return getListReader(schema, objectClass, String.format("%s.getJSONArray(%s)", container, position), 0);
		}

		String type = getType(schema, objectClass);
		String getter = switch (type)
		{
			case "String" -> "getString";
			case "java.math.BigDecimal" -> "getBigDecimal";
			case "java.math.BigInteger" -> "getBigInteger";
			case "Long" -> "getLong";
			case "Double" -> "getDouble";
			case "Boolean" -> "getBoolean";
			case "Integer" -> "getInt";
			case "java.util.Map<String, Object>" -> "getJSONObject";
			default -> "get";
		};
		String value = String.format("%s.%s(%s)", container, getter, position);
		return "getJSONObject".equals(getter) ? value + ".toMap()" : value;
	}

	/**
	 * Writes the expression that makes a list of the items of a JSONArray.
	 *
	 * @param schema
	 *            The JSON Schema of the array
	 * @param objectClass
	 *            The name of the class for items that are objects with properties
	 * @param array
	 *            The expression of the JSONArray
	 * @param depth
	 *            The number of arrays that this array is in
	 * @return The source code of the expression
	 */
	static String getListReader(JsonNode schema, String objectClass, String array, int depth)
	{
		if (!hasTypedItems(schema))
		{
			return array + ".toList()";
		}

		JsonNode items = schema.path("items");
		String index = "i" + (depth == 0 ? "" : depth);
		String item = isArray(items)
		        ? getListReader(items, objectClass, String.format("%s.getJSONArray(%s)", array, index), depth + 1)
		        : getReader(items, objectClass, array, index);
		return String.format(
		        "java.util.stream.IntStream.range(0, %s.length()).<%s>mapToObj(%s -> %s.isNull(%s) ? null : %s).toList()",
		        array, getType(items, objectClass), index, array, index, item);
	}

	/**
	 * Writes the expression that converts a value to what a JSONArray or a JSONObject stores.
	 *
	 * @param schema
	 *            The JSON Schema of the field
	 * @param variable
	 *            The name of the variable that has the value
	 * @param nullValue
	 *            The expression to store for null
	 * @return The source code of the expression
	 */
	static String getWriter(JsonNode schema, String variable, String nullValue)
	{
		if (isArray(schema))
		{
			return String.format("%s == null ? %s : new JSONArray(%s)", variable, nullValue, variable);
		}
		if ("java.util.Map<String, Object>".equals(getType(schema, "")))
		{
			return String.format("%s == null ? %s : new JSONObject(%s)", variable, nullValue, variable);
		}
		return "null".equals(nullValue) ? variable : String.format("%s == null ? %s : %s", variable, nullValue, variable);
	}

	/**
	 * Writes the getter and the setter of a field.
	 *
	 * @param schema
	 *            The JSON Schema of the field
	 * @param objectClass
	 *            The name of the class for an object that has properties
	 * @param position
	 *            The expression of the index or the key of the field
	 * @param camelCaseName
	 *            The name of the field in camelCase
	 * @param nullValue
	 *            The expression to store for null
	 * @return The source code of the methods
	 */
	static String getGetterSetter(JsonNode schema, String objectClass, String position, String camelCaseName,
	        String nullValue)
	{
		String type = getType(schema, objectClass);
		String name = GeneratorUtil.capitalize(camelCaseName);
		// The object replaces the raw one, so that a change to it is a change to the row
		String getter = hasClass(schema) ? String.format("""
		        \tpublic %1$s get%2$s()
		        \t{
		        \t\tif (this.isNull(%3$s))
		        \t\t{
		        \t\t\treturn null;
		        \t\t}
		        \t\tif (!(this.get(%3$s) instanceof %1$s))
		        \t\t{
		        \t\t\tthis.put(%3$s, %4$s);
		        \t\t}
		        \t\treturn (%1$s) this.get(%3$s);
		        \t}
		        """, type, name, position, getReader(schema, objectClass, "this", position)) : String.format("""
		        \tpublic %s get%s()
		        \t{
		        \t\treturn this.isNull(%s) ? null : %s;
		        \t}
		        """, type, name, position, getReader(schema, objectClass, "this", position));

		return getter + String.format("""

		        \tpublic void set%s(%s %s)
		        \t{
		        \t\tthis.put(%s, %s);
		        \t}
		        """, name, type, camelCaseName, position, getWriter(schema, camelCaseName, nullValue));
	}

	/**
	 * Writes the class of each object with properties that is in a field: the field itself, the items of an array, and
	 * the objects in these objects.
	 *
	 * @param schema
	 *            The JSON Schema of the field
	 * @param camelCaseName
	 *            The name of the field in camelCase
	 * @return The source code of the nested classes
	 */
	static List<String> getObjectClasses(JsonNode schema, String camelCaseName)
	{
		if (isArray(schema) && hasTypedItems(schema))
		{
			return getObjectClasses(schema.path("items"), camelCaseName);
		}

		List<String> classes = new ArrayList<>();
		if (!hasClass(schema))
		{
			return classes;
		}

		String className = getObjectClass(camelCaseName);
		List<String> methods = new ArrayList<>();
		List<String> nested = new ArrayList<>();
		schema.path("properties").properties().forEach(property -> {
			String camelCaseKey = GeneratorUtil.toCamelCase(property.getKey());
			String nestedName = camelCaseName + GeneratorUtil.capitalize(camelCaseKey);
			// JSONObject removes a key when its value is null, but a required key must stay
			boolean keepsNull = isRequired(schema, property.getKey()) && isNullable(property.getValue());
			methods.add(getGetterSetter(property.getValue(), getObjectClass(nestedName),
			        "\"" + property.getKey() + "\"", camelCaseKey, keepsNull ? "JSONObject.NULL" : "null")
			        .replaceAll("(?m)^(?=.)", "\t"));
			nested.addAll(getObjectClasses(property.getValue(), nestedName));
		});

		classes.add(String.format("""
		        \tpublic static class %1$s extends JSONObject
		        \t{
		        \t\tpublic %1$s()
		        \t\t{
		        \t\t\tsuper();
		        \t\t}

		        \t\tpublic %1$s(JSONObject jsonObject)
		        \t\t{
		        \t\t\tsuper();
		        \t\t\tjsonObject.keySet().forEach(key -> this.put(key, jsonObject.get(key)));
		        \t\t}

		        %2$s
		        \t}
		        """, className, String.join("\n", methods).stripTrailing()));
		classes.addAll(nested);
		return classes;
	}

	/**
	 * Gets the name of the class for an object that has properties. The suffix keeps the name different from the names of
	 * Java classes, for example for a column with the name "string".
	 */
	static String getObjectClass(String camelCaseName)
	{
		return GeneratorUtil.capitalize(camelCaseName) + "Object";
	}

	/** Gets the types of a field, without "null". */
	static List<String> getValueTypes(JsonNode schema)
	{
		JsonNode type = schema.path("type");
		if (!type.isArray())
		{
			return type.isTextual() && !"null".equals(type.asText()) ? List.of(type.asText()) : List.of();
		}
		return StreamSupport.stream(type.spliterator(), false).map(JsonNode::asText).filter(name -> !"null".equals(name))
		        .toList();
	}

	static boolean isArray(JsonNode schema)
	{
		return getValueTypes(schema).equals(List.of("array"));
	}

	private static boolean hasTypedItems(JsonNode schema)
	{
		return !getValueTypes(schema.path("items")).isEmpty();
	}

	private static boolean hasClass(JsonNode schema)
	{
		return getValueTypes(schema).equals(List.of("object")) && !schema.path("properties").isEmpty();
	}

	private static boolean isNullable(JsonNode schema)
	{
		return StreamSupport.stream(schema.path("type").spliterator(), false).anyMatch(name -> "null".equals(name.asText()));
	}

	private static boolean isRequired(JsonNode schema, String key)
	{
		return StreamSupport.stream(schema.path("required").spliterator(), false).anyMatch(name -> key.equals(name.asText()));
	}
}
