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
import {
	defaultPanel,
	defaultType,
	MAX_TEXT,
	type Panel,
	sendPanel,
	updatePanel,
} from "../tickets/panel";
import { createFile, templateContent, templateName } from "../tickets/template";
import { isTextChannel } from "../utils/channel";
import {
	faqError,
	faqView,
	questionModal,
	readQuestion,
	removeQuestion,
} from "./faqView";
import {
	addTypeModal,
	contentModal,
	lookModal,
	panelView,
	readAddedType,
	readContent,
	readLook,
	readType,
	removeLook,
	removeType,
	typeModal,
	typesView,
} from "./panelView";
import {
	choicesModal,
	fieldModal,
	fieldView,
	generalModal,
	NEW_FIELD,
	needsChoices,
	optionsModal,
	readChoices,
	readOptions,
	ticketError,
	ticketView,
} from "./ticketView";
import {
	type CreateSession,
	ID,
	notice,
	type Session,
	type TemplateSession,
	type TicketSession,
	type Translation,
} from "./ui";

/** A button, or an item of a menu */
type WizardClick = Djs.MessageComponentInteraction;
type WizardComponent = Djs.ContainerBuilder | ReturnType<typeof panelView>[number];
type WizardInteraction = WizardClick | Djs.ModalSubmitInteraction;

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
		(interaction.isMessageComponent() || interaction.isModalSubmit()) &&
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
	const ref = { channelId: template.channelId, messageId: template.id };
	const type = defaultType(ul("modal.button"), ref);
	const panel = defaultPanel(templateName(template), type);
	await open(interaction, { mode: "template", view: "ticket", ticket, template, panel });
}

export async function startPanelEdition(
	interaction: Djs.MessageContextMenuCommandInteraction,
	target: Djs.Message<true>,
	panel: Panel
) {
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
			panel: defaultPanel("", defaultType(ul("modal.button"))),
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

	if (interaction.isModalSubmit()) await handleModal(interaction, session);
	else await handleClick(interaction, id, session);
}

async function handleClick(interaction: WizardClick, id: string, session: Session) {
	const ul = ln(interaction.locale);
	const { panel } = session;
	const clicked = interaction.isStringSelectMenu()
		? interaction.values[0]
		: interaction.customId;
	// The choice of the menu was only cleared
	if (!clicked) return await display(interaction, view(ul, session));
	const [, action, target, total] = clicked.split(":");
	switch (`wizard:${action}`) {
		case ID.view:
			// Also goes back from the types and the questions to the message
			session.view = session.view === "panel" ? "ticket" : "panel";
			break;
		case ID.types:
			session.view = "types";
			break;
		case ID.type:
			// It may have just been removed
			if (!panel.types[Number(target)]) break;
			return await interaction.showModal(typeModal(ul, panel, Number(target)));
		case ID.removeType:
			removeType(panel, target);
			break;
		case ID.addType: {
			if (!interaction.inCachedGuild()) return;
			const templateChannel =
				session.mode === "create" ? session.templateChannel : interaction.channelId;
			return await interaction.showModal(
				await addTypeModal(ul, interaction, panel, [templateChannel])
			);
		}
		case ID.faq:
			session.view = "faq";
			break;
		case ID.question:
			return await interaction.showModal(questionModal(ul, panel, Number(target)));
		case ID.removeQuestion:
			removeQuestion(panel, Number(target), Number(total));
			break;
		case ID.menu:
			panel.menu = panel.menu ? undefined : ul("wizard.types.placeholder");
			break;
		case ID.content:
			return await interaction.showModal(contentModal(ul, panel));
		case ID.look:
			return await interaction.showModal(lookModal(ul, panel));
		case ID.removeLook:
			removeLook(panel, target);
			break;
		case ID.cancel:
			endSession(id);
			return await display(interaction, [notice(ul("wizard.cancelled"))]);
		case ID.save:
		case ID.send:
			return await save(interaction, id, session);
		default:
			if (session.mode === "panel") return;
			if (await handleTicketClick(interaction, session)) return;
	}
	await display(interaction, view(ul, session));
}

/** Return true if a modal was opened: the wizard must not be displayed again */
async function handleTicketClick(interaction: WizardClick, session: TicketSession) {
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
		case ID.show:
			session.view = "field";
			session.field = Number(target);
			break;
		case ID.back:
			session.view = "ticket";
			break;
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
			// A double click must not remove the next field
			if (session.view !== "field") break;
			ticket.fields.splice(Number(target), 1);
			session.view = "ticket";
			// The indexes changed
			session.rejected = undefined;
			break;
		case ID.options:
			await interaction.showModal(optionsModal(ul, session));
			return true;
		case ID.choices: {
			const field = ticket.fields[Number(target)];
			if (!field) break;
			await interaction.showModal(choicesModal(ul, target, field));
			return true;
		}
	}
	return false;
}

