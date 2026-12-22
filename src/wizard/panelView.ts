import * as Djs from "discord.js";

import { MAX_CHOICES } from "../interface";
import {
	BUTTON_STYLES,
	buildPanel,
	defaultType,
	MAX_TEXT,
	MAX_TYPES,
	type Panel,
	type PanelButtonStyle,
	type PanelType,
	toEmoji,
} from "../tickets/panel";
import {
	fetchTemplate,
	formatRef,
	isTemplate,
	parseRef,
	templateName,
} from "../tickets/template";
import { formatColor, parseColor } from "../utils/color";
import {
	addFeedback,
	button,
	channelLabel,
	ID,
	type Session,
	type Translation,
	textInput,
	truncate,
} from "./ui";

/** Upload limit of the bots */
const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
const IMAGES = ["thumbnail", "image"] as const;
const MAX_TYPE_LABEL = 80;
/** Leaves room for the texts of the wizard in the 4000 characters of the message */
const MAX_PREVIEW = 2500;

export function contentModal(ul: Translation, panel: Panel) {
	return new Djs.ModalBuilder()
		.setCustomId(ID.content)
		.setTitle(ul("wizard.panel.content"))
		.addLabelComponents(
			new Djs.LabelBuilder()
				.setLabel(ul("wizard.name"))
				.setTextInputComponent(
					textInput("title", { value: panel.title, max: MAX_TEXT.title })
				),
			new Djs.LabelBuilder().setLabel(ul("wizard.message")).setTextInputComponent(
				textInput("description", {
					value: panel.description,
					max: MAX_TEXT.description,
					style: Djs.TextInputStyle.Paragraph,
					required: false,
				})
			),
			new Djs.LabelBuilder()
				.setLabel(ul("wizard.panel.footer.label"))
				.setDescription(ul("wizard.panel.footer.help"))
				.setTextInputComponent(
					textInput("footer", {
						value: panel.footer,
						max: MAX_TEXT.footer,
						required: false,
					})
				),
			channelLabel(ul, panel.channel)
		);
}

export function readContent({ fields }: Djs.ModalSubmitInteraction, panel: Panel) {
	panel.title = fields.getTextInputValue("title");
	panel.description = fields.getTextInputValue("description") || undefined;
	panel.footer = fields.getTextInputValue("footer") || undefined;
	panel.channel = fields.getSelectedChannels("channel", true).firstKey();
}

export function lookModal(ul: Translation, panel: Panel) {
	const modal = new Djs.ModalBuilder()
		.setCustomId(ID.look)
		.setTitle(ul("wizard.panel.look"))
		.addLabelComponents(
			new Djs.LabelBuilder()
				.setLabel(ul("wizard.panel.color.label"))
				.setDescription(ul("wizard.panel.color.help"))
				.setTextInputComponent(
					textInput("color", {
						value: panel.color === undefined ? undefined : formatColor(panel.color),
						max: 30,
						required: false,
					})
				),
			...IMAGES.map((key) =>
				new Djs.LabelBuilder()
					.setLabel(ul(`wizard.panel.${key}.label`))
					.setDescription(ul(`wizard.panel.${key}.help`))
					.setFileUploadComponent((upload) =>
						upload
							.setCustomId(key)
							.setFileTypes("image")
							.setMinValues(0)
							.setMaxValues(1)
							.setRequired(false)
					)
			)
		);
	const removable = IMAGES.filter((key) => panel[key]);
	if (removable.length)
		modal.addLabelComponents(
			new Djs.LabelBuilder()
				.setLabel(ul("wizard.panel.removeImages"))
				.setCheckboxGroupComponent((group) =>
					group
						.setCustomId("remove")
						.setRequired(false)
						.setMinValues(0)
						.setMaxValues(removable.length)
						.addOptions(
							removable.map((key) => ({
								label: ul(`wizard.panel.${key}.label`),
								value: key,
							}))
						)
				)
		);
	return modal;
}

/** Return an error if an answer is refused: the other ones are still applied */
export function readLook(
	{ fields }: Djs.ModalSubmitInteraction,
	panel: Panel,
	ul: Translation
): string | undefined {
	const removed = fields.fields.has("remove") ? fields.getCheckboxGroup("remove") : [];
	let error: string | undefined;
	for (const key of IMAGES) {
		if (removed.includes(key)) panel[key] = undefined;
		const file = fields.getUploadedFiles(key)?.first();
		if (!file) continue;
		if (!file.contentType?.startsWith("image/") || file.size > MAX_IMAGE_SIZE)
			error = ul("wizard.panel.error.image");
		else panel[key] = file.url;
	}

	const input = fields.getTextInputValue("color").trim();
	const color = parseColor(input);
	if (input && color === undefined) return ul("wizard.panel.error.color");
	panel.color = color;
	return error;
}

