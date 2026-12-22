import {
	type BaseInteraction,
	type ChatInputCommandInteraction,
	type Client,
	type MessageContextMenuCommandInteraction,
	MessageFlags,
} from "discord.js";

import { messageCommands, slashCommands } from "../commands";
import { ln } from "../locales";
import { createModal, createThread, getTemplateByIds } from "../tickets/modals";
import { OPEN_TICKET, templateRef } from "../tickets/panel";
import { handleWizard, isWizard } from "../wizard";

async function executeCommand(
	interaction: ChatInputCommandInteraction | MessageContextMenuCommandInteraction
) {
	const name = interaction.commandName;
	if (interaction.isChatInputCommand())
		await slashCommands.find((cmd) => cmd.data.name === name)?.execute(interaction);
	else await messageCommands.find((cmd) => cmd.data.name === name)?.execute(interaction);
}

export default (client: Client): void => {
	client.on("interactionCreate", async (interaction: BaseInteraction) => {
		if (interaction.isChatInputCommand() || interaction.isMessageContextMenuCommand()) {
			try {
				await executeCommand(interaction);
			} catch (error) {
				console.log(error);
			}
		} else if (isWizard(interaction)) {
			try {
				await handleWizard(interaction);
			} catch (error) {
				console.log(error);
			}
		} else if (interaction.isButton() && interaction.customId.startsWith(OPEN_TICKET)) {
			try {
				const ref = templateRef(interaction.message);
				if (!ref || !interaction.guild) return;
				const ticket = await getTemplateByIds(ref, interaction.guild);
				const lg = ln(interaction.locale);

				if (!ticket) {
					//without template, the message is useless
					await interaction.message.delete();
					await interaction.reply({
						content: `${lg("error.attachment")}\n${lg("error.administrator")}`,
						flags: MessageFlags.Ephemeral,
					});
					return;
				}
				if (!interaction.channel) return;
				// create modal !
				if (ticket.fields.length === 0) {
					await createThread(ref, interaction);
					return;
				}
				await createModal(interaction, ticket);
			} catch (error) {
				console.log(error);
			}
		} else if (interaction.isModalSubmit() && interaction.customId === "ticket") {
			if (!interaction.guild || !interaction.channel) return;
			if (interaction.channel.isDMBased()) return;
			const ref = interaction.message && templateRef(interaction.message);
			if (!ref) return;
			await createThread(ref, interaction);
			return;
		}
	});
};
