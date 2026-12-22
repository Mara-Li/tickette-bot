/**
 * @module wizard
 * @desc Create or edit a ticket type, and its public message, from an ephemeral message.
 * A modal can't be opened from another one, so everything starts from this message.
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
import { isTextChannel } from "../tickets/modals";
import {
	defaultPanel,
	MAX_TEXT,
	readPanel,
	sendPanel,
	updatePanel,
} from "../tickets/panel";
import { createFile, templateContent, templateName } from "../tickets/template";
import {
	buttonModal,
	contentModal,
	lookModal,
	panelView,
	readButton,
	readContent,
	readLook,
} from "./panelView";
import { fieldModal, generalModal, NEW_FIELD, ticketView } from "./ticketView";
import {
	type CreateSession,
	ID,
	notice,
	type Session,
	type TemplateSession,
	type TicketSession,
	type Translation,
} from "./ui";

type WizardInteraction = Djs.ButtonInteraction | Djs.ModalSubmitInteraction;

const SESSION_DURATION = 60 * 60 * 1000;

/** Sessions by id of their wizard message */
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

/** The template will be saved in the given channel */
export async function startCreation(
	interaction: Djs.ChatInputCommandInteraction,
	templateChannel: Djs.TextChannel
) {
	const { guild, locale } = interaction;
	await interaction.showModal(
		generalModal(ln(locale), guild, undefined, templateChannel.id)
	);
}

export async function startTemplateEdition(
	interaction: Djs.MessageContextMenuCommandInteraction,
	template: Djs.Message,
	ticket: Ticket
) {
	const ul = ln(interaction.locale);
	const panel = defaultPanel(templateName(template), ul("modal.button"));
	await open(interaction, { mode: "template", view: "ticket", ticket, template, panel });
}

export async function startPanelEdition(
	interaction: Djs.MessageContextMenuCommandInteraction,
	target: Djs.Message<true>
) {
	const panel = readPanel(target, ln(interaction.locale)("modal.button"));
	await open(interaction, { mode: "panel", view: "panel", panel, target });
}

export async function handleWizard(interaction: WizardInteraction) {
	const ul = ln(interaction.locale);
	if (interaction.isModalSubmit() && interaction.customId.startsWith(`${ID.new}:`)) {
		const session: CreateSession = {
			mode: "create",
			view: "ticket",
			templateChannel: interaction.customId.slice(ID.new.length + 1),
			ticket: { fields: [], roles: [], threadName: "", ping: false },
			panel: defaultPanel("", ul("modal.button")),
		};
		readGeneral(interaction, session);
		await open(interaction, session);
		return;
	}

	const id = interaction.message?.id;
	const session = id ? sessions.get(id) : undefined;
	if (!id || !session) {
		await display(interaction, [notice(ul("wizard.expired"))]);
		return;
	}
	if (session.saving) {
		await interaction.deferUpdate();
		return;
	}
	keepSession(id, session);
	session.error = undefined;
	session.info = undefined;

	if (interaction.isButton()) await handleButton(interaction, id, session);
	else await handleModal(interaction, session);
}

async function handleButton(
	interaction: Djs.ButtonInteraction,
	id: string,
	session: Session
) {
	const ul = ln(interaction.locale);
	const { panel } = session;
	switch (interaction.customId) {
		case ID.view:
			session.view = session.view === "ticket" ? "panel" : "ticket";
			break;
		case ID.content:
			return await interaction.showModal(contentModal(ul, panel));
		case ID.look:
			return await interaction.showModal(lookModal(ul, panel));
		case ID.button:
			return await interaction.showModal(buttonModal(ul, panel));
		case ID.cancel:
			endSession(id);
			return await display(interaction, [notice(ul("wizard.cancelled"))]);
		case ID.save:
		case ID.send:
			return await save(interaction, id, session);
		default:
			if (session.mode === "panel") return;
			if (await handleTicketButton(interaction, session)) return;
	}
	await display(interaction, view(ul, session));
}

/** Return true if a modal was opened: the wizard must not be displayed again */
async function handleTicketButton(
	interaction: Djs.ButtonInteraction,
	session: TicketSession
) {
	const ul = ln(interaction.locale);
	const { ticket } = session;
	const [, action, target] = interaction.customId.split(":");
	switch (`wizard:${action}`) {
		case ID.general:
			await interaction.showModal(generalModal(ul, interaction.guild, session));
			return true;
		case ID.add:
			await interaction.showModal(
				fieldModal(ul, NEW_FIELD, rejectedField(session, NEW_FIELD))
			);
			return true;
		case ID.edit:
			await interaction.showModal(
				fieldModal(
					ul,
					target,
					rejectedField(session, target) ?? ticket.fields[Number(target)]
				)
			);
			return true;
		case ID.remove:
			ticket.fields.splice(Number(target), 1);
			// The indexes changed
			session.rejected = undefined;
			break;
		case ID.ping:
			ticket.ping = !ticket.ping;
			break;
	}
	return false;
}

