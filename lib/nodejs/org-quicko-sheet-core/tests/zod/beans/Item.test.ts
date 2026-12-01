import { describe, expect, it } from "vitest";
import { SettingsItem, settingsListJson, settingsListSchema } from "../fixtures";

describe("defineItem", () => {
	const settings = () => settingsListSchema.parse(settingsListJson());

	it("reads a value by its key, without regard to case, like a generated list class", () => {
		const list = { ...settings(), items: [{ CURRENCY: "USD" }] };

		expect(SettingsItem.valueOfCurrency(settings())).toBe("INR");
		expect(SettingsItem.valueOfCurrency(list)).toBe("USD");
		expect(SettingsItem.valueOfMaxRetries({ ...settings(), items: [] })).toBeUndefined();
	});

	it("adds an item and leaves the given list as it was", () => {
		const list = { ...settings(), items: [] };

		const added = SettingsItem.addMaxRetries(list, 5);

		expect(SettingsItem.valueOfMaxRetries(added)).toBe(5);
		expect(list.items).toEqual([]);
	});

	it("has a schema that rejects a value of the wrong type", () => {
		expect(SettingsItem.schema.safeParse({ max_retries: "three" }).success).toBe(false);
	});

	it("has a schema that rejects a key the list does not define, like a generated list class", () => {
		expect(SettingsItem.schema.safeParse({ region: "south" }).success).toBe(false);
	});
});
