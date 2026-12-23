/**
 * @module tickets/panel
 * @desc The public message, with a button or a menu to open the tickets.
 * There is no database: everything is read back from the message itself.
 */
import { extname } from "node:path";
import * as Djs from "discord.js";

import { formatRef, parseRef, type TemplateRef } from "./template";

export interface Panel {
	title: string;
	/** Markdown */
	description?: string;
	footer?: string;
	/** Unfolded by the members to read the answers */
	faq?: Question[];
	color?: number;
	/** Urls of the images */
	thumbnail?: string;
	thumbnailSize?: Djs.ThumbnailSize;
	image?: string;
	/** At least one */
	types: PanelType[];
	/** Placeholder of the menu. The types are displayed as buttons without it */
	menu?: string;
	channel?: string;
}

export interface Question {
	question: string;
	/** Markdown */
	answer: string;
}

/** A type of ticket that can be opened from the message */
export interface PanelType {
	/** Not set until the template is saved */
	ref?: TemplateRef;
	label: string;
	emoji?: string;
	/** Only for a button */
	style: PanelButtonStyle;
	/** Only for a menu */
	description?: string;
}

export const BUTTON_STYLES = [
	Djs.ButtonStyle.Primary,
	Djs.ButtonStyle.Secondary,
	Djs.ButtonStyle.Success,
	Djs.ButtonStyle.Danger,
] as const;

export type PanelButtonStyle = (typeof BUTTON_STYLES)[number];

/** They get smaller on the narrow screens */
export const THUMBNAIL_SIZES = [
	Djs.ThumbnailSize.LargeResponsive,
	Djs.ThumbnailSize.MediumResponsive,
	Djs.ThumbnailSize.Small,
] as const;

/** Limited by the 40 components of the wizard */
export const MAX_TYPES = 10;
export const MAX_QUESTIONS = 5;
const BUTTONS_PER_ROW = 5;

/** Total of the texts of a message */
export const MAX_MESSAGE = 4000;
export const MAX_TEXT = { title: 256, description: 3500, footer: 200 } as const;

export const OPEN_TICKET = "createTicket";

/** Ids of the components, to find them back in the message */
const COMPONENT = {
	title: 1001,
	description: 1002,
	footer: 1003,
	thumbnail: 1004,
	image: 1005,
} as const;

const TITLE_PREFIX = "## ";
const FOOTER_PREFIX = "-# ";
const DEFAULT_EMOJI = "📝";

export function defaultType(label: string, ref?: TemplateRef): PanelType {
	return { ref, label, emoji: DEFAULT_EMOJI, style: Djs.ButtonStyle.Primary };
}

export function defaultPanel(title: string, type: PanelType): Panel {
	return { title, types: [type] };
}

export function buildPanel(panel: Panel, { preview = false } = {}) {
	const container = new Djs.ContainerBuilder();
	if (panel.color !== undefined) container.setAccentColor(panel.color);

	const texts = [
		new Djs.TextDisplayBuilder()
			.setId(COMPONENT.title)
			.setContent(`${TITLE_PREFIX}${panel.title}`),
	];
	if (panel.description)
		texts.push(
			new Djs.TextDisplayBuilder()
				.setId(COMPONENT.description)
				.setContent(panel.description)
		);
	const { thumbnail, thumbnailSize, image } = panel;
	if (thumbnail)
		container.addSectionComponents((section) =>
			section.addTextDisplayComponents(...texts).setThumbnailAccessory((media) => {
				media.setId(COMPONENT.thumbnail).setURL(thumbnail);
				return thumbnailSize ? media.setSize(thumbnailSize) : media;
			})
		);
	else container.addTextDisplayComponents(...texts);

	if (image)
		container.addMediaGalleryComponents((gallery) =>
			gallery.setId(COMPONENT.image).addItems((item) => item.setURL(image))
		);
	const { faq } = panel;
	if (faq?.length)
		container.addCollapsibleComponents((collapsible) =>
			collapsible.addItems(
				faq.map(({ question, answer }) =>
					new Djs.CollapsibleItemBuilder()
						.setLabel(question)
						.addTextDisplayComponents((text) => text.setContent(answer))
				)
			)
		);
	if (panel.footer)
		container.addTextDisplayComponents((text) =>
			text.setId(COMPONENT.footer).setContent(`${FOOTER_PREFIX}${panel.footer}`)
		);

	return container.addActionRowComponents<Djs.MessageActionRowComponentBuilder>(
		...openRows(panel, preview)
	);
}

