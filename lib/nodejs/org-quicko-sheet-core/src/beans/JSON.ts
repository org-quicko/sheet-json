import { z } from "zod";

/**
 * Schema of a JSON value: a string, a number, a boolean, `null`, an array of JSON values, or an
 * object with JSON values. It is `z.json()` from zod. A cell of a table is a JSON value.
 */
export const JSONValue = z.json();

/** A JSON value: a string, a number, a boolean, `null`, an array or an object. */
export type JSONValue = z.infer<typeof JSONValue>;

/** Schema of a JSON object. A key can be `undefined`, as an optional key is. */
export const JSONObject = z.record(z.string(), JSONValue.optional());

/** An object with JSON values. */
export type JSONObject = z.infer<typeof JSONObject>;

/** Schema of an array of JSON values. */
export const JSONArray = z.array(JSONValue);

/** An array of JSON values. */
export type JSONArray = z.infer<typeof JSONArray>;
