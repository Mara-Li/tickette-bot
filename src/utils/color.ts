import { Colors } from "discord.js";

/** Accept a color name, an hexadecimal value, or an rgb value as (1, 2, 3) or [1, 2, 3] */
export function parseColor(input: string): number | undefined {
	const value = input.trim();
	const name = Object.entries(Colors).find(
		([name]) => name.toLowerCase() === value.toLowerCase()
	);
	if (name) return name[1];

	const hex = /^(?:#|0x)?([\da-f]{3}|[\da-f]{6})$/i.exec(value)?.[1];
	if (hex) return Number.parseInt(hex.length === 3 ? hex.replace(/./g, "$&$&") : hex, 16);

	const rgb = /^(?:rgb)?\s*[([]\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*[)\]]$/i.exec(value);
	if (!rgb) return;
	const [red, green, blue] = rgb.slice(1).map(Number);
	if (Math.max(red, green, blue) > 255) return;
	return red * 0x10000 + green * 0x100 + blue;
}

export function formatColor(color: number) {
	return `#${color.toString(16).padStart(6, "0").toUpperCase()}`;
}
