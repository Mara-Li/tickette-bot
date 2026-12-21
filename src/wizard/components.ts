import * as Djs from "discord.js";

import {
	DEFAULT_VARIABLES,
	MAX_FIELDS,
	TEMPLATE_TYPES,
	type TemplateModals,
	type Ticket,
} from "../interface";
import type { ln } from "../locales";

type Translation = ReturnType<typeof ln>;

export interface Session {
	ticket: Ticket;
	/** The template message to update. Not set while creating a new ticket type */
	message?: Djs.Message;
	/** Shown once, on the next display of the panel */
	error?: string;
	/** Refused answers, to fill the modal again instead of losing them */
	rejected?: { target: string; field: TemplateModals };
	/** The ticket is being saved: a second click must be ignored */
	saving?: boolean;
}

/** Custom ids of the wizard. "edit", "remove" and "field" are followed by the field index */
export const ID = {
	new: "wizard:new",
	general: "wizard:general",
	add: "wizard:add",
	edit: "wizard:edit",
	remove: "wizard:remove",
	field: "wizard:field",
	ping: "wizard:ping",
	save: "wizard:save",
	cancel: "wizard:cancel",
} as const;

/** Target of the field modal when the field doesn't exist yet */
export const NEW_FIELD = "new";

const MAX_SELECTED_ROLES = 25;

function truncate(text: string, max: number) {
	return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function textInput(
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

/** The title, message and channel aren't saved in the template: only asked on creation */
export function generalModal(
	ul: Translation,
	guild: Djs.Guild | null,
	{ ticket, message }: Partial<Session> = {}
) {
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
		.setCustomId(ticket ? ID.general : ID.new)
		.setTitle(ul(message ? "wizard.title.edit" : "wizard.title.new"));
	if (message) return modal.addLabelComponents(threadName, rolesLabel);

	return modal.addLabelComponents(
		new Djs.LabelBuilder()
			.setLabel(ul("wizard.name"))
			.setTextInputComponent(textInput("name", { value: ticket?.name, max: 256 })),
		new Djs.LabelBuilder().setLabel(ul("wizard.message")).setTextInputComponent(
			textInput("description", {
				value: ticket?.description,
				max: 4000,
				style: Djs.TextInputStyle.Paragraph,
			})
		),
		threadName,
		rolesLabel,
		new Djs.LabelBuilder()
			.setLabel(ul("wizard.channel.label"))
			.setDescription(ul("wizard.channel.help"))
			.setChannelSelectMenuComponent((menu) =>
				menu
					.setCustomId("channel")
					.setChannelTypes(Djs.ChannelType.GuildText)
					.setDefaultChannels(ticket?.channel ? [ticket.channel] : [])
			)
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

/** Variables of the thread name that would be left as is, because nothing defines them */
function unknownVariables(ticket: Ticket) {
	const known = new Set<string>([
		...DEFAULT_VARIABLES,
		...ticket.fields.map((field) => field.id.toLowerCase()),
	]);
	const variables = [...ticket.threadName.matchAll(/{{([^{}]*)}}/g)];
	return variables
		.filter(([, name]) => !known.has(name.toLowerCase()))
		.map(([variable]) => variable);
}

function button(customId: string, label: string, style = Djs.ButtonStyle.Secondary) {
	return new Djs.ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style);
}

export function panel(ul: Translation, { ticket, message, error }: Session) {
	// The texts of a message can't exceed 4000 characters in total
	const heading = [`## ${truncate(ticket.name || "Ticket", 256)}`];
	if (ticket.description) heading.push(truncate(ticket.description, 1000));
	const infos = [
		`**${ul("wizard.threadName.label")}** : \`${truncate(ticket.threadName, 200)}\``,
		`**${ul("wizard.roles.label")}** : ${ticket.roles
			.slice(0, MAX_SELECTED_ROLES)
			.map((id) => `<@&${id}>`)
			.join(" ")}`,
	];
	if (ticket.channel)
		infos.push(`**${ul("wizard.channel.label")}** : <#${ticket.channel}>`);
	const unknown = unknownVariables(ticket);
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
		const details = [`\`{{${truncate(field.id, 100)}}}\``, ul(`field.${field.type}`)];
		if (field.required) details.push(ul("wizard.field.required"));
		const lines = [`**${truncate(field.name, 45)}** — ${details.join(" · ")}`];
		if (field.description) lines.push(`-# ${truncate(field.description, 100)}`);
		container
			.addTextDisplayComponents((text) => text.setContent(lines.join("\n")))
			.addActionRowComponents<Djs.ButtonBuilder>((row) =>
				row.addComponents(
					button(`${ID.edit}:${index}`, ul("wizard.edit")),
					button(`${ID.remove}:${index}`, ul("wizard.remove"))
				)
			);
	});

	container.addSeparatorComponents((separator) => separator);
	if (error) container.addTextDisplayComponents((text) => text.setContent(`❌ ${error}`));
	container.addActionRowComponents<Djs.ButtonBuilder>((row) =>
		row.addComponents(
			button(ID.add, ul("wizard.field.add"), Djs.ButtonStyle.Primary).setDisabled(
				ticket.fields.length >= MAX_FIELDS
			),
			button(ID.ping, ul(ticket.ping ? "wizard.ping.on" : "wizard.ping.off")),
			button(
				ID.save,
				ul(message ? "wizard.save" : "wizard.create"),
				Djs.ButtonStyle.Success
			),
			button(ID.cancel, ul("wizard.cancel"), Djs.ButtonStyle.Danger)
		)
	);
	return container;
}

/** Replace the panel once the wizard is over */
export function notice(content: string) {
	return new Djs.ContainerBuilder().addTextDisplayComponents((text) =>
		text.setContent(content)
	);
}