async function handleModal(interaction: Djs.ModalSubmitInteraction, session: Session) {
	const ul = ln(interaction.locale);
	const previous = structuredClone(session.panel);
	switch (interaction.customId) {
		case ID.content:
			readContent(interaction, session.panel);
			break;
		case ID.look:
			session.error = readLook(interaction, session.panel, ul);
			break;
		case ID.button:
			session.error = await readButton(interaction, session.panel, ul);
			break;
		default:
			if (session.mode === "panel") return;
			if (interaction.customId === ID.general) readGeneral(interaction, session);
			else saveField(interaction, session);
	}
	try {
		await display(interaction, view(ul, session));
	} catch (error) {
		// Discord refused the preview: without this, the wizard would stay stuck
		console.error(error);
		session.panel = previous;
		session.error = ul("wizard.panel.error.refused");
		await display(interaction, view(ul, session));
	}
}

function rejectedField({ rejected }: Session, target: string) {
	return rejected?.target === target ? rejected.field : undefined;
}

function readGeneral(
	{ fields }: Djs.ModalSubmitInteraction,
	{ ticket, panel, mode }: TicketSession
) {
	ticket.threadName = fields.getTextInputValue("threadName");
	ticket.roles = [...fields.getSelectedRoles("roles", true).keys()];
	// These ones are only asked on creation
	if (mode !== "create") return;
	panel.title = fields.getTextInputValue("name");
	panel.description = fields.getTextInputValue("description");
	panel.channel = fields.getSelectedChannels("channel", true).firstKey();
}

/** Add or replace a field from the modal answers, or set the error of the session */
function saveField(interaction: Djs.ModalSubmitInteraction, session: TicketSession) {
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
	const isResend = interaction.customId === ID.send;
	const { panel, mode } = session;
	if (isResend || mode !== "template") session.error = panelError(ul, session);
	if (session.error) {
		await display(interaction, view(ul, session));
		return;
	}

	session.saving = true;
	try {
		await interaction.deferUpdate();
		if (mode === "template" && isResend) {
			session.info = await resendPanel(interaction, session, ul);
			session.view = "ticket";
			session.saving = false;
			await display(interaction, view(ul, session));
			return;
		}
		let result: string;
		if (mode === "create") result = await createTicket(interaction, session, ul);
		else if (mode === "template") result = await saveTemplate(session, ul);
		else {
			const { url } = await updatePanel(session.target, panel);
			result = ul("wizard.panel.saved", { url });
		}
		endSession(id);
		await display(interaction, [notice(result)]);
	} catch (error) {
		console.error(error);
		session.saving = false;
		session.error = ul(
			mode === "template" && !isResend ? "wizard.error.save" : "wizard.error.send"
		);
		await display(interaction, view(ul, session));
	}
}

/** Check what Discord would refuse */
function panelError(ul: Translation, { panel }: Session) {
	if (!panel.channel) return ul("wizard.panel.error.channel");
	// Only possible with an old embed, its limits were higher
	if ((panel.description?.length ?? 0) > MAX_TEXT.description)
		return ul("wizard.panel.error.tooLong", { max: MAX_TEXT.description });
}

async function saveTemplate({ template, ticket }: TemplateSession, ul: Translation) {
	await template.edit({ files: createFile(ticket) });
	return ul("wizard.saved", { url: template.url });
}

async function resendPanel(
	{ guild }: Djs.ButtonInteraction,
	{ template, panel }: TemplateSession,
	ul: Translation
) {
	if (!guild) throw new Error("Not in a guild");
	const { url } = await sendPanel(guild, panel, {
		channelId: template.channelId,
		messageId: template.id,
	});
	return ul("wizard.panel.sent", { url });
}

/** Save the template in its channel, then send the button in the chosen one */
async function createTicket(
	interaction: Djs.ButtonInteraction,
	{ ticket, panel, templateChannel }: CreateSession,
	ul: Translation
) {
	if (!interaction.guild) throw new Error("Not in a guild");
	const channel = interaction.guild.channels.cache.get(templateChannel);
	if (!isTextChannel(channel))
		throw new Error(`Channel ${templateChannel} is not a text channel`);
	const template = await channel.send({
		content: templateContent(panel.title),
		files: createFile(ticket),
		allowedMentions: { parse: [] },
	});
	let message: Djs.Message;
	try {
		message = await sendPanel(interaction.guild, panel, {
			channelId: template.channelId,
			messageId: template.id,
		});
	} catch (error) {
		// Without its button, the template is useless
		await template.delete();
		throw error;
	}
	const result = ul("wizard.created", { url: message.url, template: template.url });
	try {
		await template.pin();
	} catch (error) {
		console.error(error);
		return `${result}\n⚠️ ${ul("wizard.error.pin")}`;
	}
	return result;
}

function view(ul: Translation, session: Session) {
	if (session.view === "panel" || session.mode === "panel") return panelView(ul, session);
	return [ticketView(ul, session)];
}

async function open(
	interaction: Djs.MessageContextMenuCommandInteraction | Djs.ModalSubmitInteraction,
	session: Session
) {
	const response = await interaction.reply({
		components: view(ln(interaction.locale), session),
		flags: Djs.MessageFlags.IsComponentsV2 | Djs.MessageFlags.Ephemeral,
		allowedMentions: { parse: [] },
		withResponse: true,
	});
	const id = response.resource?.message?.id;
	if (id) keepSession(id, session);
}

async function display(
	interaction: WizardInteraction,
	components: Djs.ContainerBuilder[]
) {
	const options = {
		components,
		flags: Djs.MessageFlags.IsComponentsV2,
		allowedMentions: { parse: [] },
	} as const;
	if (interaction.deferred) await interaction.editReply(options);
	else if (interaction.isButton() || interaction.isFromMessage())
		await interaction.update(options);
}
