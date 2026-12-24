import {
	ApplicationCommandType,
	ContextMenuCommandBuilder,
	type MessageContextMenuCommandInteraction,
	MessageFlags,
	PermissionFlagsBits,
} from "discord.js";

import { cmdLn, ln } from "../locales";
import i18next from "../locales/init";
import { readPanel } from "../tickets/panel";
import { isTemplate, readTicket } from "../tickets/template";
import { startPanelEdition, startTemplateEdition } from "../wizard";

const t = i18next.getFixedT("en");

/**
 * Right click on a message > Apps > Edit ticket.
 * Edit the ticket from its template message, or the look of its public message
 */
export const editTicket = {
	data: new ContextMenuCommandBuilder()
		.setName(t("editTicket.name"))
		.setNameLocalizations(cmdLn("editTicket.name"))
		.setType(ApplicationCommandType.Message)
		.setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),
	async execute(interaction: MessageContextMenuCommandInteraction) {
		const message = interaction.targetMessage;
		if (isTemplate(message)) {
			const ticket = await readTicket(message);
			if (ticket) return await startTemplateEdition(interaction, message, ticket);
		} else if (message.author.id === interaction.client.user.id && message.inGuild()) {
			const panel = readPanel(message, ln(interaction.locale)("modal.button"));
			if (panel) return await startPanelEdition(interaction, message, panel);
		}

		await interaction.reply({
			content: ln(interaction.locale)("editTicket.notTicket"),
			flags: MessageFlags.Ephemeral,
		});
	},
};