export function typeModal(ul: Translation, { types }: Panel, index: number) {
	const type = types[index];
	return new Djs.ModalBuilder()
		.setCustomId(`${ID.type}:${index}`)
		.setTitle(ul("wizard.types.edit"))
		.addLabelComponents(
			new Djs.LabelBuilder()
				.setLabel(ul("wizard.types.label"))
				.setTextInputComponent(
					textInput("label", { value: type.label, max: MAX_TYPE_LABEL })
				),
			new Djs.LabelBuilder()
				.setLabel(ul("wizard.panel.emoji.label"))
				.setDescription(ul("wizard.panel.emoji.help"))
				.setTextInputComponent(
					textInput("emoji", { value: type.emoji, max: 100, required: false })
				),
			new Djs.LabelBuilder()
				.setLabel(ul("wizard.panel.style.label"))
				.setRadioGroupComponent((group) =>
					group.setCustomId("style").addOptions(
						BUTTON_STYLES.map((style) => ({
							label: ul(`wizard.panel.style.${style}`),
							value: String(style),
							default: style === type.style,
						}))
					)
				),
			new Djs.LabelBuilder()
				.setLabel(ul("wizard.types.description.label"))
				.setDescription(ul("wizard.types.description.help"))
				.setTextInputComponent(
					textInput("description", {
						value: type.description,
						max: 100,
						required: false,
					})
				)
		);
}

/** Return an error if an answer is refused: the other ones are still applied */
export async function readType(
	{ fields, guild }: Djs.ModalSubmitInteraction,
	{ types }: Panel,
	index: number,
	ul: Translation
): Promise<string | undefined> {
	const type = types[index];
	if (!type) return;
	type.label = fields.getTextInputValue("label");
	type.description = fields.getTextInputValue("description") || undefined;
	type.style = Number(fields.getRadioGroup("style", true)) as PanelButtonStyle;
	const input = fields.getTextInputValue("emoji").trim();
	const emoji = input && (await findEmoji(input, guild));
	if (emoji === undefined) return ul("wizard.panel.error.emoji");
	type.emoji = emoji || undefined;
}

/** Without the type being created, no one could open its ticket */
function canRemove({ types }: Panel, { ref }: PanelType) {
	return !!ref && types.length > 1;
}

/** Only from the message: the template is kept */
export function removeType(panel: Panel, messageId: string) {
	const index = panel.types.findIndex(({ ref }) => ref?.messageId === messageId);
	if (index >= 0 && canRemove(panel, panel.types[index])) panel.types.splice(index, 1);
}

function isUsed({ types }: Panel, messageId: string) {
	return types.some(({ ref }) => ref?.messageId === messageId);
}

/** Propose the templates pinned in the channels of the known ones, or any other by its link */
export async function addTypeModal(
	ul: Translation,
	guild: Djs.Guild,
	panel: Panel,
	channelIds: (string | undefined)[]
) {
	const known = panel.types.map(({ ref }) => ref?.channelId);
	const channels = [...new Set([...channelIds, ...known])]
		.map((id) => id && guild.channels.cache.get(id))
		.filter((channel) => channel instanceof Djs.TextChannel)
		// The modal must be opened in less than 3 seconds
		.slice(0, 3);
	const pins = await Promise.all(
		channels.map((channel) =>
			channel.messages
				.fetchPins()
				.then(({ items }) => items.map(({ message }) => message))
				.catch((error) => {
					console.error(error);
					return [];
				})
		)
	);
	const templates = pins
		.flat()
		.filter((message) => isTemplate(message) && !isUsed(panel, message.id))
		.slice(0, MAX_CHOICES);

	const modal = new Djs.ModalBuilder()
		.setCustomId(ID.addType)
		.setTitle(ul("wizard.types.add"));
	if (templates.length)
		modal.addLabelComponents(
			new Djs.LabelBuilder()
				.setLabel(ul("wizard.types.template"))
				.setStringSelectMenuComponent((menu) =>
					menu
						.setCustomId("template")
						.setRequired(false)
						.addOptions(
							templates.map((message) => ({
								label: truncate(templateName(message) || "Ticket", 100),
								description: truncate(`#${message.channel.name}`, 100),
								value: formatRef({
									channelId: message.channelId,
									messageId: message.id,
								}),
							}))
						)
				)
		);
	return modal.addLabelComponents(
		new Djs.LabelBuilder()
			.setLabel(ul("wizard.types.link.label"))
			.setDescription(ul("wizard.types.link.help"))
			.setTextInputComponent(
				textInput("link", { max: 200, required: templates.length === 0 })
			)
	);
}