/** Discord doesn't say if the questions are counted: it is safer to do it */
export function textLength({ title, description = "", footer = "", faq = [] }: Panel) {
	const texts = faq.flatMap(({ question, answer }) => [question, answer]);
	texts.push(TITLE_PREFIX, title, description);
	if (footer) texts.push(FOOTER_PREFIX, footer);
	return texts.join("").length;
}

function openRows(
	{ types, menu }: Panel,
	preview: boolean
): Djs.ActionRowBuilder<Djs.MessageActionRowComponentBuilder>[] {
	const ids = types.map(({ ref }, index) => {
		if (preview) return `preview:${index}`;
		if (!ref) throw new Error("A type of ticket has no template");
		return formatRef(ref);
	});
	if (menu) {
		const select = new Djs.StringSelectMenuBuilder()
			.setCustomId(`${OPEN_TICKET}:menu`)
			.setPlaceholder(menu)
			// Allows to clear the choice, otherwise it can't be selected twice in a row
			.setMinValues(0)
			.setDisabled(preview)
			.addOptions(
				types.map(({ label, description, emoji }, index) => {
					const option = new Djs.StringSelectMenuOptionBuilder()
						.setValue(ids[index])
						.setLabel(label);
					if (description) option.setDescription(description);
					if (emoji) option.setEmoji(toEmoji(emoji));
					return option;
				})
			);
		return [
			new Djs.ActionRowBuilder<Djs.MessageActionRowComponentBuilder>().addComponents(
				select
			),
		];
	}
	const buttons = types.map(({ label, emoji, style }, index) => {
		const button = new Djs.ButtonBuilder()
			.setCustomId(`${OPEN_TICKET}:${ids[index]}`)
			.setLabel(label)
			.setStyle(style)
			.setDisabled(preview);
		return emoji ? button.setEmoji(toEmoji(emoji)) : button;
	});
	const rows: Djs.ActionRowBuilder<Djs.MessageActionRowComponentBuilder>[] = [];
	for (let i = 0; i < buttons.length; i += BUTTONS_PER_ROW)
		rows.push(
			new Djs.ActionRowBuilder<Djs.MessageActionRowComponentBuilder>().addComponents(
				buttons.slice(i, i + BUTTONS_PER_ROW)
			)
		);
	return rows;
}

export function toEmoji(emoji: string): Djs.APIMessageComponentEmoji {
	const custom = Djs.parseEmoji(emoji);
	if (!custom?.id) return { name: emoji };
	return { id: custom.id, name: custom.name, animated: custom.animated };
}

type AnyComponent = Djs.APIMessageComponent;

/** Every component of the message, whatever its depth */
function allComponents(message: Djs.Message): AnyComponent[] {
	const flatten = (component: AnyComponent): AnyComponent[] => {
		const children: AnyComponent[] = [];
		if ("components" in component) children.push(...component.components);
		if ("accessory" in component) children.push(component.accessory);
		return [component, ...children.flatMap(flatten)];
	};
	return message.components
		.map((component) => component.toJSON() as AnyComponent)
		.flatMap(flatten);
}

/** The oldest messages are embeds, with the ids of the template in their footer */
function legacyRef(message: Djs.Message) {
	return parseRef(message.embeds[0]?.footer?.text.replace(" : ", ":"));
}

/** The type of ticket chosen by a member */
export function selectedRef(
	interaction: Djs.ButtonInteraction | Djs.StringSelectMenuInteraction
) {
	if (interaction.isStringSelectMenu()) return parseRef(interaction.values[0]);
	const text = interaction.customId.slice(OPEN_TICKET.length + 1);
	return text ? parseRef(text) : legacyRef(interaction.message);
}

/** Every type of ticket that can be opened from a message */
function readTypes(message: Djs.Message, components: AnyComponent[]) {
	const types: PanelType[] = [];
	for (const component of components) {
		if (component.type === Djs.ComponentType.StringSelect) {
			if (component.custom_id !== `${OPEN_TICKET}:menu`) continue;
			for (const { value, label, description, emoji } of component.options)
				types.push({
					ref: parseRef(value),
					label,
					description,
					emoji: emojiText(emoji),
					style: Djs.ButtonStyle.Primary,
				});
		} else if (
			component.type === Djs.ComponentType.Button &&
			"custom_id" in component &&
			component.custom_id.split(":")[0] === OPEN_TICKET
		) {
			const { custom_id: customId, emoji, label = "", style } = component;
			const text = customId.slice(OPEN_TICKET.length + 1);
			// The emoji used to be a part of the label
			const oldEmoji = !emoji && label.startsWith(`${DEFAULT_EMOJI} `);
			types.push({
				ref: text ? parseRef(text) : legacyRef(message),
				label: oldEmoji ? label.slice(DEFAULT_EMOJI.length + 1) : label,
				emoji: oldEmoji ? DEFAULT_EMOJI : emojiText(emoji),
				style,
			});
		}
	}
	return types.filter(({ ref }) => ref);
}

