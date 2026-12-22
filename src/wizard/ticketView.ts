import * as Djs from "discord.js";

import {
	DEFAULT_VARIABLES,
	MAX_FIELDS,
	TEMPLATE_TYPES,
	type TemplateModals,
	type Ticket,
} from "../interface";
import { MAX_TEXT } from "../tickets/panel";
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

export function ticketView(ul: Translation, session: TicketSession) {
	const { ticket, panel, mode } = session;
	// The texts of a message can't exceed 4000 characters in total
	const heading = [`## ${truncate(panel.title || "Ticket", MAX_TEXT.title)}`];
	if (panel.description) heading.push(truncate(panel.description, 1000));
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
	addFeedback(container, session);
	container.addActionRowComponents<Djs.ButtonBuilder>((row) =>
		row.addComponents(
			button(ID.add, ul("wizard.field.add"), Djs.ButtonStyle.Primary).setDisabled(
				ticket.fields.length >= MAX_FIELDS
			),
			button(ID.ping, ul(ticket.ping ? "wizard.ping.on" : "wizard.ping.off")),
			button(
				ID.view,
				ul(mode === "create" ? "wizard.panel.open" : "wizard.panel.resend")
			),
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
