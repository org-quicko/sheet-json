import { describe, expect, it } from "vitest";
import { SettingsList, settingsListJson } from "./fixtures";

describe("defineList", () => {
	const settings = () => SettingsList.parse(settingsListJson());

	it("reads a value by its key, without regard to case, like List.getItem", () => {
		const list = SettingsList.parse({ ...settings(), items: [{ CURRENCY: "USD" }] });

		expect(SettingsList.getCurrency(settings())).toBe("INR");
		expect(SettingsList.getCurrency(list)).toBe("USD");
		expect(SettingsList.getMaxRetries(SettingsList.create())).toBeUndefined();
	});

	it("replaces the item with the same key, or adds it, and leaves the given list as it was", () => {
		const list = settings();

		const changed = SettingsList.setCurrency(list, "USD");
		const added = SettingsList.setMaxRetries(SettingsList.create(), 5);

		expect(SettingsList.getCurrency(changed)).toBe("USD");
		expect(changed.items).toHaveLength(2);
		expect(SettingsList.getMaxRetries(added)).toBe(5);
		expect(SettingsList.getCurrency(list)).toBe("INR");
	});

	it("rejects a known key with a value of the wrong type", () => {
		const json = { ...settings(), items: [{ max_retries: "three" }] };

		const result = SettingsList.schema.safeParse(json);

		expect(result.success).toBe(false);
		expect(result.error?.issues[0].path).toEqual(["items", 0, "max_retries"]);
	});

	it("accepts keys that the definition does not name", () => {
		const json = { ...settings(), items: [{ region: "south" }] };

		expect(SettingsList.schema.safeParse(json).success).toBe(true);
	});
});
