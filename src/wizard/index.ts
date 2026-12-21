/**
 * @module wizard
 * @desc Create or edit a ticket type from an ephemeral panel.
 * A modal can't be opened from another one, so everything starts from the panel.
 * The draft stays in memory until it is saved: it is lost if the bot restarts.
 */
import * as Djs from "discord.js";

import {
	MAX_FIELDS,
	type TemplateModals,
	type TemplateType,
	type Ticket,
} from "../interface";
import { ln } from "../locales";
import { createEmbed } from "../tickets/modals";
import { createFile, templateContent, templateName } from "../tickets/template";
import {
	fieldModal,
	generalModal,
	ID,
	NEW_FIELD,
	notice,
	panel,
	type Session,
} from "./components";

type WizardInteraction = Djs.ButtonInteraction | Djs.ModalSubmitInteraction;

const SESSION_DURATION = 60 * 60 * 1000;

/** Sessions by id of their panel message */
const sessions = new Map<string, Session>();
const timers = new Map<string, NodeJS.Timeout>();

function keepSession(id: string, session: Session) {
	clearTimeout(timers.get(id));
	sessions.set(id, session);
	timers.set(id, setTimeout(() => endSession(id), SESSION_DURATION).unref());
}

function endSession(id: string) {
	clearTimeout(timers.get(id));
	timers.delete(id);
	sessions.delete(id);
}

export function isWizard(
	interaction: Djs.BaseInteraction
): interaction is WizardInteraction {
	return (
		(interaction.isButton() || interaction.isModalSubmit()) &&
		interaction.customId.startsWith("wizard:")
	);
}

export async function startCreation(interaction: Djs.ChatInputCommandInteraction) {
	await interaction.showModal(generalModal(ln(interaction.locale), interaction.guild));
}

export async function startEdition(
	interaction: Djs.MessageContextMenuCommandInteraction,
	ticket: Ticket
) {
	const message = interaction.targetMessage;
	ticket.name = templateName(message);
	await openPanel(interaction, { ticket, message });
}

export async function handleWizard(interaction: WizardInteraction) {
	const ul = ln(interaction.locale);
	if (interaction.isModalSubmit() && interaction.customId === ID.new) {
		const ticket: Ticket = { fields: [], roles: [], threadName: "", ping: false };
		readGeneral(interaction, ticket);
		await openPanel(interaction, { ticket });
		return;
	}

	const id = interaction.message?.id;
	const session = id ? sessions.get(id) : undefined;
	if (!id || !session) {
		await display(interaction, notice(ul("wizard.expired")));
		return;
	}
	if (session.saving) {
		await interaction.deferUpdate();
		return;
	}
	keepSession(id, session);
	session.error = undefined;

	if (interaction.isModalSubmit()) {
		if (interaction.customId === ID.general) readGeneral(interaction, session.ticket);
		else saveField(interaction, session);
		await display(interaction, panel(ul, session));
		return;
	}
	await handleButton(interaction, id, session);
}

async function handleButton(
	interaction: Djs.ButtonInteraction,
	id: string,
	session: Session
) {
	const ul = ln(interaction.locale);
	const { ticket } = session;
	const [, action, target] = interaction.customId.split(":");
	switch (`wizard:${action}`) {
		case ID.general:
			await interaction.showModal(generalModal(ul, interaction.guild, session));
			return;
		case ID.add:
			await interaction.showModal(
				fieldModal(ul, NEW_FIELD, rejectedField(session, NEW_FIELD))
			);
			return;
		case ID.edit:
			await interaction.showModal(
				fieldModal(
					ul,
					target,
					rejectedField(session, target) ?? ticket.fields[Number(target)]
				)
			);
			return;
		case ID.remove:
			ticket.fields.splice(Number(target), 1);
			// The indexes changed
			session.rejected = undefined;
			break;
		case ID.ping:
			ticket.ping = !ticket.ping;
			break;
		case ID.cancel:
			endSession(id);
			await display(interaction, notice(ul("wizard.cancelled")));
			return;
		case ID.save:
			await save(interaction, id, session);
			return;
	}
	await display(interaction, panel(ul, session));
}

function rejectedField({ rejected }: Session, target: string) {
	return rejected?.target === target ? rejected.field : undefined;
}

