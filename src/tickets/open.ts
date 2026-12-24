/**
 * @module tickets/open
 * @desc Open a ticket: the form, then the private thread
 */
import * as Djs from "discord.js";

import type { Ticket } from "../interface";
import { ln } from "../locales";
import { isTextChannel } from "../utils/channel";
import { type Answer, readAnswers, TICKET_FORM, ticketForm } from "./form";
import { sendLog } from "./logs";
import { OPEN_TICKET, selectedRef } from "./panel";
import { closeId, openTickets, refreshTickets, registerTicket } from "./registry";
import { fetchTicket, parseRef, type SavedTicket, type TemplateRef } from "./template";
import { render } from "./variables";

export const EMBED_COLOR = 0x2f3136;

const MAX_THREAD_NAME = 100;
const MAX_EMBED_FIELD_VALUE = 1024;
const MAX_EMBED_DESCRIPTION = 4096;

type OpenInteraction =
	Djs.ButtonInteraction<"cached"> | Djs.StringSelectMenuInteraction<"cached">;

/** Tickets being created, to ignore a double click */
const creating = new Set<string>();

export function isOpen(interaction: Djs.BaseInteraction): interaction is OpenInteraction {
	return (
		(interaction.isButton() || interaction.isStringSelectMenu()) &&
		interaction.inCachedGuild() &&
		interaction.customId.split(":")[0] === OPEN_TICKET
	);
}

export function isForm(
	interaction: Djs.BaseInteraction
): interaction is Djs.ModalSubmitInteraction<"cached"> {
	return (
		interaction.isModalSubmit() &&
		interaction.inCachedGuild() &&
		interaction.customId.startsWith(`${TICKET_FORM}:`)
	);
}

export async function handleOpen(interaction: OpenInteraction) {
	// The choice of the menu was only cleared
	if (interaction.isStringSelectMenu() && !interaction.values.length) {
		await interaction.deferUpdate();
		return;
	}
	const { guild, user } = interaction;
	const ul = ln(interaction.locale);
	const ref = selectedRef(interaction);
	const saved = ref && (await fetchTicket(ref, guild));
	if (!saved) {
		await interaction.reply({
			content: ul("error.template"),
			flags: Djs.MessageFlags.Ephemeral,
		});
		return;
	}
	// Checked again on creation, but this avoids filling the form for nothing
	const error = limitError(
		ul,
		saved.ticket,
		openTickets(guild, { opener: user.id, ref })
	);
	if (error)
		await interaction.reply({ content: error, flags: Djs.MessageFlags.Ephemeral });
	else if (saved.ticket.fields.length)
		await interaction.showModal(ticketForm(ul, saved.ticket, ref));
	else {
		await interaction.deferReply({ flags: Djs.MessageFlags.Ephemeral });
		await createTicket(interaction, ref, saved, []);
	}
}

export async function handleForm(interaction: Djs.ModalSubmitInteraction<"cached">) {
	await interaction.deferReply({ flags: Djs.MessageFlags.Ephemeral });
	const ref = parseRef(interaction.customId.slice(TICKET_FORM.length + 1));
	const saved = ref && (await fetchTicket(ref, interaction.guild));
	if (!saved) {
		await interaction.editReply(ln(interaction.locale)("error.template"));
		return;
	}
	await createTicket(interaction, ref, saved, readAnswers(interaction, saved.ticket));
}

function limitError(
	ul: ReturnType<typeof ln>,
	{ maxOpen }: Ticket,
	threads: Djs.AnyThreadChannel[]
) {
	if (!maxOpen || threads.length < maxOpen) return;
	return ul("error.limit", {
		max: maxOpen,
		threads: threads.slice(0, 10).join(" "),
	});
}

/** The reply must already be deferred */
async function createTicket(
	interaction: OpenInteraction | Djs.ModalSubmitInteraction<"cached">,
	ref: TemplateRef,
	saved: SavedTicket,
	answers: Answer[]
) {
	const ul = ln(interaction.locale);
	const { guild, user } = interaction;
	const opened = { opener: user.id, ref };
	const key = closeId(opened);
	if (creating.has(key)) {
		await interaction.editReply(ul("error.pending"));
		return;
	}
	creating.add(key);
	try {
		if (saved.ticket.maxOpen) await refreshTickets(guild);
		const error = limitError(ul, saved.ticket, openTickets(guild, opened));
		if (error) {
			await interaction.editReply(error);
			return;
		}
		const thread = await createThread(interaction, saved.ticket, answers);
		try {
			await startThread(interaction, thread, ref, saved.ticket, answers);
		} catch (error) {
			// Without its member or its close button, the ticket is useless
			await thread.delete().catch(console.error);
			throw error;
		}
		registerTicket(thread.id, opened);
		await interaction.editReply(ul("created", { thread: thread.toString() }));
		await fillThread(interaction, thread, saved, answers);
	} finally {
		creating.delete(key);
	}
}