function emojiText(emoji?: Djs.APIMessageComponentEmoji) {
	if (!emoji?.id) return emoji?.name;
	return `<${emoji.animated ? "a" : ""}:${emoji.name}:${emoji.id}>`;
}

/** Undefined if tickets can't be opened from this message */
export function readPanel(message: Djs.Message, buttonLabel: string): Panel | undefined {
	const components = allComponents(message);
	const types = readTypes(message, components);
	// An old embed may have lost its button
	const oldRef = legacyRef(message);
	if (!types.length && oldRef) types.push(defaultType(buttonLabel, oldRef));
	if (!types.length) return;
	const panel: Panel = { title: "", types, channel: message.channelId };

	const embed = message.embeds[0];
	if (embed) {
		panel.title = embed.title ?? "";
		panel.description = embed.description ?? undefined;
		panel.color = embed.color ?? undefined;
		panel.thumbnail = embed.thumbnail?.url;
		panel.image = embed.image?.url;
		return panel;
	}

	for (const component of components) {
		if (component.type === Djs.ComponentType.Container)
			panel.color = component.accent_color ?? undefined;
		else if (component.type === Djs.ComponentType.TextDisplay) {
			const { id, content } = component;
			if (id === COMPONENT.title) panel.title = content.slice(TITLE_PREFIX.length);
			else if (id === COMPONENT.description) panel.description = content;
			else if (id === COMPONENT.footer)
				panel.footer = content.slice(FOOTER_PREFIX.length);
		} else if (component.type === Djs.ComponentType.Thumbnail) {
			panel.thumbnail = component.media.url;
			panel.thumbnailSize = component.size;
		} else if (component.type === Djs.ComponentType.MediaGallery)
			panel.image = component.items[0]?.media.url;
		else if (component.type === Djs.ComponentType.Collapsible)
			panel.faq = component.items.map(({ label, components: [answer] }) => ({
				question: label,
				answer: "content" in answer ? answer.content : "",
			}));
		else if (component.type === Djs.ComponentType.StringSelect)
			panel.menu = component.placeholder;
	}
	return panel;
}

/** The urls of Discord expire: the images are always sent again with the message */
async function uploadImages(panel: Panel) {
	const uploaded = { ...panel };
	const files: Djs.AttachmentPayload[] = [];
	for (const key of ["thumbnail", "image"] as const) {
		const url = panel[key];
		if (!url) continue;
		const response = await fetch(url);
		if (!response.ok) throw new Error(`Unable to download ${url}: ${response.status}`);
		const name = `${key}${extname(new URL(url).pathname) || ".png"}`;
		files.push({ attachment: Buffer.from(await response.arrayBuffer()), name });
		uploaded[key] = `attachment://${name}`;
	}
	return { uploaded, files };
}

async function panelMessage(panel: Panel) {
	const { uploaded, files } = await uploadImages(panel);
	return {
		components: [buildPanel(uploaded)],
		files,
		flags: Djs.MessageFlags.IsComponentsV2,
		// Unlike in an embed, the mentions of a text component would ping
		allowedMentions: { parse: [] },
	} as const;
}

export async function sendPanel(guild: Djs.Guild, panel: Panel) {
	const channel = panel.channel && guild.channels.cache.get(panel.channel);
	if (!(channel instanceof Djs.TextChannel))
		throw new Error(`Channel ${panel.channel} is not a text channel`);
	return await channel.send(await panelMessage(panel));
}

/** Update the message, or send it again if its channel changed */
export async function updatePanel(message: Djs.Message<true>, panel: Panel) {
	if (panel.channel !== message.channelId) {
		const moved = await sendPanel(message.guild, panel);
		// The new message is sent: an error would make the user send it twice
		await message.delete().catch(console.error);
		return moved;
	}
	const options = await panelMessage(panel);
	// An embed must be removed to switch to the components
	const isEmbed = !message.flags.has(Djs.MessageFlags.IsComponentsV2);
	return await message.edit(
		isEmbed ? { ...options, content: null, embeds: [] } : options
	);
}
