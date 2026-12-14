import { z } from 'zod';

export function defineNamedEntities<T extends { name: string }>(
  baseSchema: z.ZodType<T>,
  schemas: Record<string, z.ZodType<T>>,
) {
  const schemasByName = new Map(
    Object.entries(schemas).map(([name, schema]) => [name.toLowerCase(), schema]),
  );

  return z.array(
    baseSchema.transform((entity, ctx) => {
      const schema = schemasByName.get(entity.name.toLowerCase());
      if (!schema) {
        return entity;
      }

      const result = schema.safeParse(entity, { reportInput: true });
      if (result.success) {
        return result.data;
      }

      // reportInput retains the input required when forwarding issues to the outer schema.
      ctx.issues.push(...(result.error.issues as z.core.$ZodRawIssue[]));
      return z.NEVER;
    }),
  );
}
