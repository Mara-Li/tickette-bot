import type { GuildMember } from "discord.js";
import type { Answer } from "./form";

/** Variables always available, in the thread name and the welcome message */
const DEFAULT_VARIABLES = {
	nickname: (member: GuildMember) => member.user.displayName,
	username: (member: GuildMember) => member.user.username,
	display: (member: GuildMember) => member.displayName,
	// biome-ignore lint/style/useNamingConvention: name of the variable for the users
	user_id: (member: GuildMember) => member.id,
	date: () => new Date().toLocaleDateString("fr-FR"),
	time: () =>
		new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
};

const VARIABLE = /{{([^{}]*)}}/g;

/**
 * Replace the variables of a text.
 * "name" writes the answers as plain text, "display" with the mentions
 */
export function render(
	text: string,
	member: GuildMember,
	answers: Answer[],
	format: "name" | "display"
) {
	return text.replace(VARIABLE, (match, variable: string) => {
		const id = variable.toLowerCase();
		const answer = answers.find(({ field }) => field.id.toLowerCase() === id);
		if (answer) return answer[format];
		if (!Object.hasOwn(DEFAULT_VARIABLES, id)) return match;
		return DEFAULT_VARIABLES[id as keyof typeof DEFAULT_VARIABLES](member);
	});
}

/** Variables that would be left as is, because nothing defines them */
export function unknownVariables(text: string, fieldIds: string[]) {
	const known = new Set([...Object.keys(DEFAULT_VARIABLES), ...fieldIds].map(lower));
	return [...text.matchAll(VARIABLE)]
		.filter(([, name]) => !known.has(lower(name)))
		.map(([variable]) => variable);
}

function lower(text: string) {
	return text.toLowerCase();
}
