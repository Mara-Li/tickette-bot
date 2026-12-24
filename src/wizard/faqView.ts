/**
 * @module wizard/faqView
 * @desc The questions that can be unfolded on the public message, before opening a ticket
 */
import * as Djs from "discord.js";

import { MAX_MESSAGE, MAX_QUESTIONS, type Panel, textLength } from "../tickets/panel";
import {
	addFeedback,
	button,
	ID,
	type Session,
	type Translation,
	textInput,
	truncate,
} from "./ui";

const MAX_QUESTION = 100;
const MAX_ANSWER = 1000;
const MAX_BUTTON_LABEL = 80;

export function faqView(ul: Translation, session: Session) {
	const { faq = [] } = session.panel;
	const container = new Djs.ContainerBuilder().addTextDisplayComponents((text) =>
		text.setContent(`## ${ul("wizard.faq.title")}\n-# ${ul("wizard.faq.help")}`)
	);
	faq.forEach(({ question }, index) => {
		container.addActionRowComponents<Djs.ButtonBuilder>((row) =>
			row.addComponents(
				button(`${ID.question}:${index}`, truncate(question, MAX_BUTTON_LABEL)),
				new Djs.ButtonBuilder()
					// With their number, a double click doesn't remove the next question
					.setCustomId(`${ID.removeQuestion}:${index}:${faq.length}`)
					.setEmoji("🗑️")
					.setStyle(Djs.ButtonStyle.Secondary)
			)
		);
	});
	addFeedback(container, session);
	return container.addActionRowComponents<Djs.ButtonBuilder>((row) =>
		row.addComponents(
			button(
				`${ID.question}:${faq.length}`,
				ul("wizard.faq.add"),
				Djs.ButtonStyle.Primary
			).setDisabled(faq.length >= MAX_QUESTIONS),
			button(ID.view, ul("wizard.back"))
		)
	);
}

/** The index after the last question adds a new one */
export function questionModal(ul: Translation, { faq = [] }: Panel, index: number) {
	const current = faq[index];
	return new Djs.ModalBuilder()
		.setCustomId(`${ID.question}:${index}`)
		.setTitle(ul(current ? "wizard.faq.edit" : "wizard.faq.add"))
		.addLabelComponents(
			new Djs.LabelBuilder()
				.setLabel(ul("wizard.faq.question"))
				.setTextInputComponent(
					textInput("question", { value: current?.question, max: MAX_QUESTION })
				),
			new Djs.LabelBuilder().setLabel(ul("wizard.faq.answer")).setTextInputComponent(
				textInput("answer", {
					value: current?.answer,
					max: MAX_ANSWER,
					style: Djs.TextInputStyle.Paragraph,
				})
			)
		);
}

export function readQuestion(
	{ fields }: Djs.ModalSubmitInteraction,
	panel: Panel,
	index: number,
	ul: Translation
) {
	panel.faq ??= [];
	if (index >= MAX_QUESTIONS || index > panel.faq.length) return;
	panel.faq[index] = {
		question: fields.getTextInputValue("question"),
		answer: fields.getTextInputValue("answer"),
	};
	return faqError(ul, panel);
}

export function removeQuestion({ faq = [] }: Panel, index: number, total: number) {
	if (total === faq.length) faq.splice(index, 1);
}

/** The questions share the 4000 characters of the message */
export function faqError(ul: Translation, panel: Panel) {
	if (panel.faq?.length && textLength(panel) > MAX_MESSAGE)
		return ul("wizard.faq.tooLong", { max: MAX_MESSAGE, length: textLength(panel) });
}
