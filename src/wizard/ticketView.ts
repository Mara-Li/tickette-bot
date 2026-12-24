import * as Djs from "discord.js";

import {
	MAX_CHOICES,
	MAX_FIELDS,
	TEMPLATE_TYPES,
	type TemplateModals,
	type Ticket,
} from "../interface";
import { canReadMessages } from "../tickets/logs";
import { MAX_TEXT } from "../tickets/panel";
import { unknownVariables } from "../tickets/variables";
import { isTextChannel } from "../utils/channel";
import {
	addFeedback,
	button,
	channelLabel,
	ID,
	type TicketSession,
	type Translation,
	textInput,
	truncate,
} from "./ui";

/** Target of the field modal when the field doesn't exist yet */
export const NEW_FIELD = "new";

const MAX_SELECTED_ROLES = 25;
const MAX_CHOICE_LENGTH = 100;

/** The title, message and channel aren't saved in the template: only asked on creation */
export function generalModal(
	ul: Translation,
	guild: Djs.Guild | null,
	session?: TicketSession,
	templateChannel?: string
) {
	const ticket = session?.ticket;
	const panel = session?.panel;
	const isEdition = session?.mode === "template";
	const roles = ticket?.roles.filter((id) => guild?.roles.cache.has(id)) ?? [];
	const threadName = new Djs.LabelBuilder()
		.setLabel(ul("wizard.threadName.label"))
		.setDescription(ul("wizard.threadName.help", { example: "{{nickname}}" }))
		.setTextInputComponent(
			textInput("threadName", { value: ticket?.threadName, max: 200 })
		);
	const rolesLabel = new Djs.LabelBuilder()
		.setLabel(ul("wizard.roles.label"))
		.setDescription(ul("wizard.roles.help"))
		.setRoleSelectMenuComponent((menu) =>
			menu
				.setCustomId("roles")
				.setMaxValues(MAX_SELECTED_ROLES)
				.setDefaultRoles(roles.slice(0, MAX_SELECTED_ROLES))
		);
	const modal = new Djs.ModalBuilder()
		.setCustomId(ticket ? ID.general : `${ID.new}:${templateChannel}`)
		.setTitle(ul(isEdition ? "wizard.title.edit" : "wizard.title.new"));
	if (isEdition) return modal.addLabelComponents(threadName, rolesLabel);

	return modal.addLabelComponents(
		new Djs.LabelBuilder()
			.setLabel(ul("wizard.name"))
			.setTextInputComponent(
				textInput("name", { value: panel?.title, max: MAX_TEXT.title })
			),
		new Djs.LabelBuilder().setLabel(ul("wizard.message")).setTextInputComponent(
			textInput("description", {
				value: panel?.description,
				max: MAX_TEXT.description,
				style: Djs.TextInputStyle.Paragraph,
				// It may have been removed from the message
				required: !ticket,
			})
		),
		threadName,
		rolesLabel,
		channelLabel(ul, panel?.channel)
	);
}

export function fieldModal(ul: Translation, target: string, field?: TemplateModals) {
	return new Djs.ModalBuilder()
		.setCustomId(`${ID.field}:${target}`)
		.setTitle(ul(target === NEW_FIELD ? "wizard.field.add" : "wizard.field.edit"))
		.addLabelComponents(
			new Djs.LabelBuilder()
				.setLabel(ul("wizard.field.name"))
				.setTextInputComponent(textInput("name", { value: field?.name, max: 45 })),
			new Djs.LabelBuilder()
				.setLabel(ul("wizard.field.id.label"))
				.setDescription(ul("wizard.field.id.help", { example: "{{id}}" }))
				.setTextInputComponent(
					textInput("id", { value: field?.id, max: 100, required: false })
				),
			new Djs.LabelBuilder()
				.setLabel(ul("wizard.field.description.label"))
				.setDescription(ul("wizard.field.description.help"))
				.setTextInputComponent(
					textInput("description", {
						value: field?.description,
						max: 100,
						required: false,
					})
				),
			new Djs.LabelBuilder()
				.setLabel(ul("wizard.field.type"))
				.setRadioGroupComponent((group) =>
					group.setCustomId("type").addOptions(
						TEMPLATE_TYPES.map((type) => ({
							label: ul(`field.${type}`),
							value: type,
							default: type === (field?.type ?? "short"),
						}))
					)
				),
			new Djs.LabelBuilder()
				.setLabel(ul("wizard.field.required"))
				.setCheckboxComponent((checkbox) =>
					checkbox.setCustomId("required").setDefault(field?.required ?? false)
				)
		);
}

