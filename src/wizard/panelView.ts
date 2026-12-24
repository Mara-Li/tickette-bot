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
	THUMBNAIL_SIZES,
	textLength,
	toEmoji,
} from "../tickets/panel";
import {
	fetchTemplate,
	formatRef,
	isTemplate,
	parseRef,
	templateName,
} from "../tickets/template";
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
/** What has its own button to be removed: a modal can't contain a button */
const REMOVABLE = ["color", ...IMAGES] as const;
const MAX_TYPE_LABEL = 80;
/** Leaves room for the texts of the wizard in the 4000 characters of the message */
const MAX_PREVIEW = 2300;
const MAX_ANSWER_PREVIEW = 300;
const MAX_SUMMARY = 80;

/** Limit of Discord for a message: the preview takes what the wizard doesn't use */
const MAX_COMPONENTS = 40;
/** Feedback, caption, 4 sections, separator and 2 buttons */
const PANEL_CONTROLS = 19;
/** Feedback, title, 3 sections and 2 buttons */
const LOOK_CONTROLS = 15;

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
	const imageLabel = (key: (typeof IMAGES)[number]) =>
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
			);
	const size = panel.thumbnailSize ?? Djs.ThumbnailSize.LargeResponsive;
	return new Djs.ModalBuilder()
		.setCustomId(ID.editLook)
		.setTitle(ul("wizard.panel.look"))
		.addLabelComponents(
			new Djs.LabelBuilder()
				.setLabel(ul("wizard.panel.color.label"))
				.setDescription(ul("wizard.panel.color.help"))
				.setColorPickerComponent((picker) => {
					picker.setCustomId("color").setRequired(false);
					return panel.color === undefined ? picker : picker.setDefaultColor(panel.color);
				}),
			imageLabel("thumbnail"),
			new Djs.LabelBuilder()
				.setLabel(ul("wizard.panel.thumbnailSize.label"))
				.setRadioGroupComponent((group) =>
					group.setCustomId("thumbnailSize").addOptions(
						THUMBNAIL_SIZES.map((value) => ({
							label: ul(`wizard.panel.thumbnailSize.${value}`),
							value: String(value),
							default: value === size,
						}))
					)
				),
			imageLabel("image")
		);
}

/** Return an error if an answer is refused: the other ones are still applied */
export function readLook(
	{ fields }: Djs.ModalSubmitInteraction,
	panel: Panel,
	ul: Translation
): string | undefined {
	panel.color = fields.getPickedColor("color") ?? undefined;
	panel.thumbnailSize = Number(fields.getRadioGroup("thumbnailSize", true));

	let error: string | undefined;
	for (const key of IMAGES) {
		const file = fields.getUploadedFiles(key)?.first();
		if (!file) continue;
		if (!file.contentType?.startsWith("image/") || file.size > MAX_IMAGE_SIZE)
			error = ul("wizard.panel.error.image");
		else panel[key] = file.url;
	}
	return error;
}

