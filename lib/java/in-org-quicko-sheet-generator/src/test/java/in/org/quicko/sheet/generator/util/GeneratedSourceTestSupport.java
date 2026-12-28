package in.org.quicko.sheet.generator.util;

import tools.jackson.databind.JsonNode;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URL;
import java.net.URLClassLoader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import javax.tools.ToolProvider;

final class GeneratedSourceTestSupport
{

	private GeneratedSourceTestSupport()
	{
	}

	static Map<String, String> generateObjectSources(JsonNode schema, Path outputDir, String packageName) throws IOException
	{
		ObjectGeneratorUtil.generate(schema, outputDir.toString(), packageName);
		return readGeneratedSources(outputDir);
	}

	/** Compiles the Java files in a directory, and fails with the errors of the compiler. */
	static ClassLoader compile(Path sources, Path classes) throws IOException
	{
		List<String> arguments = new ArrayList<>(List.of("-proc:none", "-cp", System.getProperty("java.class.path"), "-d",
		        classes.toString()));
		try (Stream<Path> files = Files.walk(sources))
		{
			files.map(Path::toString).filter(file -> file.endsWith(".java")).forEach(arguments::add);
		}
		var errors = new ByteArrayOutputStream();
		int status = ToolProvider.getSystemJavaCompiler().run(null, null, errors, arguments.toArray(String[]::new));
		if (status != 0)
		{
			throw new AssertionError("The generated code does not compile:\n" + errors);
		}
		return new URLClassLoader(new URL[] { classes.toUri().toURL() }, GeneratedSourceTestSupport.class.getClassLoader());
	}

	static Map<String, String> readGeneratedSources(Path root) throws IOException
	{
		try (Stream<Path> files = Files.walk(root))
		{
			return files.filter(Files::isRegularFile)
			        .sorted(Comparator.comparing(path -> root.relativize(path).toString().replace('\\', '/')))
			        .collect(Collectors.toMap(path -> root.relativize(path).toString().replace('\\', '/'),
			                GeneratedSourceTestSupport::readNormalizedSource, (left, right) -> left, LinkedHashMap::new));
		}
	}

	private static String readNormalizedSource(Path path)
	{
		try
		{
			return normalizeSource(Files.readString(path));
		}
		catch (IOException exception)
		{
			throw new IllegalStateException("Failed to read generated source: " + path, exception);
		}
	}

	static String normalizeSource(String source)
	{
		return source.replace("\r\n", "\n").replace("\r", "\n").replaceAll("(?m)[ \t]+$", "")
		        .replaceAll("private static final long serialVersionUID = -?\\d+L;",
		                "private static final long serialVersionUID = <SERIAL>;")
		        .trim();
	}
}