async function createThread(
	{ channel, member, guild }: OpenInteraction | Djs.ModalSubmitInteraction<"cached">,
	ticket: Ticket,
	answers: Answer[]
) {
	if (!isTextChannel(channel)) throw new Error("A ticket needs a text channel");
	const name = render(ticket.threadName, member, answers, "name")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, MAX_THREAD_NAME);
	return await channel.threads.create({
		name: name || "Ticket",
		reason: ln(guild.preferredLocale)("reason", { nickname: member.user.username }),
		type: Djs.ChannelType.PrivateThread,
		invitable: false,
	});
}

/** Everything needed to use the ticket: its members, and the button to close it */
async function startThread(
	{ guild, member, user }: OpenInteraction | Djs.ModalSubmitInteraction<"cached">,
	thread: Djs.AnyThreadChannel,
	ref: TemplateRef,
	ticket: Ticket,
	answers: Answer[]
) {
	const ul = ln(guild.preferredLocale);
	await thread.members.add(user.id);
	await sendRoleMentions(thread, ticket.roles, !!ticket.ping);

	// Empty if it only contains the variable of an optional field
	const custom = render(ticket.welcome ?? "", member, answers, "display").trim();
	const welcome = custom || ul("ticket.welcome", { user: user.toString() });
	await thread.send({
		embeds: [
			new Djs.EmbedBuilder()
				.setDescription(welcome.slice(0, MAX_EMBED_DESCRIPTION))
				.setColor(EMBED_COLOR),
		],
		components: [
			new Djs.ActionRowBuilder<Djs.ButtonBuilder>().addComponents(
				new Djs.ButtonBuilder()
					.setCustomId(closeId({ opener: user.id, ref }))
					.setLabel(ul("ticket.close"))
					.setEmoji("🔒")
					.setStyle(Djs.ButtonStyle.Secondary)
			),
		],
	});
}

async function fillThread(
	{
		guild,
		user,
		attachmentSizeLimit,
	}: OpenInteraction | Djs.ModalSubmitInteraction<"cached">,
	thread: Djs.AnyThreadChannel,
	{ ticket, name }: SavedTicket,
	answers: Answer[]
) {
	const ul = ln(guild.preferredLocale);
	for (const embed of answerEmbeds(ul, user, answers))
		await thread.send({ embeds: [embed] });
	await sendFiles(ul, thread, answers, attachmentSizeLimit);

	await sendLog(guild, ticket, {
		embeds: [
			new Djs.EmbedBuilder()
				.setTitle(`📝 ${ul("logs.opened")}`)
				.setColor(Djs.Colors.Green)
				.addFields(
					{ name: ul("logs.type"), value: name || "—", inline: true },
					{ name: ul("logs.opener"), value: user.toString(), inline: true },
					{ name: ul("logs.thread"), value: thread.toString(), inline: true }
				)
				.setTimestamp(),
		],
	});
}

/** Mentioning the roles adds their members to the thread */
async function sendRoleMentions(
	thread: Djs.AnyThreadChannel,
	roleIds: string[],
	ping: boolean
) {
	const content = roleIds.map((role) => `<@&${role}>`).join(" ");
	if (!content) return;
	if (ping) {
		await thread.send({ content });
		return;
	}
	// An edited message doesn't notify anyone
	const message = await thread.send({ content: "_ _" });
	await message.edit({ content });
	await message.delete();
}

/**
 * The first embed is the summary of the answers. An answer too long for an embed field
 * gets its own embed, to be sent in its own message (6000 characters max per message).
 */
function answerEmbeds(ul: ReturnType<typeof ln>, user: Djs.User, answers: Answer[]) {
	const filled = answers.filter(({ display }) => display);
	if (!filled.length) return [];
	const isLong = ({ display }: Answer) => display.length > MAX_EMBED_FIELD_VALUE;
	const summary = new Djs.EmbedBuilder()
		.setTitle(ul("modal.ticket"))
		.setDescription(ul("modal.description", { user: user.displayName }))
		.setAuthor({ name: user.username, iconURL: user.displayAvatarURL() })
		.setColor(EMBED_COLOR)
		.setTimestamp()
		.addFields(
			filled
				.filter((answer) => !isLong(answer))
				.map(({ field, display }) => ({
					name: field.name,
					value: display,
					inline: true,
				}))
		);
	const longAnswers = filled
		.filter(isLong)
		.map(({ field, display }) =>
			new Djs.EmbedBuilder()
				.setTitle(field.name)
				.setDescription(display)
				.setColor(EMBED_COLOR)
		);
	return [summary, ...longAnswers];
}

/** The files of a form are temporary: they are sent again in the ticket */
async function sendFiles(
	ul: ReturnType<typeof ln>,
	thread: Djs.AnyThreadChannel,
	answers: Answer[],
	sizeLimit: number
) {
	for (const file of answers.flatMap(({ files }) => files)) {
		try {
			if (file.size > sizeLimit) throw new Error(`${file.name} is too big`);
			const response = await fetch(file.url);
			if (!response.ok) throw new Error(`Unable to download ${file.name}`);
			const attachment = Buffer.from(await response.arrayBuffer());
			await thread.send({ files: [{ attachment, name: file.name }] });
		} catch (error) {
			console.error(error);
			await thread.send({
				content: `⚠️ ${ul("ticket.fileError", { name: file.name })}`,
				allowedMentions: { parse: [] },
			});
		}
	}
}
