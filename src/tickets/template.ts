/**
 * @module tickets/template
 * @desc Read and save the template of a ticket.
 * There is no database: the template is a JSON file attached to a message of the bot.
 */
import {
	DiscordAPIError,
	type Guild,
	type Message,
	RESTJSONErrorCodes,
} from "discord.js";

import type { Ticket } from "../interface";
import { isTextChannel } from "../utils/channel";

/** Where the template of a ticket is saved */
export interface TemplateRef {
	channelId: string;
	messageId: string;
}

export function formatRef({ channelId, messageId }: TemplateRef) {
	return `${channelId}:${messageId}`;
}

export function parseRef(text = ""): TemplateRef | undefined {
	const [, channelId, messageId] = /^(\d+):(\d+)$/.exec(text) ?? [];
	return channelId ? { channelId, messageId } : undefined;
}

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

/** The template message, or undefined if it was deleted */
export async function fetchTemplate(
	{ channelId, messageId }: TemplateRef,
	guild: Guild
): Promise<Message<true> | undefined> {
	const channel = guild.channels.cache.get(channelId);
	if (!isTextChannel(channel)) return;
	try {
		// Never from the cache: the url of the file expires
		const message = await channel.messages.fetch({ message: messageId, force: true });
		return isTemplate(message) ? message : undefined;
	} catch (error) {
		if (
			error instanceof DiscordAPIError &&
			error.code === RESTJSONErrorCodes.UnknownMessage
		)
			return;
		throw error;
	}
}

/** The ticket and its name, or undefined if the template was deleted */
export async function fetchTicket(ref: TemplateRef, guild: Guild) {
	const message = await fetchTemplate(ref, guild);
	const ticket = message && (await readTicket(message));
	return ticket && { ticket, name: templateName(message) };
}

export type SavedTicket = NonNullable<Awaited<ReturnType<typeof fetchTicket>>>;
