import {
	ApplicationCommandType,
	ContextMenuCommandBuilder,
	type MessageContextMenuCommandInteraction,
	MessageFlags,
	PermissionFlagsBits,
} from "discord.js";

import { cmdLn, ln } from "../locales";
import i18next from "../locales/init";
import { isTemplate, readTicket } from "../tickets/template";
import { startEdition } from "../wizard";

const t = i18next.getFixedT("en");

/** Right click on a template message > Apps > Edit ticket template */
export const editTemplate = {
	data: new ContextMenuCommandBuilder()
		.setName(t("editTemplate.name"))
		.setNameLocalizations(cmdLn("editTemplate.name"))
		.setType(ApplicationCommandType.Message)
		.setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),
	async execute(interaction: MessageContextMenuCommandInteraction) {
		const message = interaction.targetMessage;
		const ticket = isTemplate(message) ? await readTicket(message) : undefined;
		if (!ticket) {
			await interaction.reply({
				content: ln(interaction.locale)("editTemplate.notTemplate"),
				flags: MessageFlags.Ephemeral,
			});
			return;
		}
		await startEdition(interaction, ticket);
	},
};