export function choicesModal(ul: Translation, target: string, field: TemplateModals) {
	return new Djs.ModalBuilder()
		.setCustomId(`${ID.choices}:${target}`)
		.setTitle(ul("wizard.choices.title"))
		.addLabelComponents((label) =>
			label
				.setLabel(ul("wizard.choices.label"))
				.setDescription(
					ul("wizard.choices.help", { max: MAX_CHOICES, length: MAX_CHOICE_LENGTH })
				)
				.setTextInputComponent(
					textInput("choices", {
						value: field.options?.join("\n"),
						max: 4000,
						style: Djs.TextInputStyle.Paragraph,
					})
				)
		);
}

/** Return an error if the choices are refused */
export function readChoices(
	{ fields }: Djs.ModalSubmitInteraction,
	field: TemplateModals,
	ul: Translation
): string | undefined {
	const lines = fields.getTextInputValue("choices").split("\n");
	const options = [...new Set(lines.map((line) => line.trim()).filter(Boolean))];
	const isValid =
		options.length > 0 &&
		options.length <= MAX_CHOICES &&
		options.every((option) => option.length <= MAX_CHOICE_LENGTH);
	if (!isValid)
		return ul("wizard.choices.error", { max: MAX_CHOICES, length: MAX_CHOICE_LENGTH });
	field.options = options;
}

export function optionsModal(ul: Translation, { ticket }: TicketSession) {
	return new Djs.ModalBuilder()
		.setCustomId(ID.options)
		.setTitle(ul("wizard.options.title"))
		.addLabelComponents(
			new Djs.LabelBuilder()
				.setLabel(ul("wizard.options.welcome.label"))
				.setDescription(ul("wizard.options.welcome.help", { example: "{{nickname}}" }))
				.setTextInputComponent(
					textInput("welcome", {
						value: ticket.welcome,
						max: 2000,
						style: Djs.TextInputStyle.Paragraph,
						required: false,
					})
				),
			new Djs.LabelBuilder()
				.setLabel(ul("wizard.options.maxOpen.label"))
				.setDescription(ul("wizard.options.maxOpen.help"))
				.setTextInputComponent(
					textInput("maxOpen", {
						value: ticket.maxOpen?.toString(),
						max: 2,
						required: false,
					})
				),
			new Djs.LabelBuilder()
				.setLabel(ul("wizard.options.logs.label"))
				.setDescription(ul("wizard.options.logs.help"))
				.setChannelSelectMenuComponent((menu) =>
					menu
						.setCustomId("logs")
						.setChannelTypes(Djs.ChannelType.GuildText)
						.setRequired(false)
						.setMinValues(0)
						.setDefaultChannels(ticket.logs ? [ticket.logs] : [])
				),
			new Djs.LabelBuilder()
				.setLabel(ul("wizard.options.transcript.label"))
				.setDescription(ul("wizard.options.transcript.help"))
				.setCheckboxComponent((checkbox) =>
					checkbox.setCustomId("transcript").setDefault(!!ticket.transcript)
				),
			new Djs.LabelBuilder()
				.setLabel(ul("wizard.options.ping.label"))
				.setDescription(ul("wizard.options.ping.help"))
				.setCheckboxComponent((checkbox) =>
					checkbox.setCustomId("ping").setDefault(!!ticket.ping)
				)
		);
}

