import * as Djs from "discord.js";

import type { TemplateModals, Ticket } from "../interface";
import type { ln } from "../locales";
import type { Panel } from "../tickets/panel";

export type Translation = ReturnType<typeof ln>;

interface BaseSession {
	/**
	 * What the wizard displays: the ticket, one of its fields, its public message,
	 * or the types and the questions of this message
	 */
	view: "ticket" | "field" | "panel" | "types" | "faq";
	/** Index of the displayed field */
	field?: number;
	panel: Panel;
	/** Shown once, on the next display of the wizard */
	error?: string;
	info?: string;
	/** Refused answers, to fill the modal again instead of losing them */
	rejected?: { target: string; field: TemplateModals };
	/** The changes are being saved: a second click must be ignored */
	saving?: boolean;
}

/** New ticket type */
export interface CreateSession extends BaseSession {
	mode: "create";
	ticket: Ticket;
	/** Id of the channel where the template will be saved */
	templateChannel: string;
}

/** Edition of a template. The panel is only used to send the public message again */
export interface TemplateSession extends BaseSession {
	mode: "template";
	ticket: Ticket;
	template: Djs.Message;
}

/** Edition of a public message */
export interface PanelSession extends BaseSession {
	mode: "panel";
	target: Djs.Message<true>;
}

export type TicketSession = CreateSession | TemplateSession;
export type Session = TicketSession | PanelSession;

/**
 * Custom ids of the wizard. "show", "edit", "remove", "choices" and "field" are followed by
 * the field index, "type" by the index of the type, "removeType" by the id of its template,
 * "removeLook" by the key of the panel, "question" and "removeQuestion" by the index of the
 * question, and
 * "new" by the id of the channel of the template
 */
export const ID = {
	new: "wizard:new",
	general: "wizard:general",
	add: "wizard:add",
	show: "wizard:show",
	edit: "wizard:edit",
	remove: "wizard:remove",
	field: "wizard:field",
	choices: "wizard:choices",
	options: "wizard:options",
	back: "wizard:back",
	view: "wizard:view",
	part: "wizard:part",
	content: "wizard:content",
	look: "wizard:look",
	removeLook: "wizard:removeLook",
	types: "wizard:types",
	type: "wizard:type",
	removeType: "wizard:removeType",
	addType: "wizard:addType",
	menu: "wizard:menu",
	faq: "wizard:faq",
	question: "wizard:question",
	removeQuestion: "wizard:removeQuestion",
	send: "wizard:send",
	save: "wizard:save",
	cancel: "wizard:cancel",
} as const;

export function truncate(text: string, max: number) {
	return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function textInput(
	customId: string,
	{
		value,
		max,
		style = Djs.TextInputStyle.Short,
		required = true,
	}: { value?: string; max: number; style?: Djs.TextInputStyle; required?: boolean }
) {
	const input = new Djs.TextInputBuilder()
		.setCustomId(customId)
		.setStyle(style)
		.setMaxLength(max)
		.setRequired(required);
	if (value) input.setValue(value.slice(0, max));
	return input;
}

export function button(
	customId: string,
	label: string,
	style = Djs.ButtonStyle.Secondary
) {
	return new Djs.ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style);
}

export function channelLabel(ul: Translation, channel?: string) {
	return new Djs.LabelBuilder()
		.setLabel(ul("wizard.channel.label"))
		.setDescription(ul("wizard.channel.help"))
		.setChannelSelectMenuComponent((menu) =>
			menu
				.setCustomId("channel")
				.setChannelTypes(Djs.ChannelType.GuildText)
				.setDefaultChannels(channel ? [channel] : [])
		);
}

/** The result of the last action, if there is one */
export function feedback({ error, info }: Session) {
	const content = error ? `❌ ${error}` : info;
	if (content) return new Djs.TextDisplayBuilder().setContent(truncate(content, 600));
}

export function addFeedback(container: Djs.ContainerBuilder, session: Session) {
	const text = feedback(session);
	if (text) container.addTextDisplayComponents(text);
}

/** Replace the wizard once it is over */
export function notice(content: string) {
	return new Djs.ContainerBuilder().addTextDisplayComponents((text) =>
		text.setContent(content)
	);
}
