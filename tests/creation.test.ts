import type { APIMessage } from "discord.js";
import { describe, expect } from "vitest";

import { type Bot, customIds, findComponent, test } from "./helpers/bot";
import {
	CONFIG,
	flatten,
	LOGS,
	MODS,
	PRIVATE,
	STAFF,
	TICKETS,
	textOf,
} from "./helpers/discord";
import { savedTicket } from "./helpers/tickets";

const GENERAL = {
	name: "Bug",
	description: "Signaler un bug",
	threadName: "{{type}} | {{nickname}}",
	roles: [STAFF],
	channel: [TICKETS],
};

async function startWizard(bot: Bot, general = {}, options = {}) {
	const { modal } = await bot.command("new", options);
	return (await bot.submit(modal, { ...GENERAL, ...general })).message;
}

async function addField(bot: Bot, wizard: APIMessage, answers = {}) {
	return await bot.fillFrom("wizard:add", wizard, { name: "Question", ...answers });
}

const saved = ({ discord }: Bot) => [...discord.messages.values()];

describe("/new", () => {
	test("saves the template, and sends the message with the button", async ({ bot }) => {
		const wizard = await startWizard(bot);
		await addField(bot, wizard, { id: "type", type: "short", required: true });
		await bot.click("wizard:save", wizard);

		const [template, panel, ...others] = saved(bot);
		expect(others).toEqual([]);
		expect(template).toMatchObject({
			channel_id: CONFIG,
			content: "__Template__ : Bug",
			pinned: true,
		});
		expect(savedTicket(bot.discord, template)).toMatchObject({
			threadName: "{{type}} | {{nickname}}",
			roles: [STAFF],
			fields: [{ id: "type", name: "Question", type: "short", required: true }],
		});
		expect(panel.channel_id).toBe(TICKETS);
		expect(textOf(panel)).toBe("## Bug\nSignaler un bug");
		expect(findComponent(panel, `createTicket:${CONFIG}:${template.id}`)).toMatchObject({
			label: "Créer un ticket",
		});
		expect(textOf(wizard)).toContain("Type de ticket créé");
	});

	test("saves only once on a double click", async ({ bot }) => {
		const wizard = await startWizard(bot);
		await Promise.all([
			bot.click("wizard:save", wizard),
			bot.click("wizard:save", wizard),
		]);
		expect(saved(bot)).toHaveLength(2);
	});

	test("saves nothing when cancelled", async ({ bot }) => {
		const wizard = await startWizard(bot);
		await bot.click("wizard:cancel", wizard);
		expect(textOf(wizard)).toContain("Annulé");
		expect(saved(bot)).toEqual([]);
	});

	test("saves the template in another channel", async ({ bot }) => {
		const wizard = await startWizard(bot, {}, { template_channel: LOGS });
		expect(textOf(wizard)).toContain(`**Salon du template** : <#${LOGS}>`);
		await bot.click("wizard:save", wizard);
		const [template, panel] = saved(bot);
		expect(template.channel_id).toBe(LOGS);
		expect(findComponent(panel, `createTicket:${LOGS}:${template.id}`)).toBeDefined();
	});

	test("refuses a template channel where the bot can't write", async ({ bot }) => {
		const result = await bot.command("new", { template_channel: PRIVATE });
		expect(result.hasModal).toBe(false);
		expect(result.text).toContain("Je ne peux pas enregistrer");
	});

	test("keeps the draft if the message can't be sent", async ({ bot }) => {
		const wizard = await startWizard(bot);
		bot.discord.failNext("POST", new RegExp(`${TICKETS}/messages`));
		await bot.click("wizard:save", wizard);
		expect(saved(bot)).toEqual([]);
		expect(textOf(wizard)).toContain("n'a pas pu être envoyé");
		expect(bot.takeErrors()).toHaveLength(1);

		await bot.click("wizard:save", wizard);
		expect(saved(bot)).toHaveLength(2);
	});

	test("explains that the panel expired", async ({ bot }) => {
		const wizard = await startWizard(bot);
		const old = structuredClone(wizard);
		await bot.click("wizard:cancel", wizard);
		expect((await bot.click("wizard:add", old)).text).toContain("a expiré");
	});

	test("accepts the longest message", async ({ bot }) => {
		const description = "y".repeat(3500);
		const wizard = await startWizard(bot, { description });
		await bot.click("wizard:view", wizard);
		await bot.click("wizard:save", wizard);
		expect(textOf(saved(bot)[1])).toContain(description);
	});

	test("doesn't ask again for a removed message", async ({ bot }) => {
		const wizard = await startWizard(bot);
		await bot.click("wizard:view", wizard);
		await bot.fillFrom("wizard:content", wizard, { description: "" });
		await bot.click("wizard:view", wizard);
		await bot.fillFrom("wizard:general", wizard, { name: "Aide" });
		await bot.click("wizard:save", wizard);
		expect(textOf(saved(bot)[1])).toBe("## Aide");
	});

	test("sets the look of the message during the creation", async ({ bot }) => {
		const wizard = await startWizard(bot);
		await bot.click("wizard:view", wizard);
		await bot.click("wizard:types", wizard);
		await bot.fillFrom("wizard:type:0", wizard, { label: "Ouvrir", style: "3" });
		await bot.click("wizard:view", wizard);
		await bot.click("wizard:view", wizard);
		await bot.click("wizard:save", wizard);
		const button = flatten(saved(bot)[1].components).find(({ type }) => type === 2);
		expect(button).toMatchObject({ label: "Ouvrir", style: 3 });
	});
});

