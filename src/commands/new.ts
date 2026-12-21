import {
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
		.setDescriptionLocalizations(cmdLn("new.description")),
	async execute(interaction: ChatInputCommandInteraction) {
		// The template is saved here, and can only be read back from a text channel
		if (!isTextChannel(interaction.channel)) {
			await interaction.reply({
				content: ln(interaction.locale)("error.textChannel"),
				flags: MessageFlags.Ephemeral,
			});
			return;
		}
		await startCreation(interaction);
	},
};
