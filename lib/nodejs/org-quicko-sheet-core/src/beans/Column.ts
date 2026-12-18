import { JSONValue } from "@org-quicko/core";
import { z } from "zod";

/** A column contains its header followed by the cells in row order. */
export const Column = z.array(JSONValue);

/** A column as a plain array of JSON values. */
export type Column = z.infer<typeof Column>;
