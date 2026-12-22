import * as Djs from "discord.js";

import {
	BUTTON_STYLES,
	buildPanel,
	MAX_TEXT,
	type Panel,
	type PanelButtonStyle,
} from "../tickets/panel";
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

export function buttonModal(ul: Translation, { button }: Panel) {
	return new Djs.ModalBuilder()
		.setCustomId(ID.button)
		.setTitle(ul("wizard.panel.button"))
		.addLabelComponents(
			new Djs.LabelBuilder()
				.setLabel(ul("wizard.panel.label"))
				.setTextInputComponent(textInput("label", { value: button.label, max: 80 })),
			new Djs.LabelBuilder()
				.setLabel(ul("wizard.panel.emoji.label"))
				.setDescription(ul("wizard.panel.emoji.help"))
				.setTextInputComponent(
					textInput("emoji", { value: button.emoji, max: 100, required: false })
				),
			new Djs.LabelBuilder()
				.setLabel(ul("wizard.panel.style.label"))
				.setRadioGroupComponent((group) =>
					group.setCustomId("style").addOptions(
						BUTTON_STYLES.map((style) => ({
							label: ul(`wizard.panel.style.${style}`),
							value: String(style),
							default: style === button.style,
						}))
					)
				)
		);
}

/** Return an error if an answer is refused: the other ones are still applied */
export async function readButton(
	{ fields, guild }: Djs.ModalSubmitInteraction,
	{ button }: Panel,
	ul: Translation
): Promise<string | undefined> {
	button.label = fields.getTextInputValue("label");
	button.style = Number(fields.getRadioGroup("style", true)) as PanelButtonStyle;
	const input = fields.getTextInputValue("emoji").trim();
	const emoji = input && (await findEmoji(input, guild));
	if (emoji === undefined) return ul("wizard.panel.error.emoji");
	button.emoji = emoji || undefined;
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
			button(ID.button, ul("wizard.panel.button"), Djs.ButtonStyle.Primary)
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
	return [buildPanel({ ...panel, description }), controls];
}