export async function readAddedType(
	{ fields, guild }: Djs.ModalSubmitInteraction,
	panel: Panel,
	ul: Translation
): Promise<string | undefined> {
	const link = fields.getTextInputValue("link").trim();
	const [, guildId, channelId, messageId] =
		/\/channels\/(\d+)\/(\d+)\/(\d+)/.exec(link) ?? [];
	const [selected] = fields.fields.has("template")
		? fields.getStringSelectValues("template")
		: [];
	const ref = link ? channelId && { channelId, messageId } : parseRef(selected);
	const isHere = !link || guildId === guild?.id;
	const template = ref && isHere && guild && (await fetchTemplate(ref, guild));
	if (!ref || !template) return ul("wizard.types.error.notFound");
	if (isUsed(panel, ref.messageId)) return ul("wizard.types.error.used");
	if (panel.types.length >= MAX_TYPES) return ul("wizard.types.error.tooMany");
	const label = templateName(template) || ul("modal.button");
	panel.types.push(defaultType(truncate(label, MAX_TYPE_LABEL), ref));
}

/** Discord refuses the whole message if the emoji of a button is not valid */
async function findEmoji(input: string, guild: Djs.Guild | null) {
	if (/^(?:\p{RGI_Emoji}|\p{Extended_Pictographic})$/v.test(input)) return input;
	// Written as <:name:id>, :name: or name
	const [, name, id] = /^(?:<a?)?:?(\w+)(?::(\d+)>|:)?$/.exec(input) ?? [];
	if (!name || !guild) return;
	const emojis = await guild.emojis.fetch();
	return (id ? emojis.get(id) : emojis.find((emoji) => emoji.name === name))?.toString();
}

/** A preview of the public message, and the buttons to edit it */
export function panelView(ul: Translation, session: Session) {
	const { panel, mode } = session;
	const controls = new Djs.ContainerBuilder();
	addFeedback(controls, session);
	controls.addTextDisplayComponents((text) =>
		text.setContent(
			`-# ${ul("wizard.panel.preview")}${panel.channel ? ` → <#${panel.channel}>` : ""}`
		)
	);
	controls.addActionRowComponents<Djs.ButtonBuilder>((row) =>
		row.addComponents(
			button(ID.content, ul("wizard.panel.content"), Djs.ButtonStyle.Primary),
			button(ID.look, ul("wizard.panel.look"), Djs.ButtonStyle.Primary),
			button(
				ID.types,
				ul("wizard.types.open", { number: panel.types.length }),
				Djs.ButtonStyle.Primary
			)
		)
	);

	const back = button(ID.view, ul("wizard.back"));
	const actions = {
		create: [button(ID.save, ul("wizard.create"), Djs.ButtonStyle.Success), back],
		template: [button(ID.send, ul("wizard.send"), Djs.ButtonStyle.Success), back],
		panel: [
			button(ID.save, ul("wizard.save"), Djs.ButtonStyle.Success),
			button(ID.cancel, ul("wizard.cancel"), Djs.ButtonStyle.Danger),
		],
	};
	controls.addActionRowComponents<Djs.ButtonBuilder>((row) =>
		row.addComponents(...actions[mode])
	);

	const description = panel.description && truncate(panel.description, MAX_PREVIEW);
	return [buildPanel({ ...panel, description }, { preview: true }), controls];
}

/** The types of tickets that can be opened from the public message */
export function typesView(ul: Translation, session: Session) {
	const { types, menu } = session.panel;
	const lines = [`## ${ul("wizard.types.title")}`, `-# ${ul("wizard.types.help")}`];
	// The preview of a menu can't be opened to read them
	if (menu)
		for (const { label, description } of types)
			if (description) lines.push(`- **${label}** : ${description}`);
	const container = new Djs.ContainerBuilder().addTextDisplayComponents((text) =>
		text.setContent(lines.join("\n"))
	);
	// Two buttons in a row are 3 components: with some text, 10 types would exceed the limit
	types.forEach((type, index) => {
		const edit = button(`${ID.type}:${index}`, type.label, type.style);
		if (type.emoji) edit.setEmoji(toEmoji(type.emoji));
		const remove = new Djs.ButtonBuilder()
			// Not the index: a double click would also remove the next type
			.setCustomId(`${ID.removeType}:${type.ref?.messageId ?? "new"}`)
			.setEmoji("🗑️")
			.setStyle(Djs.ButtonStyle.Secondary)
			.setDisabled(!canRemove(session.panel, type));
		container.addActionRowComponents<Djs.ButtonBuilder>((row) =>
			row.addComponents(edit, remove)
		);
	});
	addFeedback(container, session);
	return container.addActionRowComponents<Djs.ButtonBuilder>((row) =>
		row.addComponents(
			button(ID.addType, ul("wizard.types.add"), Djs.ButtonStyle.Primary).setDisabled(
				types.length >= MAX_TYPES
			),
			button(ID.menu, ul(menu ? "wizard.types.asMenu" : "wizard.types.asButtons")),
			button(ID.view, ul("wizard.back"))
		)
	);
}
