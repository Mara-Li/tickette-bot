/**
 * @module tickets/template
 * @desc Read and save the template of a ticket.
 * There is no database: the template is a JSON file attached to a message of the bot.
 */
import type { Message } from "discord.js";

import type { Ticket } from "../interface";

const TEMPLATE_FILE = "ticket.json";
const TEMPLATE_PREFIX = "__Template__ : ";

/** The name of the ticket is only kept in the content of the template message */
export function templateContent(name: string) {
	return `${TEMPLATE_PREFIX}${name}`;
}

export function templateName(message: Message) {
	return message.content.replace(TEMPLATE_PREFIX, "");
}

export function createFile(template: Ticket) {
	return [
		{
			attachment: Buffer.from(JSON.stringify(template, null, 2)),
			name: TEMPLATE_FILE,
		},
	];
}

/** Only the bot's own messages can be trusted, and edited, as templates */
export function isTemplate(message: Message) {
	return (
		message.author.id === message.client.user.id &&
		message.attachments.first()?.name === TEMPLATE_FILE
	);
}

/** Read the ticket saved in a template message, if there is one */
export async function readTicket(message: Message): Promise<Ticket | undefined> {
	const attachment = message.attachments.first();
	if (!attachment) return;
	const response = await fetch(attachment.url);
	return (await response.json()) as Ticket;
}
