import { describe, expect, test } from "vitest";

import en from "../src/locales/language/en.json";
import fr from "../src/locales/language/fr.json";
import { parseRef } from "../src/tickets/template";
import { unknownVariables } from "../src/tickets/variables";
import { formatColor, parseColor } from "../src/utils/color";

describe("colors", () => {
	test.each([
		["#FF5733", 0xff5733],
		["ff5733", 0xff5733],
		["0xFF5733", 0xff5733],
		["#f53", 0xff5533],
		["(255, 87, 51)", 0xff5733],
		["rgb(255,87,51)", 0xff5733],
		["[0, 0, 0]", 0],
		[" red ", 0xed4245],
	])("reads %s", (input, color) => {
		expect(parseColor(input)).toBe(color);
	});

	test.each(["", "beige", "#ff", "(256, 0, 0)", "(1, 2)"])("refuses %j", (input) => {
		expect(parseColor(input)).toBeUndefined();
	});

	test("writes a color that can be read again", () => {
		expect(formatColor(0xab)).toBe("#0000AB");
		expect(parseColor(formatColor(0xab))).toBe(0xab);
	});
});

test("finds the variables without field, whatever their case", () => {
	const text = "{{Type}} {{NICKNAME}} {{nope}} {single}";
	expect(unknownVariables(text, ["type"])).toEqual(["{{nope}}"]);
});

test("reads the place of a template", () => {
	expect(parseRef("12:34")).toEqual({ channelId: "12", messageId: "34" });
	for (const text of [undefined, "", "12", "12:34:56", "menu"])
		expect(parseRef(text)).toBeUndefined();
});

describe("translations", () => {
	function texts(translation: object, prefix = ""): [string, string][] {
		return Object.entries(translation).flatMap(([key, value]) =>
			typeof value === "string"
				? [[prefix + key, value] as [string, string]]
				: texts(value, `${prefix}${key}.`)
		);
	}
	const english = new Map(texts(en));
	const french = new Map(texts(fr));

	test("have the same keys", () => {
		expect([...french.keys()].sort()).toEqual([...english.keys()].sort());
	});

	test("use the same variables", () => {
		const variables = (text = "") =>
			(text.match(/{{.*?}}/g) ?? [])
				.map((variable) => variable.replace("- ", "-"))
				.sort();
		for (const [key, text] of english)
			expect(variables(french.get(key)), key).toEqual(variables(text));
	});

	test("have help texts short enough for a modal", () => {
		for (const [key, text] of [...english, ...french])
			if (key.endsWith(".help")) expect(text.length, key).toBeLessThanOrEqual(100);
	});
});
