/**
 * @module tickets/close
 * @desc Close a ticket, by locking and archiving its thread, or open it again
 */
import * as Djs from "discord.js";

import { ln } from "../locales";
import { canReadMessages, sendLog, transcript } from "./logs";
import { CLOSE_TICKET, parseCloseId } from "./registry";
import { fetchTicket, formatRef, parseRef, type TemplateRef } from "./template";

const REOPEN_TICKET = "ticket:reopen";
const MAX_REASON = 1000;

type CloseInteraction =
	Djs.ButtonInteraction<"cached"> | Djs.ModalSubmitInteraction<"cached">;

/** Threads being closed or reopened, to ignore a second request */
const pending = new Set<string>();

export function isClose(
	interaction: Djs.BaseInteraction
): interaction is CloseInteraction {
	return (
		(interaction.isButton() || interaction.isModalSubmit()) &&
		interaction.inCachedGuild() &&
		interaction.customId.startsWith(`${CLOSE_TICKET}:`)
	);
}

export function isReopen(
	interaction: Djs.BaseInteraction
): interaction is Djs.ButtonInteraction<"cached"> {
	return (
		interaction.isButton() &&
		interaction.inCachedGuild() &&
		interaction.customId.startsWith(`${REOPEN_TICKET}:`)
	);
}

/** The roles of the ticket, and the moderators of its thread */
async function isStaff(
	{ member, guild }: CloseInteraction,
	thread: Djs.AnyThreadChannel,
	ref: TemplateRef
) {
	// Not the permissions of the interaction: they are the ones of the logs, from their button
	if (thread.permissionsFor(member)?.has(Djs.PermissionFlagsBits.ManageThreads))
		return true;
	const saved = await fetchTicket(ref, guild);
	return !!saved?.ticket.roles.some((role) => member.roles.cache.has(role));
}

async function refuse(interaction: CloseInteraction, content: string) {
	await interaction.reply({ content, flags: Djs.MessageFlags.Ephemeral });
}

export async function handleClose(interaction: CloseInteraction) {
	const ul = ln(interaction.locale);
	const opened = parseCloseId(interaction.customId);
	// An archived thread may not be in the cache
	const { guild, channelId } = interaction;
	const thread =
		interaction.channel ?? (channelId ? await fetchThread(guild, channelId) : undefined);
	if (!opened || !thread?.isThread()) return;
	// Discord also archives the inactive threads: only the lock means that a ticket is closed
	if (thread.locked || pending.has(thread.id))
		return await refuse(interaction, ul("ticket.alreadyClosed"));

	if (interaction.isButton()) {
		const canClose =
			interaction.user.id === opened.opener ||
			(await isStaff(interaction, thread, opened.ref));
		if (!canClose) return await refuse(interaction, ul("ticket.notAllowed"));
		await interaction.showModal(
			new Djs.ModalBuilder()
				.setCustomId(interaction.customId)
				.setTitle(ul("ticket.closeTitle"))
				.addLabelComponents((label) =>
					label
						.setLabel(ul("ticket.reason"))
						.setTextInputComponent((input) =>
							input
								.setCustomId("reason")
								.setStyle(Djs.TextInputStyle.Paragraph)
								.setMaxLength(MAX_REASON)
								.setRequired(false)
						)
				)
		);
		return;
	}

	pending.add(thread.id);
	try {
		await interaction.deferUpdate();
		await closeTicket(interaction, thread, opened.opener, opened.ref);
	} finally {
		pending.delete(thread.id);
	}
}

