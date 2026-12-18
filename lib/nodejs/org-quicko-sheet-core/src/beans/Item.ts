import { JSONValue } from "@org-quicko/core";
import { z } from "zod";

/** Accepts one named value of a list, as an object with the key and the value: `{ "currency": "INR" }`. */
export const Item = z.record(z.string(), JSONValue);

export type Item = z.infer<typeof Item>;
