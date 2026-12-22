import {
	type BaseInteraction,
	type ChatInputCommandInteraction,
	type Client,
	type MessageContextMenuCommandInteraction,
	MessageFlags,
} from "discord.js";

import { messageCommands, slashCommands } from "../commands";
import { ln } from "../locales";
import { handleClose, handleReopen, isClose, isReopen } from "../tickets/close";
import { handleForm, handleOpen, isForm, isOpen } from "../tickets/open";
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
	else if (isOpen(interaction)) await handleOpen(interaction);
	else if (isForm(interaction)) await handleForm(interaction);
	else if (isClose(interaction)) await handleClose(interaction);
	else if (isReopen(interaction)) await handleReopen(interaction);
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