async function handleModal(interaction: Djs.ModalSubmitInteraction, session: Session) {
	const ul = ln(interaction.locale);
	const previous = structuredClone(session.panel);
	const [, action, target] = interaction.customId.split(":");
	switch (`wizard:${action}`) {
		case ID.content:
			readContent(interaction, session.panel);
			break;
		case ID.look:
			session.error = readLook(interaction, session.panel, ul);
			break;
		case ID.type:
			session.error = await readType(interaction, session.panel, Number(target), ul);
			break;
		case ID.addType:
			session.error = await readAddedType(interaction, session.panel, ul);
			break;
		case ID.question:
			session.error = readQuestion(interaction, session.panel, Number(target), ul);
			break;
		default:
			if (session.mode === "panel") return;
			handleTicketModal(interaction, session);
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

function handleTicketModal(
	interaction: Djs.ModalSubmitInteraction,
	session: TicketSession
) {
	const ul = ln(interaction.locale);
	const { ticket } = session;
	const [, action, target] = interaction.customId.split(":");
	switch (`wizard:${action}`) {
		case ID.general:
			readGeneral(interaction, session);
			break;
		case ID.options:
			session.error = readOptions(interaction, ticket, ul);
			break;
		case ID.choices: {
			const field = ticket.fields[Number(target)];
			if (!field) break;
			session.error = readChoices(interaction, field, ul);
			if (!session.error) session.view = "ticket";
			break;
		}
		case ID.field:
			saveField(interaction, session);
			break;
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
	const type = answers.getRadioGroup("type", true) as TemplateType;
	const field: TemplateModals = {
		id: answers.getTextInputValue("id").trim() || defaultId(ul("common.field"), others),
		name: answers.getTextInputValue("name"),
		description: answers.getTextInputValue("description"),
		type,
		required: answers.getCheckbox("required"),
	};
	if (type === "choice") field.options = fields[index]?.options;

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
	// The choices can't be asked in the same modal
	session.view = needsChoices(field) ? "field" : "ticket";
	session.field = index;
}

function defaultId(prefix: string, used: Set<string>) {
	let i = 1;
	while (used.has(`${prefix}-${i}`)) i++;
	return `${prefix}-${i}`;
}

async function save(interaction: WizardClick, id: string, session: Session) {
	const ul = ln(interaction.locale);
	const isResend = interaction.customId === ID.send;
	const { panel, mode } = session;
	if (mode !== "panel" && !isResend) session.error = ticketError(ul, session);
	if (isResend || mode !== "template") session.error ??= panelError(ul, session);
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
	return faqError(ul, panel);
}

async function saveTemplate({ template, ticket }: TemplateSession, ul: Translation) {
	await template.edit({ files: createFile(ticket) });
	return ul("wizard.saved", { url: template.url });
}

async function resendPanel(
	{ guild }: WizardClick,
	{ panel }: TemplateSession,
	ul: Translation
) {
	if (!guild) throw new Error("Not in a guild");
	const { url } = await sendPanel(guild, panel);
	return ul("wizard.panel.sent", { url });
}

/** Save the template in its channel, then send the button in the chosen one */
async function createTicket(
	interaction: WizardClick,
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
		const ref = { channelId: template.channelId, messageId: template.id };
		message = await sendPanel(interaction.guild, {
			...panel,
			types: panel.types.map((type) => ({ ...type, ref: type.ref ?? ref })),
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

function view(ul: Translation, session: Session): WizardComponent[] {
	if (session.view === "types") return [typesView(ul, session)];
	if (session.view === "faq") return [faqView(ul, session)];
	if (session.view === "panel" || session.mode === "panel") return panelView(ul, session);
	const { view, field = -1, ticket } = session;
	if (view === "field" && ticket.fields[field]) return [fieldView(ul, session, field)];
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

async function display(interaction: WizardInteraction, components: WizardComponent[]) {
	const options = {
		components,
		flags: Djs.MessageFlags.IsComponentsV2,
		allowedMentions: { parse: [] },
	} as const;
	if (interaction.deferred) await interaction.editReply(options);
	else if (!interaction.isModalSubmit() || interaction.isFromMessage())
		await interaction.update(options);
}
