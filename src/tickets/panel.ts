/**
 * @module tickets/panel
 * @desc The public message with the button to open a ticket.
 * There is no database: everything is read back from the message itself.
 */
import { extname } from "node:path";
import * as Djs from "discord.js";

export interface Panel {
	title: string;
	/** Markdown */
	description?: string;
	footer?: string;
	color?: number;
	/** Urls of the images */
	thumbnail?: string;
	image?: string;
	button: { label: string; emoji?: string; style: PanelButtonStyle };
	channel?: string;
}

export const BUTTON_STYLES = [
	Djs.ButtonStyle.Primary,
	Djs.ButtonStyle.Secondary,
	Djs.ButtonStyle.Success,
	Djs.ButtonStyle.Danger,
] as const;

export type PanelButtonStyle = (typeof BUTTON_STYLES)[number];

/** Where the template of the ticket is saved */
export interface TemplateRef {
	channelId: string;
	messageId: string;
}

/** The texts of a message can't exceed 4000 characters in total */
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

export function defaultPanel(title: string, buttonLabel: string): Panel {
	return {
		title,
		button: {
			label: buttonLabel,
			emoji: DEFAULT_EMOJI,
			style: Djs.ButtonStyle.Primary,
		},
	};
}

/** Without template, the button is only a preview */
export function buildPanel(panel: Panel, ref?: TemplateRef) {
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
	const { thumbnail, image, button } = panel;
	if (thumbnail)
		container.addSectionComponents((section) =>
			section
				.addTextDisplayComponents(...texts)
				.setThumbnailAccessory((media) =>
					media.setId(COMPONENT.thumbnail).setURL(thumbnail)
				)
		);
	else container.addTextDisplayComponents(...texts);

	if (image)
		container.addMediaGalleryComponents((gallery) =>
			gallery.setId(COMPONENT.image).addItems((item) => item.setURL(image))
		);
	if (panel.footer)
		container.addTextDisplayComponents((text) =>
			text.setId(COMPONENT.footer).setContent(`${FOOTER_PREFIX}${panel.footer}`)
		);

	const openTicket = new Djs.ButtonBuilder()
		.setCustomId(
			ref ? `${OPEN_TICKET}:${ref.channelId}:${ref.messageId}` : `${OPEN_TICKET}:preview`
		)
		.setLabel(button.label)
		.setStyle(button.style)
		.setDisabled(!ref);
	if (button.emoji) openTicket.setEmoji(button.emoji);
	return container.addActionRowComponents<Djs.ButtonBuilder>((row) =>
		row.addComponents(openTicket)
	);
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

function findButton(components: AnyComponent[]) {
	return components.find(
		(component): component is Djs.APIButtonComponentWithCustomId =>
			component.type === Djs.ComponentType.Button &&
			"custom_id" in component &&
			component.custom_id.split(":")[0] === OPEN_TICKET
	);
}

/**
 * Find the template of a ticket message.
 * The oldest messages are embeds, with the ids in their footer
 */
export function templateRef(message: Djs.Message): TemplateRef | undefined {
	const button = findButton(allComponents(message));
	const [, ...ids] = button?.custom_id.split(":") ?? [];
	const [channelId, messageId] = ids.length
		? ids
		: (message.embeds[0]?.footer?.text.split(" : ") ?? []);
	const snowflake = /^\d+$/;
	if (!snowflake.test(channelId) || !snowflake.test(messageId)) return;
	return { channelId, messageId };
}

function emojiText(emoji?: Djs.APIMessageComponentEmoji) {
	if (!emoji?.id) return emoji?.name;
	return `<${emoji.animated ? "a" : ""}:${emoji.name}:${emoji.id}>`;
}

export function readPanel(message: Djs.Message, buttonLabel: string): Panel {
	const components = allComponents(message);
	const panel = defaultPanel("", buttonLabel);
	panel.channel = message.channelId;

	const button = findButton(components);
	if (button) {
		const { emoji, label = "" } = button;
		// The emoji used to be a part of the label
		const oldEmoji = !emoji && label.startsWith(`${DEFAULT_EMOJI} `);
		panel.button = {
			label: oldEmoji ? label.slice(DEFAULT_EMOJI.length + 1) : label,
			emoji: oldEmoji ? DEFAULT_EMOJI : emojiText(emoji),
			style: button.style,
		};
	}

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
		} else if (component.type === Djs.ComponentType.Thumbnail)
			panel.thumbnail = component.media.url;
		else if (component.type === Djs.ComponentType.MediaGallery)
			panel.image = component.items[0]?.media.url;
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

async function panelMessage(panel: Panel, ref: TemplateRef) {
	const { uploaded, files } = await uploadImages(panel);
	return {
		components: [buildPanel(uploaded, ref)],
		files,
		flags: Djs.MessageFlags.IsComponentsV2,
		// Unlike in an embed, the mentions of a text component would ping
		allowedMentions: { parse: [] },
	} as const;
}

export async function sendPanel(guild: Djs.Guild, panel: Panel, ref: TemplateRef) {
	const channel = panel.channel && guild.channels.cache.get(panel.channel);
	if (!(channel instanceof Djs.TextChannel))
		throw new Error(`Channel ${panel.channel} is not a text channel`);
	return await channel.send(await panelMessage(panel, ref));
}

/** Update the message, or send it again if its channel changed */
export async function updatePanel(message: Djs.Message<true>, panel: Panel) {
	const ref = templateRef(message);
	if (!ref) throw new Error(`Message ${message.id} has no template`);
	if (panel.channel !== message.channelId) {
		const moved = await sendPanel(message.guild, panel, ref);
		await message.delete();
		return moved;
	}
	const options = await panelMessage(panel, ref);
	// An embed must be removed to switch to the components
	const isEmbed = !message.flags.has(Djs.MessageFlags.IsComponentsV2);
	return await message.edit(
		isEmbed ? { ...options, content: null, embeds: [] } : options
	);
}