/** Return an error if an answer is refused: the other ones are still applied */
export function readOptions(
	{ fields, guild, client }: Djs.ModalSubmitInteraction,
	ticket: Ticket,
	ul: Translation
): string | undefined {
	const errors: string[] = [];
	ticket.welcome = fields.getTextInputValue("welcome").trim() || undefined;
	ticket.ping = fields.getCheckbox("ping");

	const maxOpen = fields.getTextInputValue("maxOpen").trim();
	if (/^\d*$/.test(maxOpen)) ticket.maxOpen = Number(maxOpen) || undefined;
	else errors.push(ul("wizard.options.error.maxOpen"));

	const id = fields.getSelectedChannels("logs")?.firstKey();
	const channel = id && guild?.channels.cache.get(id);
	if (!id) ticket.logs = undefined;
	else if (
		channel &&
		isTextChannel(channel) &&
		channel
			.permissionsFor(client.user)
			?.has([
				Djs.PermissionFlagsBits.ViewChannel,
				Djs.PermissionFlagsBits.SendMessages,
				Djs.PermissionFlagsBits.EmbedLinks,
				Djs.PermissionFlagsBits.AttachFiles,
			])
	)
		ticket.logs = id;
	else errors.push(ul("wizard.options.error.logs", { channel: `<#${id}>` }));

	const transcript = fields.getCheckbox("transcript");
	ticket.transcript = transcript && !!ticket.logs;
	if (transcript && !ticket.logs) errors.push(ul("wizard.options.error.transcript"));
	else if (transcript && !canReadMessages(client))
		errors.push(ul("wizard.options.error.intent"));
	return errors.join("\n") || undefined;
}

/** Check what would prevent the ticket from being opened */
export function ticketError(ul: Translation, { ticket }: TicketSession) {
	const field = ticket.fields.find(needsChoices);
	return field && ul("wizard.choices.missing", { field: field.name });
}

function optionsSummary(ul: Translation, ticket: Ticket) {
	const { welcome, maxOpen, logs, transcript, ping } = ticket;
	const options = [
		ping && ul("wizard.options.ping.label"),
		maxOpen && ul("wizard.options.maxOpen.short", { max: maxOpen }),
		logs && `${ul("wizard.options.logs.label")} <#${logs}>`,
		transcript && ul("wizard.options.transcript.label"),
		welcome && ul("wizard.options.welcome.label"),
	].filter(Boolean);
	return options.length ? options.join(" · ") : ul("wizard.options.none");
}

export function needsChoices({ type, options }: TemplateModals) {
	return type === "choice" && !options?.length;
}

function fieldText(ul: Translation, field: TemplateModals, maxChoices: number) {
	const details = [`\`{{${truncate(field.id, 100)}}}\``, ul(`field.${field.type}`)];
	if (field.required) details.push(ul("wizard.field.required"));
	const lines = [`**${truncate(field.name, 45)}** — ${details.join(" · ")}`];
	if (field.description) lines.push(`-# ${truncate(field.description, 100)}`);
	if (needsChoices(field)) lines.push(`⚠️ ${ul("wizard.choices.empty")}`);
	else if (field.type === "choice" && field.options)
		lines.push(truncate(field.options.join(", "), maxChoices));
	return lines.join("\n");
}