async function closeTicket(
	interaction: Djs.ModalSubmitInteraction<"cached">,
	thread: Djs.AnyThreadChannel,
	opener: string,
	ref: TemplateRef
) {
	const { guild, user, client } = interaction;
	const ul = ln(guild.preferredLocale);
	const reason = interaction.fields.getTextInputValue("reason").trim();
	const components = [
		new Djs.ActionRowBuilder<Djs.ButtonBuilder>().addComponents(
			new Djs.ButtonBuilder()
				.setCustomId(`${REOPEN_TICKET}:${thread.id}:${formatRef(ref)}`)
				.setLabel(ul("ticket.reopen"))
				.setEmoji("🔓")
				.setStyle(Djs.ButtonStyle.Secondary)
		),
	];

	const closed = new Djs.EmbedBuilder()
		.setDescription(`🔒 ${ul("ticket.closed", { user: user.toString() })}`)
		.setColor(Djs.Colors.Red)
		.setTimestamp();
	if (reason) closed.addFields({ name: ul("ticket.reason"), value: reason });
	await thread.send({ embeds: [closed], components });

	// A deleted template must not prevent from closing its tickets
	const saved = await fetchTicket(ref, guild).catch((error) => console.error(error));
	if (saved?.ticket.logs) {
		const log = new Djs.EmbedBuilder()
			.setTitle(`🔒 ${ul("logs.closed")}`)
			.setColor(Djs.Colors.Red)
			.addFields(
				{ name: ul("logs.type"), value: saved.name || "—", inline: true },
				{ name: ul("logs.opener"), value: `<@${opener}>`, inline: true },
				{ name: ul("logs.closer"), value: user.toString(), inline: true },
				{ name: ul("logs.thread"), value: `${thread} (${thread.name})` }
			)
			.setTimestamp();
		if (reason) log.addFields({ name: ul("ticket.reason"), value: reason });
		const files =
			saved.ticket.transcript && canReadMessages(client)
				? await transcript(thread).catch((error) => {
						console.error(error);
						return [];
					})
				: [];
		await sendLog(guild, saved.ticket, { embeds: [log], components, files });
	}

	// Only the moderators can write again in a locked thread
	await setClosed(thread, true);
}

async function setClosed(thread: Djs.AnyThreadChannel, closed: boolean) {
	const canLock = thread
		.permissionsFor(thread.client.user)
		?.has(Djs.PermissionFlagsBits.ManageThreads);
	await thread.edit(
		canLock ? { archived: closed, locked: closed } : { archived: closed }
	);
}

export async function handleReopen(interaction: Djs.ButtonInteraction<"cached">) {
	const ul = ln(interaction.locale);
	const [, threadId, text] =
		/^ticket:reopen:(\d+):(.+)$/.exec(interaction.customId) ?? [];
	const ref = parseRef(text);
	if (!ref) return;
	const thread = await fetchThread(interaction.guild, threadId);
	if (!thread) return await refuse(interaction, ul("ticket.deleted"));
	if (!(await isStaff(interaction, thread, ref)))
		return await refuse(interaction, ul("ticket.notAllowed"));
	if ((!thread.archived && !thread.locked) || pending.has(threadId))
		return await refuse(interaction, ul("ticket.alreadyOpen"));

	pending.add(threadId);
	try {
		await reopenTicket(interaction, thread, ref);
	} finally {
		pending.delete(threadId);
	}
}

async function reopenTicket(
	interaction: Djs.ButtonInteraction<"cached">,
	thread: Djs.AnyThreadChannel,
	ref: TemplateRef
) {
	const { guild, user } = interaction;
	await interaction.deferUpdate();
	// First: nothing can be edited in an archived thread
	await setClosed(thread, false);
	await interaction.editReply({ components: [] });

	const guildUl = ln(guild.preferredLocale);
	const embed = new Djs.EmbedBuilder().setColor(Djs.Colors.Green).setTimestamp();
	await thread.send({
		embeds: [
			Djs.EmbedBuilder.from(embed).setDescription(
				`🔓 ${guildUl("ticket.reopened", { user: user.toString() })}`
			),
		],
	});
	const saved = await fetchTicket(ref, guild).catch((error) => console.error(error));
	await sendLog(guild, saved?.ticket, {
		embeds: [
			Djs.EmbedBuilder.from(embed)
				.setTitle(`🔓 ${guildUl("logs.reopened")}`)
				.addFields(
					{ name: guildUl("logs.by"), value: user.toString(), inline: true },
					{ name: guildUl("logs.thread"), value: `${thread} (${thread.name})` }
				),
		],
	});
}

async function fetchThread(guild: Djs.Guild, id: string) {
	try {
		const thread = await guild.channels.fetch(id, { force: true });
		return thread?.isThread() ? (thread as Djs.AnyThreadChannel) : undefined;
	} catch (error) {
		if (
			error instanceof Djs.DiscordAPIError &&
			error.code === Djs.RESTJSONErrorCodes.UnknownChannel
		)
			return;
		throw error;
	}
}
