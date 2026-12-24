/**
 * Allow to create a private thread in any channel and invite mentionnable roles
 * Usage: /private_thread <thread_name> <Message> ...
 * Limitation: The bot needs the permission to create a thread in the channel
 * It opens a modal to enter the mentionnable roles
 */

import * as Djs from "discord.js";
import i18next from "i18next";
import { cmdLn, ln } from "../locales";

const t = i18next.getFixedT("en");

const MODAL_DURATION = 5 * 60 * 1000;

export const privateThread = {
	data: new Djs.SlashCommandBuilder()
		.setName(t("private_thread.name"))
		.setDefaultMemberPermissions(Djs.PermissionFlagsBits.ManageChannels)
		.setDescription(t("private_thread.description"))
		.setNameLocalizations(cmdLn("private_thread.name"))
		.setDescriptionLocalizations(cmdLn("private_thread.description"))
		.addStringOption((option) =>
			option
				.setName(t("private_thread.thread_name.name"))
				.setDescription(t("private_thread.thread_name.description"))
				.setNameLocalizations(cmdLn("private_thread.thread_name.name"))
				.setDescriptionLocalizations(cmdLn("private_thread.thread_name.description"))
				.setMaxLength(100)
				.setRequired(true)
		)
		.addStringOption((option) =>
			option
				.setName(t("private_thread.message.name"))
				.setDescription(t("private_thread.message.description"))
				.setNameLocalizations(cmdLn("private_thread.message.name"))
				.setDescriptionLocalizations(cmdLn("private_thread.message.description"))
				.setMaxLength(2000)
				.setRequired(false)
		),
	execute: async (interaction: Djs.ChatInputCommandInteraction) => {
		if (!interaction.guild || !interaction.channel || !interaction.member) return;
		const channel = getChannel(interaction.channel);
		const lg = ln(interaction.locale);
		if (!channel) {
			await interaction.reply({
				content: lg("private_thread.invalid"),
				flags: Djs.MessageFlags.Ephemeral,
			});
			return;
		}

		const threadName = interaction.options.getString(
			t("private_thread.thread_name.name"),
			true
		);
		const message = interaction.options.getString(t("private_thread.message.name"));
		//open a modal to enter the mentionnable roles
		//the id is unique: a modal closed without being sent must not answer to the next one
		const modal = new Djs.ModalBuilder()
			.setTitle(lg("private_thread.modal.title"))
			.setCustomId(`private_thread:${interaction.id}`)
			.addLabelComponents((label) =>
				label
					.setLabel(lg("private_thread.modal.label"))
					.setMentionableSelectMenuComponent((comp) =>
						comp
							.setCustomId("private_thread_mentionable")
							.setMaxValues(25)
							.setRequired(false)
					)
			);
		await interaction.showModal(modal);

		const modalSubmit = await interaction
			.awaitModalSubmit({
				filter: (i) => i.customId === modal.data.custom_id,
				time: MODAL_DURATION,
			})
			// The modal was closed: there is nothing to answer to
			.catch(() => null);
		if (!modalSubmit) return;
		await modalSubmit.deferReply({ flags: Djs.MessageFlags.Ephemeral });

		try {
			const mentions = modalSubmit.fields.getSelectedMentionables(
				"private_thread_mentionable",
				false
			);
			const thread = await channel.threads.create({
				name: threadName,
				autoArchiveDuration: Djs.ThreadAutoArchiveDuration.OneHour,
				type: Djs.ChannelType.PrivateThread,
				invitable: true,
				reason: lg("private_thread.audit", { user: interaction.user.displayName }),
			});

			const usersToAdd = new Set<string>([interaction.user.id]);
			// Add all users from selected roles
			if (mentions?.roles.size) {
				// Fetch all guild members to ensure we have the complete list
				await interaction.guild.members.fetch();
				for (const role of mentions.roles.values()) {
					if (!(role instanceof Djs.Role)) continue;
					for (const id of role.members.keys()) usersToAdd.add(id);
				}
			}
			// Add all directly mentioned members
			for (const id of mentions?.members.keys() ?? []) usersToAdd.add(id);

			await Promise.all(Array.from(usersToAdd, (userId) => thread.members.add(userId)));
			// Sent last, to notify the members mentioned in it
			if (message)
				await thread.send({ content: message, allowedMentions: { parse: ["users"] } });
			await modalSubmit.editReply(
				lg("private_thread.creating", { thread: thread.toString() })
			);
		} catch (error) {
			// The reply of the modal would stay pending
			console.error(error);
			await modalSubmit.editReply(`❌ ${lg("error.unknown")}`);
		}
	},
};

function getChannel(channel: Djs.GuildBasedChannel | Djs.TextBasedChannel) {
	if (channel.isThread() && channel.parent) return getChannel(channel.parent);
	//we want only a channel where we can create a thread
	if (channel.type === Djs.ChannelType.GuildText) return channel;
	return null;
}
