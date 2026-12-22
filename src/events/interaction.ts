import {
	type BaseInteraction,
	type ChatInputCommandInteraction,
	type Client,
	type MessageContextMenuCommandInteraction,
	MessageFlags,
} from "discord.js";

import { messageCommands, slashCommands } from "../commands";
import { ln } from "../locales";
import { createModal, createThread } from "../tickets/modals";
import { OPEN_TICKET, templateRef } from "../tickets/panel";
import { fetchTicket } from "../tickets/template";
import { handleWizard, isWizard } from "../wizard";

async function executeCommand(
	interaction: ChatInputCommandInteraction | MessageContextMenuCommandInteraction
) {
	const name = interaction.commandName;
	if (interaction.isChatInputCommand())
		await slashCommands.find((cmd) => cmd.data.name === name)?.execute(interaction);
	else await messageCommands.find((cmd) => cmd.data.name === name)?.execute(interaction);
}

async function handleInteraction(interaction: BaseInteraction) {
	if (interaction.isChatInputCommand() || interaction.isMessageContextMenuCommand())
		await executeCommand(interaction);
	else if (isWizard(interaction)) await handleWizard(interaction);
	else if (interaction.isButton() && interaction.customId.startsWith(OPEN_TICKET)) {
		const ref = templateRef(interaction.message);
		if (!ref || !interaction.guild) return;
		const ticket = await fetchTicket(ref, interaction.guild);
		if (!ticket)
			await interaction.reply({
				content: ln(interaction.locale)("error.template"),
				flags: MessageFlags.Ephemeral,
			});
		else if (ticket.fields.length === 0) await createThread(ref, interaction);
		else await createModal(interaction, ticket);
	} else if (interaction.isModalSubmit() && interaction.customId === "ticket") {
		if (!interaction.guild || !interaction.channel) return;
		const ref = interaction.message && templateRef(interaction.message);
		if (ref) await createThread(ref, interaction);
	}
}

/** Without answer, the user would only see that the interaction failed */
async function replyError(interaction: BaseInteraction) {
	if (!interaction.isRepliable()) return;
	const options = {
		content: `❌ ${ln(interaction.locale)("error.unknown")}`,
		flags: MessageFlags.Ephemeral,
	} as const;
	if (interaction.deferred || interaction.replied) await interaction.followUp(options);
	else await interaction.reply(options);
}

export default (client: Client): void => {
	client.on("interactionCreate", async (interaction: BaseInteraction) => {
		try {
			await handleInteraction(interaction);
		} catch (error) {
			console.error(error);
			await replyError(interaction).catch(console.error);
		}
	});
};