describe("fields", () => {
	test("warns about the variables without field", async ({ bot }) => {
		const wizard = await startWizard(bot);
		expect(textOf(wizard)).toContain("Aucun champ pour : {{type}}");
		await addField(bot, wizard, { id: "type" });
		expect(textOf(wizard)).not.toContain("Aucun champ pour");
	});

	test("refuses a duplicated id, and keeps the answers", async ({ bot }) => {
		const wizard = await startWizard(bot);
		await addField(bot, wizard, { id: "type" });
		await addField(bot, wizard, { name: "Doublon", id: "TYPE", type: "role" });
		expect(textOf(wizard)).toContain("existe déjà");
		const { modal } = await bot.click("wizard:add", wizard);
		expect(JSON.stringify(modal.data)).toContain("Doublon");
	});

	test("refuses an id that would break the variables", async ({ bot }) => {
		const wizard = await startWizard(bot);
		await addField(bot, wizard, { id: "a}" });
		expect(textOf(wizard)).toContain("ne peut pas contenir");
	});

	test("generates the missing ids", async ({ bot }) => {
		const wizard = await startWizard(bot);
		await addField(bot, wizard);
		await addField(bot, wizard);
		expect(textOf(wizard)).toContain("{{champs-1}}");
		expect(textOf(wizard)).toContain("Champs (2/5)");
	});

	test("edits and removes a field", async ({ bot }) => {
		const wizard = await startWizard(bot);
		await addField(bot, wizard, { name: "Premier", id: "first" });
		await addField(bot, wizard, { name: "Second", id: "second" });
		await bot.click("wizard:show:1", wizard);
		await bot.fillFrom("wizard:edit:1", wizard, { name: "Détails", type: "paragraph" });
		await bot.click("wizard:show:0", wizard);
		// A double click must not remove the next one
		const remove = "wizard:remove:0";
		await Promise.all([bot.click(remove, wizard), bot.click(remove, wizard)]);
		await bot.click("wizard:save", wizard);
		expect(savedTicket(bot.discord, saved(bot)[0]).fields).toEqual([
			{
				id: "second",
				name: "Détails",
				description: "",
				type: "paragraph",
				required: false,
			},
		]);
	});

	test("asks for the choices of a list", async ({ bot }) => {
		const wizard = await startWizard(bot);
		await addField(bot, wizard, { name: "Type", id: "type", type: "choice" });
		expect(textOf(wizard)).toContain("Aucun choix pour l'instant");
		// The page of the field is already open
		expect(customIds(wizard)).toContain("wizard:choices:0");
		await bot.click("wizard:back", wizard);
		await bot.click("wizard:save", wizard);
		expect(textOf(wizard)).toContain("n'a aucun choix");
		expect(saved(bot)).toEqual([]);
		await bot.click("wizard:show:0", wizard);

		await bot.fillFrom("wizard:choices:0", wizard, { choices: "a".repeat(101) });
		expect(textOf(wizard)).toContain("Écrivez entre 1 et 25 choix");
		await bot.fillFrom("wizard:choices:0", wizard, {
			choices: "Bug\n Question \n\nBug",
		});
		// Editing the field must keep its choices
		await bot.click("wizard:show:0", wizard);
		await bot.fillFrom("wizard:edit:0", wizard, { required: true });
		await bot.click("wizard:save", wizard);
		expect(savedTicket(bot.discord, saved(bot)[0]).fields[0]).toMatchObject({
			options: ["Bug", "Question"],
			required: true,
		});
	});

	test("stays within the limits of Discord with everything filled", async ({ bot }) => {
		const wizard = await startWizard(bot, {
			name: "n".repeat(100),
			description: "d".repeat(3000),
			threadName: "{{unknown}}".repeat(5),
			roles: [STAFF, MODS],
		});
		for (let i = 0; i < 5; i++) {
			const description = "d".repeat(100);
			await addField(bot, wizard, { name: "q".repeat(45), description, type: "choice" });
			await bot.fillFrom(`wizard:choices:${i}`, wizard, { choices: "c".repeat(100) });
		}
		await bot.fillFrom("wizard:options", wizard, { maxOpen: "ab", transcript: true });
		expect(textOf(wizard)).toContain("Champs (5/5)");
		expect(textOf(wizard)).toContain("doit être un nombre");
		expect(findComponent(wizard, "wizard:add")?.disabled).toBe(true);
	});
});

