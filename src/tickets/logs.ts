/**
 * @module tickets/logs
 * @desc Follow the tickets in a dedicated channel
 */
import * as Djs from "discord.js";

import type { Ticket } from "../interface";
import { isTextChannel } from "../utils/channel";

const MAX_TRANSCRIPT = 5000;

/** The logs are optional: they must never prevent a ticket from being opened or closed */
export async function sendLog(
	guild: Djs.Guild,
	ticket: Ticket | undefined,
	message: Djs.MessageCreateOptions
) {
	if (!ticket?.logs) return;
	try {
		const channel = guild.channels.cache.get(ticket.logs);
		if (!isTextChannel(channel)) throw new Error(`Unknown log channel ${ticket.logs}`);
		await channel.send({ ...message, allowedMentions: { parse: [] } });
	} catch (error) {
		console.error(error);
	}
}

/** Without this intent, Discord hides the content of the messages of the members */
export function canReadMessages({ application }: Djs.Client<true>) {
	return application.flags.any([
		Djs.ApplicationFlags.GatewayMessageContent,
		Djs.ApplicationFlags.GatewayMessageContentLimited,
	]);
}

/** A copy of the messages of a ticket, as a text file */
export async function transcript(
	thread: Djs.AnyThreadChannel
): Promise<Djs.AttachmentPayload[]> {
	const lines: string[] = [];
	let before: string | undefined;
	while (lines.length < MAX_TRANSCRIPT) {
		// From the newest to the oldest
		const messages = await thread.messages.fetch({ limit: 100, before, cache: false });
		for (const message of messages.values()) {
			const text = messageText(message);
			if (text) lines.push(text);
		}
		before = messages.lastKey();
		if (messages.size < 100) break;
	}
	if (!lines.length) return [];
	const content = [thread.name, ...lines.reverse()].join("\n\n");
	return [{ attachment: Buffer.from(content), name: `ticket-${thread.id}.txt` }];
}

function messageText(message: Djs.Message) {
	const content = [
		message.cleanContent,
		...message.embeds.flatMap((embed) => [
			embed.title,
			embed.description,
			...embed.fields.map(({ name, value }) => `${name}: ${value}`),
		]),
		...message.attachments.map(({ name, url }) => `[${name}] ${url}`),
	].filter(Boolean);
	if (message.system || !content.length) return;
	const date = message.createdAt.toISOString().slice(0, 16).replace("T", " ");
	return `[${date} UTC] ${message.author.username}\n${content.join("\n")}`;
}
