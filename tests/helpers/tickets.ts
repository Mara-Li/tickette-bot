import type { APIEmbed, APIMessage } from "discord.js";

import type { TemplateModals, Ticket } from "../../src/interface";
import { type Bot, customIds, type Member } from "./bot";
import { CONFIG, type FakeDiscord, STAFF, TICKETS } from "./discord";

export function createField(id: string, field: Partial<TemplateModals> = {}) {
	return {
		id,
		name: id,
		description: "",
		type: "short",
		required: false,
		...field,
	} as const;
}

export function addTemplate(
	discord: FakeDiscord,
	name = "Support",
	ticket: Partial<Ticket> = {}
) {
	const content = { fields: [], roles: [STAFF], threadName: "{{nickname}}", ...ticket };
	return discord.addMessage(CONFIG, {
		content: `__Template__ : ${name}`,
		attachments: [discord.addFile("ticket.json", JSON.stringify(content))],
		pinned: true,
	});
}

/** The ticket saved in the file of a template */
export function savedTicket(discord: FakeDiscord, template: APIMessage): Ticket {
	const file = discord.files.get(template.attachments[0].url);
	return JSON.parse(String(file));
}

/** Id of the button to open the ticket of a template */
export function openId(template: APIMessage) {
	return `createTicket:${template.channel_id}:${template.id}`;
}

/** The messages are the only storage: this one must stay readable by the next versions */
export function addPanel(discord: FakeDiscord, template: APIMessage, title = "Support") {
	return discord.addMessage(TICKETS, {
		flags: 1 << 15,
		components: [
			{
				type: 17,
				components: [
					{ type: 10, id: 1001, content: `## ${title}` },
					{ type: 10, id: 1002, content: "Besoin d'aide ?" },
					{
						type: 1,
						components: [
							{
								type: 2,
								custom_id: openId(template),
								label: "Créer un ticket",
								emoji: { name: "📝" },
								style: 1,
							},
						],
					},
				],
			},
		],
	});
}

/** The public message of the versions without Components V2 */
export function addLegacyPanel(
	discord: FakeDiscord,
	template: APIMessage,
	embed: Partial<APIEmbed> = {}
) {
	return discord.addMessage(TICKETS, {
		embeds: [
			{
				title: "Support",
				description: "Besoin d'aide ?",
				color: 0x2f3136,
				footer: { text: `${template.channel_id} : ${template.id}` },
				...embed,
			},
		],
		components: [
			{
				type: 1,
				components: [
					{ type: 2, custom_id: "createTicket", label: "📝 Créer un ticket", style: 1 },
				],
			},
		],
	});
}

export function addTicketType(bot: Bot, ticket: Partial<Ticket> = {}, name = "Support") {
	const template = addTemplate(bot.discord, name, ticket);
	return { template, panel: addPanel(bot.discord, template, name), id: openId(template) };
}

/** Open a ticket without field */
export async function openTicket(bot: Bot, panel: APIMessage, member: Member) {
	const result = await bot.click(customIds(panel)[0], panel, member);
	return { result, ...lastTicket(bot) };
}

export function lastTicket({ discord }: Bot) {
	const thread = [...discord.threads.values()].at(-1)!;
	const messages = discord.messagesIn(thread.id);
	const isControl = (id: string) => id.startsWith("ticket:close:");
	const control = messages.find((message) => customIds(message).some(isControl))!;
	return { thread, control, closeId: customIds(control)[0] };
}
