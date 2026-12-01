import type { ListJson } from "../list";
import type { SheetJson } from "../sheet";
import type { TableJson } from "../table";
import { MethodName, isSameName } from "./name";

type ChildJson<D> = D extends { entity: "table" } ? TableJson : D extends { entity: "list" } ? ListJson : D extends { entity: "sheet" } ? SheetJson : never;

/**
 * Utils for the children of a sheet or workbook: a getter and a setter for each child.
 * A getter returns `null` when the child is missing. A setter replaces the child
 * with the same name, or adds it, and returns a new parent. Names match without regard to case.
 */
export type ChildUtils<P, D extends { readonly entity: string; readonly name: string }> = {
	[Child in D as `get${MethodName<Child["name"]>}`]: (parent: P) => ChildJson<Child> | null;
} & {
	[Child in D as `set${MethodName<Child["name"]>}`]: <T extends P>(parent: T, child: ChildJson<Child>) => T;
};

type NamedJson = { name: string };

type ParentJson = { [childrenKey: string]: unknown };

/**
 * Creates the child utils of a sheet or workbook.
 * @param childrenKey - The key that holds the children: `blocks` or `sheets`
 * @param childNames - The names of the defined children
 * @param methodNames - The util name part of each child, from `toMethodNames`
 */
export const createChildUtils = (childrenKey: "blocks" | "sheets", childNames: string[], methodNames: string[]): Record<string, unknown> => {
	const childUtils: Record<string, unknown> = {};
	methodNames.forEach((methodName, index) => {
		const getChildren = (parent: ParentJson) => parent[childrenKey] as NamedJson[];
		const findChildIndex = (parent: ParentJson) => getChildren(parent).findIndex((child) => isSameName(child.name, childNames[index]));

		childUtils[`get${methodName}`] = (parent: ParentJson) => getChildren(parent)[findChildIndex(parent)] ?? null;
		childUtils[`set${methodName}`] = (parent: ParentJson, child: NamedJson) => {
			const childIndex = findChildIndex(parent);
			const children = getChildren(parent);
			return { ...parent, [childrenKey]: childIndex === -1 ? [...children, child] : children.map((current, i) => (i === childIndex ? child : current)) };
		};
	});
	return childUtils;
};