describe("options", () => {
	test("saves the options", async ({ bot }) => {
		bot.allowMessageContent();
		const wizard = await startWizard(bot);
		await bot.fillFrom("wizard:options", wizard, {
			welcome: "Salut {{nickname}} {{nope}}",
			maxOpen: "2",
			logs: [LOGS],
			transcript: true,
			ping: true,
		});
		expect(textOf(wizard)).toContain("Aucun champ pour : {{type}}, {{nope}}");
		await bot.click("wizard:save", wizard);
		expect(savedTicket(bot.discord, saved(bot)[0])).toMatchObject({
			welcome: "Salut {{nickname}} {{nope}}",
			maxOpen: 2,
			logs: LOGS,
			transcript: true,
			ping: true,
		});
	});

	test("explains the refused options", async ({ bot }) => {
		const wizard = await startWizard(bot);
		await bot.fillFrom("wizard:options", wizard, { maxOpen: "ab" });
		expect(textOf(wizard)).toContain("doit être un nombre");
		await bot.fillFrom("wizard:options", wizard, { logs: [PRIVATE] });
		expect(textOf(wizard)).toContain(`Je ne peux pas écrire dans <#${PRIVATE}>`);
		await bot.fillFrom("wizard:options", wizard, { transcript: true });
		expect(textOf(wizard)).toContain("Choisissez un salon de logs");
	});

	test("warns that the messages can't be copied without the intent", async ({ bot }) => {
		const wizard = await startWizard(bot);
		await bot.fillFrom("wizard:options", wizard, { logs: [LOGS], transcript: true });
		expect(textOf(wizard)).toContain("Message Content");
	});
});
