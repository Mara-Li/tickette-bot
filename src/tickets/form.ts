/**
 * @module tickets/form
 * @desc The modal that members fill to open a ticket
 */
import * as Djs from "discord.js";

import type { TemplateModals, Ticket } from "../interface";
import type { ln } from "../locales";
import { formatRef, type TemplateRef } from "./template";

export const TICKET_FORM = "ticket:form";

// Discord limits
const MAX_LABEL = 45;
const MAX_LABEL_DESCRIPTION = 100;
const MAX_SELECTED = 25;
const MAX_FILES = 5;

export interface Answer {
	field: TemplateModals;
	/** Plain text, for the name of the thread */
	name: string;
	/** Text with the mentions, for the messages */
	display: string;
	files: Djs.Attachment[];
}

export function ticketForm(ul: ReturnType<typeof ln>, ticket: Ticket, ref: TemplateRef) {
	return new Djs.ModalBuilder()
		.setCustomId(`${TICKET_FORM}:${formatRef(ref)}`)
		.setTitle(ul("modal.ticket"))
		.addLabelComponents(...ticket.fields.map(fieldLabel));
}

function fieldLabel({ id, name, description, type, required, options }: TemplateModals) {
	const label = new Djs.LabelBuilder().setLabel(name.slice(0, MAX_LABEL));
	// Discord refuses an empty description
	if (description) label.setDescription(description.slice(0, MAX_LABEL_DESCRIPTION));

	const select = <T extends Djs.BaseSelectMenuBuilder<Djs.APISelectMenuComponent>>(
		menu: T
	) => menu.setCustomId(id).setMaxValues(MAX_SELECTED);
	switch (type) {
		case "short":
		case "paragraph":
			return label.setTextInputComponent((input) =>
				input
					.setCustomId(id)
					.setRequired(required)
					.setStyle(
						type === "short" ? Djs.TextInputStyle.Short : Djs.TextInputStyle.Paragraph
					)
			);
		case "choice":
			return label.setStringSelectMenuComponent((menu) =>
				menu
					.setCustomId(id)
					.setRequired(required)
					.addOptions((options ?? []).map((value) => ({ label: value, value })))
			);
		case "file":
			return label.setFileUploadComponent((upload) =>
				upload
					.setCustomId(id)
					.setRequired(required)
					.setMinValues(required ? 1 : 0)
					.setMaxValues(MAX_FILES)
			);
		case "user":
			return label.setUserSelectMenuComponent((menu) =>
				select(menu).setRequired(required)
			);
		case "role":
			return label.setRoleSelectMenuComponent((menu) =>
				select(menu).setRequired(required)
			);
		case "channel":
			return label.setChannelSelectMenuComponent((menu) =>
				select(menu).setRequired(required)
			);
		case "mention":
			return label.setMentionableSelectMenuComponent((menu) =>
				select(menu).setRequired(required)
			);
	}
}

export function readAnswers(
	{ fields }: Djs.ModalSubmitInteraction,
	ticket: Ticket
): Answer[] {
	return (
		ticket.fields
			// The template may have changed since the form was opened
			.filter(({ id }) => fields.fields.has(id))
			.map((field) => ({ field, files: [], ...readAnswer(fields, field) }))
	);
}

function readAnswer(
	fields: Djs.ModalSubmitFields,
	{ id, type }: TemplateModals
): Omit<Answer, "field" | "files"> & Partial<Answer> {
	const list = (names: (string | undefined)[], mentions: string[]) => ({
		name: names[0] ?? "",
		display: mentions.join(", "),
	});
	switch (type) {
		case "short":
		case "paragraph": {
			const value = fields.getTextInputValue(id);
			return { name: value, display: value };
		}
		case "choice": {
			const [value = ""] = fields.getStringSelectValues(id);
			return { name: value, display: value };
		}
		case "file": {
			const files = [...(fields.getUploadedFiles(id)?.values() ?? [])];
			const names = files.map((file) => file.name);
			return { ...list(names, names), files };
		}
		case "user": {
			const users = [...(fields.getSelectedUsers(id)?.values() ?? [])];
			return list(
				users.map((user) => user.username),
				users.map((user) => `<@${user.id}>`)
			);
		}
		case "role": {
			const roles = [...(fields.getSelectedRoles(id)?.values() ?? [])];
			return list(
				roles.map((role) => role?.name),
				roles.map((role) => `<@&${role?.id}>`)
			);
		}
		case "channel": {
			const channels = [...(fields.getSelectedChannels(id)?.values() ?? [])];
			return list(
				channels.map((channel) => channel.name ?? undefined),
				channels.map((channel) => `<#${channel.id}>`)
			);
		}
		case "mention": {
			const mentions = fields.getSelectedMentionables(id);
			const users = [...(mentions?.users.values() ?? [])];
			const roles = [...(mentions?.roles.values() ?? [])];
			return list(
				[...users.map((user) => user.username), ...roles.map((role) => role?.name)],
				[
					...roles.map((role) => `<@&${role?.id}>`),
					...users.map((user) => `<@${user.id}>`),
				]
			);
		}
	}
}
