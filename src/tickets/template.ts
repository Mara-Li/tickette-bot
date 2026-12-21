/**
 * @module tickets/template
 * @desc Read and save the template of a ticket.
 * There is no database: the template is a JSON file attached to a message of the bot.
 */
import {
	type CommandInteraction,
	type GuildBasedChannel,
	type Message,
	type TextBasedChannel,
	TextChannel,
} from "discord.js";

import type { ParseLink, Ticket } from "../interface";
import { ln } from "../locales";

const TEMPLATE_FILE = "ticket.json";
const TEMPLATE_PREFIX = "__Template__ : ";

/** The name of the ticket is only kept in the content of the template message */
export function templateContent(name = "") {
	return `${TEMPLATE_PREFIX}${name}`;
}

export function templateName(message: Message) {
	return message.content.replace(TEMPLATE_PREFIX, "");
}

export function createFile(template: Ticket) {
	const cloneTemplate = JSON.parse(JSON.stringify(template));
	delete cloneTemplate.channel;
	delete cloneTemplate.name;
	delete cloneTemplate.description;
	return [
		{
			attachment: Buffer.from(JSON.stringify(cloneTemplate, null, 2)),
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

async function fetchMessage(
	messageID: string,
	interaction: CommandInteraction,
	channelID: string | undefined
) {
	await interaction.guild?.channels.fetch();
	if (!channelID)
		return {
			channel: undefined,
			message: undefined,
		};
	let channel: GuildBasedChannel | null | undefined | TextBasedChannel =
		(await interaction.guild?.channels.fetch(channelID)) as TextChannel;
	//force fetch message cache
	if (!channel) channel = interaction.channel;
	// noinspection SuspiciousTypeOfGuard
	if (!channel || !(channel instanceof TextChannel)) {
		return {
			channel: undefined,
			message: undefined,
		};
	}
	await channel.messages.fetch();
	try {
		const message = await channel.messages.fetch(messageID);
		if (!message) {
			return {
				channel,
				message: undefined,
			};
		}
		return {
			message,
			channel,
		};
	} catch (error) {
		return {
			channel,
			message: undefined,
		};
	}
}

export async function parseLinkFromDiscord(
	link: string,
	interaction: CommandInteraction
): Promise<ParseLink> {
	const regex = /https:\/\/(.*)discord.com\/channels\/(\d+)\/(\d+)\/(\d+)/;
	const match = regex.exec(link);
	if (!match) {
		return {
			guild: interaction.guild?.id as string,
			channel: interaction.channel as TextChannel,
			message: (await fetchMessage(link, interaction, interaction.channel?.id)).message,
		} as ParseLink;
	}
	//force fetch cache
	const { message, channel } = await fetchMessage(match[4], interaction, match[3]);
	const ul = ln(interaction.locale);
	if (!message) {
		await interaction.reply({
			content: ul("error.channel"),
		});
		return {
			guild: match[2],
		};
	}
	return {
		guild: match[2],
		channel,
		message,
	};
}

export async function downloadJSONTemplate(
	messageID: string,
	interaction: CommandInteraction
) {
	//search the message
	const { message } = await parseLinkFromDiscord(messageID, interaction);
	const ul = ln(interaction.locale);
	if (!message) {
		await interaction.reply({
			content: ul("error.channel"),
		});
		return;
	}
	const ticket = await readTicket(message);
	if (!ticket) {
		await interaction.reply({
			content: ul("error.attachment"),
		});
		return;
	}
	return { ticket, message };
}