function readGeneral({ fields }: Djs.ModalSubmitInteraction, ticket: Ticket) {
	ticket.threadName = fields.getTextInputValue("threadName");
	ticket.roles = [...fields.getSelectedRoles("roles", true).keys()];
	// These ones are only asked on creation
	if (!fields.fields.has("channel")) return;
	ticket.name = fields.getTextInputValue("name");
	ticket.description = fields.getTextInputValue("description");
	ticket.channel = fields.getSelectedChannels("channel", true).firstKey();
}

/** Add or replace a field from the modal answers, or set the error of the session */
function saveField(interaction: Djs.ModalSubmitInteraction, session: Session) {
	const ul = ln(interaction.locale);
	const { fields } = session.ticket;
	const target = interaction.customId.slice(ID.field.length + 1);
	const index =
		target === NEW_FIELD ? fields.length : Math.min(Number(target), fields.length);
	const others = new Set(
		fields.filter((_, i) => i !== index).map((field) => field.id.toLowerCase())
	);

	const answers = interaction.fields;
	const field: TemplateModals = {
		id: answers.getTextInputValue("id").trim() || defaultId(ul("common.field"), others),
		name: answers.getTextInputValue("name"),
		description: answers.getTextInputValue("description"),
		type: answers.getRadioGroup("type", true) as TemplateType,
		required: answers.getCheckbox("required"),
	};

	if (index >= MAX_FIELDS) session.error = ul("error.field.tooMuch");
	else if (others.has(field.id.toLowerCase()))
		session.error = ul("error.field.exist", { field: field.id });
	else if (/[{}]/.test(field.id)) session.error = ul("error.field.invalidId");

	if (session.error) {
		session.rejected = { target, field };
		return;
	}
	session.rejected = undefined;
	fields[index] = field;
}

function defaultId(prefix: string, used: Set<string>) {
	let i = 1;
	while (used.has(`${prefix}-${i}`)) i++;
	return `${prefix}-${i}`;
}

async function save(interaction: Djs.ButtonInteraction, id: string, session: Session) {
	const ul = ln(interaction.locale);
	session.saving = true;
	try {
		await interaction.deferUpdate();
		const result = session.message
			? await saveTemplate(session.message, session.ticket, ul)
			: await createTemplate(interaction, session.ticket, ul);
		endSession(id);
		await display(interaction, notice(result));
	} catch (error) {
		console.error(error);
		session.saving = false;
		session.error = ul(session.message ? "wizard.error.save" : "wizard.error.create");
		await display(interaction, panel(ul, session));
	}
}

async function saveTemplate(
	message: Djs.Message,
	ticket: Ticket,
	ul: ReturnType<typeof ln>
) {
	await message.edit({ files: createFile(ticket) });
	return ul("wizard.saved", { url: message.url });
}

/** Save the template in the current channel, then send the button in the chosen one */
async function createTemplate(
	interaction: Djs.ButtonInteraction,
	ticket: Ticket,
	ul: ReturnType<typeof ln>
) {
	const template = await interaction.followUp({
		content: templateContent(ticket.name),
		files: createFile(ticket),
		allowedMentions: { parse: [] },
	});
	let embed: Djs.Message | undefined;
	try {
		embed = await createEmbed(interaction, ticket, template.id, interaction.channelId);
		if (!embed) throw new Error(`Channel ${ticket.channel} is not a text channel`);
	} catch (error) {
		// Without its button, the template is useless
		await interaction.deleteReply(template);
		throw error;
	}
	const result = ul("wizard.created", { url: embed.url });
	try {
		await template.pin();
	} catch (error) {
		console.error(error);
		return `${result}\n⚠️ ${ul("wizard.error.pin")}`;
	}
	return result;
}

async function openPanel(
	interaction: Djs.MessageContextMenuCommandInteraction | Djs.ModalSubmitInteraction,
	session: Session
) {
	const response = await interaction.reply({
		components: [panel(ln(interaction.locale), session)],
		flags: Djs.MessageFlags.IsComponentsV2 | Djs.MessageFlags.Ephemeral,
		withResponse: true,
	});
	const id = response.resource?.message?.id;
	if (id) keepSession(id, session);
}

async function display(interaction: WizardInteraction, content: Djs.ContainerBuilder) {
	const options = {
		components: [content],
		flags: Djs.MessageFlags.IsComponentsV2,
	} as const;
	if (interaction.deferred) await interaction.editReply(options);
	else if (interaction.isButton() || interaction.isFromMessage())
		await interaction.update(options);
}