export function ticketView(ul: Translation, session: TicketSession) {
	const { ticket, panel, mode } = session;
	// The texts of a message can't exceed 4000 characters in total
	const heading = [`## ${truncate(panel.title || "Ticket", MAX_TEXT.title)}`];
	if (panel.description) heading.push(truncate(panel.description, 500));
	const infos = [
		`**${ul("wizard.threadName.label")}** : \`${truncate(ticket.threadName, 200)}\``,
		`**${ul("wizard.roles.label")}** : ${ticket.roles
			.slice(0, MAX_SELECTED_ROLES)
			.map((id) => `<@&${id}>`)
			.join(" ")}`,
	];
	if (panel.channel)
		infos.push(`**${ul("wizard.channel.label")}** : <#${panel.channel}>`);
	if (mode === "create")
		infos.push(`**${ul("wizard.templateChannel")}** : <#${session.templateChannel}>`);
	infos.push(`**${ul("wizard.options.title")}** : ${optionsSummary(ul, ticket)}`);
	const unknown = unknownVariables(
		`${ticket.threadName} ${ticket.welcome ?? ""}`,
		ticket.fields.map((field) => field.id)
	);
	if (unknown.length)
		infos.push(
			`⚠️ ${ul("wizard.unknownVariables", { variables: truncate(unknown.join(", "), 200) })}`
		);

	const container = new Djs.ContainerBuilder()
		.addSectionComponents((section) =>
			section
				.addTextDisplayComponents((text) => text.setContent(heading.join("\n")))
				.setButtonAccessory(button(ID.general, ul("wizard.edit")))
		)
		.addTextDisplayComponents((text) => text.setContent(infos.join("\n")))
		.addSeparatorComponents((separator) => separator)
		.addTextDisplayComponents((text) =>
			text.setContent(
				`### ${ul("wizard.fields", { count: ticket.fields.length, max: MAX_FIELDS })}`
			)
		);

	ticket.fields.forEach((field, index) => {
		if (index) container.addSeparatorComponents((separator) => separator);
		const edit = button(`${ID.show}:${index}`, ul("wizard.edit"));
		if (needsChoices(field)) edit.setStyle(Djs.ButtonStyle.Primary);
		container.addSectionComponents((section) =>
			section
				.addTextDisplayComponents((text) => text.setContent(fieldText(ul, field, 100)))
				.setButtonAccessory(edit)
		);
	});

	// 35 components at most with the feedback, for a maximum of 40
	container.addSeparatorComponents((separator) => separator);
	addFeedback(container, session);
	container.addActionRowComponents<Djs.ButtonBuilder>(
		(row) =>
			row.addComponents(
				button(ID.add, ul("wizard.field.add"), Djs.ButtonStyle.Primary).setDisabled(
					ticket.fields.length >= MAX_FIELDS
				),
				button(ID.options, ul("wizard.options.title")),
				button(
					ID.view,
					ul(mode === "create" ? "wizard.panel.open" : "wizard.panel.resend")
				)
			),
		(row) =>
			row.addComponents(
				button(
					ID.save,
					ul(mode === "create" ? "wizard.create" : "wizard.save"),
					Djs.ButtonStyle.Success
				),
				button(ID.cancel, ul("wizard.cancel"), Djs.ButtonStyle.Danger)
			)
	);
	return container;
}

/** Everything that can be done with a field */
export function fieldView(ul: Translation, session: TicketSession, index: number) {
	const field = session.ticket.fields[index];
	const container = new Djs.ContainerBuilder().addTextDisplayComponents((text) =>
		text.setContent(`### ${ul("wizard.field.edit")}\n${fieldText(ul, field, 3000)}`)
	);
	addFeedback(container, session);
	const buttons = [button(`${ID.edit}:${index}`, ul("wizard.field.name"))];
	if (field.type === "choice")
		buttons.push(
			button(`${ID.choices}:${index}`, ul("wizard.choices.title")).setStyle(
				needsChoices(field) ? Djs.ButtonStyle.Primary : Djs.ButtonStyle.Secondary
			)
		);
	buttons.push(
		button(`${ID.remove}:${index}`, ul("wizard.remove"), Djs.ButtonStyle.Danger),
		button(ID.back, ul("wizard.back"))
	);
	return container.addActionRowComponents<Djs.ButtonBuilder>((row) =>
		row.addComponents(buttons)
	);
}