export function removeLook(panel: Panel, target: string) {
	const key = REMOVABLE.find((key) => key === target);
	if (key) panel[key] = undefined;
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
	{ guild, member }: Djs.ButtonInteraction<"cached">,
	panel: Panel,
	channelIds: (string | undefined)[]
) {
	const known = panel.types.map(({ ref }) => ref?.channelId);
	const channels = [...new Set([...channelIds, ...known])]
		.map((id) => id && guild.channels.cache.get(id))
		.filter((channel) => channel instanceof Djs.TextChannel)
		// The bot may see more channels than the member
		.filter((channel) =>
			channel.permissionsFor(member).has(Djs.PermissionFlagsBits.ViewChannel)
		)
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
/** Components of a message, including the ones inside others */
function countComponents(value: unknown): number {
	if (typeof value !== "object" || !value) return 0;
	return Object.values(value).reduce<number>(
		(total, child) => total + countComponents(child),
		"type" in value ? 1 : 0
	);
}

/** The message as it will be sent, with its caption. It can't use more components than the max */
function preview(ul: Translation, panel: Panel, max: number) {
	const faq = panel.faq?.map(({ question, answer }) => ({
		question,
		answer: truncate(answer, MAX_ANSWER_PREVIEW),
	}));
	const left = MAX_PREVIEW - textLength({ title: "", types: [], faq });
	const description = panel.description && truncate(panel.description, left);
	const build = (types: PanelType[]) =>
		buildPanel({ ...panel, description, faq, types }, { preview: true });

	let shown = panel.types.length;
	while (shown > 1 && countComponents(build(panel.types.slice(0, shown)).toJSON()) > max)
		shown--;

	const caption = [ul("wizard.panel.preview")];
	if (panel.channel) caption.push(`→ <#${panel.channel}>`);
	if (shown < panel.types.length)
		caption.push(`· ${ul("wizard.panel.partial", { shown, total: panel.types.length })}`);
	return {
		message: build(panel.types.slice(0, shown)),
		caption: `-# ${caption.join(" ")}`,
	};
}

function lookSummary(ul: Translation, panel: Panel) {
	const labels = REMOVABLE.filter((key) => panel[key] !== undefined).map((key) =>
		ul(`wizard.panel.${key}.label`)
	);
	return labels.join(" · ") || ul("wizard.panel.lookEmpty");
}

export function panelView(ul: Translation, session: Session) {
	const { panel, mode } = session;
	const { message, caption } = preview(ul, panel, MAX_COMPONENTS - PANEL_CONTROLS);
	const controls = new Djs.ContainerBuilder();
	addFeedback(controls, session);
	controls.addTextDisplayComponents((text) => text.setContent(caption));

	const types = panel.types.map(({ label }) => label).join(", ");
	const parts = [
		[ID.content, ul("wizard.panel.content"), panel.title],
		[ID.look, ul("wizard.panel.look"), lookSummary(ul, panel)],
		[ID.types, ul("wizard.types.title"), types],
		[
			ID.faq,
			ul("wizard.faq.label"),
			ul("wizard.faq.count", { count: panel.faq?.length ?? 0 }),
		],
	];
	for (const [id, name, summary] of parts)
		controls.addSectionComponents((section) =>
			section
				.addTextDisplayComponents((text) =>
					text.setContent(`**${name}**\n-# ${truncate(summary, MAX_SUMMARY)}`)
				)
				.setButtonAccessory(button(id, ul("wizard.edit")))
		);
	controls.addSeparatorComponents((separator) => separator);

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
	return [message, controls];
}

/** The color and the images, each one with a button to remove it */
export function lookView(ul: Translation, session: Session) {
	const { panel } = session;
	const { message, caption } = preview(ul, panel, MAX_COMPONENTS - LOOK_CONTROLS);
	const size =
		THUMBNAIL_SIZES.find((value) => value === panel.thumbnailSize) ?? THUMBNAIL_SIZES[0];
	const values = {
		color: () => Djs.inlineCode(`#${panel.color?.toString(16).padStart(6, "0")}`),
		thumbnail: () => ul(`wizard.panel.thumbnailSize.${size}`),
		image: () => "",
	};
	const removable = REMOVABLE.filter((key) => panel[key] !== undefined);
	const lines = [caption, `### ${ul("wizard.panel.look")}`];
	if (!removable.length) lines.push(ul("wizard.panel.lookEmpty"));

	const controls = new Djs.ContainerBuilder();
	addFeedback(controls, session);
	controls.addTextDisplayComponents((text) => text.setContent(lines.join("\n")));
	for (const key of removable) {
		const content = [`**${ul(`wizard.panel.${key}.label`)}**`, values[key]()];
		controls.addSectionComponents((section) =>
			section
				.addTextDisplayComponents((text) =>
					text.setContent(content.filter(Boolean).join(" : "))
				)
				.setButtonAccessory(
					new Djs.ButtonBuilder()
						.setCustomId(`${ID.removeLook}:${key}`)
						.setEmoji("🗑️")
						.setStyle(Djs.ButtonStyle.Secondary)
				)
		);
	}
	controls.addActionRowComponents<Djs.ButtonBuilder>((row) =>
		row.addComponents(
			button(ID.editLook, ul("wizard.edit"), Djs.ButtonStyle.Primary),
			button(ID.view, ul("wizard.back"))
		)
	);
	return [message, controls];
}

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
