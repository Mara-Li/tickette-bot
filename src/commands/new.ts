import {
	ChannelType,
	type ChatInputCommandInteraction,
	MessageFlags,
	PermissionFlagsBits,
	SlashCommandBuilder,
} from "discord.js";

import { cmdLn, ln } from "../locales";
import i18next from "../locales/init";
import { isTextChannel } from "../tickets/modals";
import { startCreation } from "../wizard";

const t = i18next.getFixedT("en");

export const create = {
	data: new SlashCommandBuilder()
		.setName(t("new.name"))
		.setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
		.setDescription(t("new.description"))
		.setNameLocalizations(cmdLn("new.name"))
		.setDescriptionLocalizations(cmdLn("new.description"))
		.addChannelOption((option) =>
			option
				.setName(t("new.templateChannel.name"))
				.setDescription(t("new.templateChannel.description"))
				.setNameLocalizations(cmdLn("new.templateChannel.name"))
				.setDescriptionLocalizations(cmdLn("new.templateChannel.description"))
				.addChannelTypes(ChannelType.GuildText)
		),
	async execute(interaction: ChatInputCommandInteraction) {
		const ul = ln(interaction.locale);
		const option = interaction.options.getChannel(t("new.templateChannel.name"));
		const channel = option
			? interaction.guild?.channels.cache.get(option.id)
			: interaction.channel;

		// The template can only be read back from a text channel
		let error: string | undefined;
		if (!isTextChannel(channel)) error = ul("error.textChannel");
		else if (
			!channel
				.permissionsFor(interaction.client.user)
				?.has([
					PermissionFlagsBits.ViewChannel,
					PermissionFlagsBits.SendMessages,
					PermissionFlagsBits.AttachFiles,
					PermissionFlagsBits.ReadMessageHistory,
				])
		)
			error = ul("error.templateChannel", { channel: `<#${channel.id}>` });
		else return await startCreation(interaction, channel);

		await interaction.reply({ content: error, flags: MessageFlags.Ephemeral });
	},
};
