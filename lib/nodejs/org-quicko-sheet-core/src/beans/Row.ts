import { JSONValue } from "@org-quicko/core";
import { z } from "zod";

/** Accepts one row of a table. The cell at an index belongs to the header at the same index. */
export const Row = z.array(JSONValue);

export type Row = z.infer<typeof Row>;
