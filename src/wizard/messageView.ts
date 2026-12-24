/**
 * @module wizard/messageView
 * @desc The pages to edit the public message: its preview, a menu to choose what to edit,
 * and the buttons. The preview is the only frame, so that it can't be mistaken for the wizard
 */
import * as Djs from "discord.js";

import { buildPanel, type Panel, textLength } from "../tickets/panel";
import { button, feedback, ID, type Session, type Translation, truncate } from "./ui";

/** Leaves room for the texts of the wizard in the 4000 characters of the message */
const MAX_PREVIEW = 2500;
const MAX_ANSWER_PREVIEW = 300;
const MAX_ITEM_LABEL = 80;
/** Limit of Discord for a "…" menu */
const MAX_ITEMS = 8;

export interface MenuOption {
	/** Id of the action, as if the option was a button */
	value: string;
	label: string;
	description?: string;
	emoji?: Djs.APIMessageComponentEmoji;
}

interface Page {
	/** Different on each page: the choice of the previous one must not stay selected */
	name: string;
	placeholder: string;
	options: MenuOption[];
	buttons: Djs.ButtonBuilder[];
	/** Actions of the "…" menu */
	removable: { id: string; label: string }[];
	removeLabel: string;
}

export function messageView(ul: Translation, session: Session, page: Page) {
	const row = () => new Djs.ActionRowBuilder<Djs.MessageActionRowComponentBuilder>();
	const { channel } = session.panel;
	const caption = `-# ${ul("wizard.panel.preview")}${channel ? ` → <#${channel}>` : ""}`;
	const message = feedback(session);
	const removeMenus = overflowMenus(page);
	// Only with more than 8 types: everything would not fit in the 40 components
	const isFull = removeMenus.length > 1;
	return [
		new Djs.TextDisplayBuilder().setContent(caption),
		preview(isFull ? { ...session.panel, faq: undefined } : session.panel),
		...(message ? [message] : []),
		// Discord refuses an empty menu
		...(page.options.length ? [row().addComponents(partsMenu(page))] : []),
		row().addComponents(...page.buttons, ...removeMenus),
	];
}

function preview(panel: Panel) {
	const faq = panel.faq?.map(({ question, answer }) => ({
		question,
		answer: truncate(answer, MAX_ANSWER_PREVIEW),
	}));
	const left = MAX_PREVIEW - textLength({ title: "", types: [], faq });
	const description = panel.description && truncate(panel.description, left);
	return buildPanel({ ...panel, description, faq }, { preview: true });
}

function partsMenu({ name, placeholder, options }: Page) {
	return (
		new Djs.StringSelectMenuBuilder()
			.setCustomId(`${ID.part}:${name}`)
			.setPlaceholder(placeholder)
			// Closing a modal keeps the choice: it must be cleared to be selected again
			.setMinValues(0)
			.addOptions(
				options.map(({ description, ...option }) => ({
					...option,
					// Discord refuses an empty description
					description: description
						? truncate(description.replace(/\s+/g, " "), 100)
						: undefined,
				}))
			)
	);
}

function overflowMenus({ removable, removeLabel }: Page) {
	const menus: Djs.OverflowMenuBuilder[] = [];
	for (let i = 0; i < removable.length; i += MAX_ITEMS) {
		const items = removable
			.slice(i, i + MAX_ITEMS)
			.map(({ id, label }) =>
				new Djs.MenuActionItemBuilder()
					.setCustomId(id)
					.setLabel(truncate(label, MAX_ITEM_LABEL))
					.setEmoji({ name: "🗑️" })
					.setStyle(Djs.MenuActionItemStyle.Danger)
			);
		menus.push(
			new Djs.OverflowMenuBuilder().addGroups((group) =>
				group.setLabel(removeLabel).addComponents(items)
			)
		);
	}
	return menus;
}

export function backButton(ul: Translation) {
	return button(ID.view, ul("wizard.back"));
}
