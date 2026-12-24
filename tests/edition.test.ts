import type { APIMessage } from "discord.js";
import { describe, expect } from "vitest";

import {
	type Bot,
	customIds,
	findComponent,
	HELPER,
	type Member,
	test,
} from "./helpers/bot";
import {
	CONFIG,
	flatten,
	GUILD,
	MODS,
	PRIVATE,
	type Raw,
	TICKETS,
	textOf,
} from "./helpers/discord";
import {
	addLegacyPanel,
	addPanel,
	addTemplate,
	addTicketType,
	createField,
	openId,
	savedTicket,
} from "./helpers/tickets";

const json = (message: APIMessage) => JSON.stringify(message.components);

async function edit(bot: Bot, message: APIMessage) {
	return (await bot.edit(message)).message;
}

/** From the message, and back */
async function editLook(
	bot: Bot,
	wizard: APIMessage,
	look: Parameters<Bot["fillFrom"]>[2]
) {
	await bot.click("wizard:look", wizard);
	await bot.fillFrom("wizard:editLook", wizard, look);
	const error = textOf(wizard);
	await bot.click("wizard:view", wizard);
	return error;
}

describe("Edit ticket, on a template", () => {
	test("updates the template", async ({ bot }) => {
		const template = addTemplate(bot.discord, "Bug", {
			fields: [createField("type"), createField("details")],
			ping: true,
		});
		const wizard = await edit(bot, template);
		expect(textOf(wizard)).toContain("## Bug");
		await bot.fillFrom("wizard:general", wizard, {
			threadName: "{{details}}",
			roles: [MODS],
		});
		await bot.click("wizard:show:0", wizard);
		await bot.click("wizard:remove:0", wizard);
		await bot.click("wizard:save", wizard);
		expect(savedTicket(bot.discord, template)).toMatchObject({
			fields: [{ id: "details" }],
			roles: [MODS],
			threadName: "{{details}}",
			ping: true,
		});
	});

	test("sends the public message again", async ({ bot }) => {
		const template = addTemplate(bot.discord);
		const wizard = await edit(bot, template);
		await bot.click("wizard:view", wizard);
		await bot.click("wizard:send", wizard);
		expect(textOf(wizard)).toContain("Choisissez le salon");

		await bot.fillFrom("wizard:content", wizard, { title: "Encore", channel: [TICKETS] });
		await bot.click("wizard:send", wizard);
		const [panel, ...others] = bot.discord.messagesIn(TICKETS);
		expect(others).toEqual([]);
		expect(textOf(panel)).toBe("## Encore");
		expect(customIds(panel)).toEqual([openId(template)]);
		expect(textOf(wizard)).toContain("envoyé");
	});

	test("refuses any other message", async ({ bot }) => {
		const message = bot.discord.addMessage(CONFIG, { embeds: [{ title: "Autre" }] });
		expect((await bot.edit(message)).text).toContain("ni un template");
	});

	test("refuses the message of someone else", async ({ bot }) => {
		const template = addTemplate(bot.discord);
		template.author = { ...template.author, id: "100000000000000099" };
		expect((await bot.edit(template)).text).toContain("ni un template");
	});
});

describe("Edit ticket, on a public message", () => {
	test("shows a preview that can't be used", async ({ bot }) => {
		const { panel, id } = addTicketType(bot);
		const wizard = await edit(bot, panel);
		expect(textOf(wizard)).toContain("## Support");
		expect(customIds(wizard)).not.toContain(id);
		expect(findComponent(wizard, "createTicket:preview:0")?.disabled).toBe(true);
	});

	test("updates the message in place, and reads it back", async ({ bot }) => {
		const { panel, id } = addTicketType(bot);
		const wizard = await edit(bot, panel);
		await bot.fillFrom("wizard:content", wizard, {
			title: "Titre",
			description: "**Texte**",
			footer: "Pied",
		});
		await editLook(bot, wizard, {
			color: 0xff5733,
			thumbnail: [bot.discord.addFile("a.png")],
			thumbnailSize: "4",
			image: [bot.discord.addFile("b.gif")],
		});
		await bot.click("wizard:types", wizard);
		await bot.fillFrom("wizard:type:0", wizard, { label: "Go", emoji: "🐛", style: "4" });
		await bot.click("wizard:view", wizard);
		await bot.click("wizard:save", wizard);

		expect(textOf(panel)).toBe("## Titre\n**Texte**\n-# Pied");
		expect(findComponent(panel, id)).toMatchObject({
			label: "Go",
			emoji: { name: "🐛" },
			style: 4,
		});
		expect(json(panel)).toContain('"accent_color":16734003');
		expect(flatten(panel.components).find(({ type }) => type === 11)?.size).toBe(4);
		// The files of the modal expire: they must be uploaded again
		expect(panel.attachments.map(({ filename }) => filename)).toEqual([
			"thumbnail.png",
			"image.gif",
		]);
		for (const { url } of panel.attachments) expect(json(panel)).toContain(url);

		const again = await edit(bot, panel);
		expect(textOf(again)).toContain("## Titre\n**Texte**\n-# Pied");
		await bot.click("wizard:look", again);
		const { modal } = await bot.click("wizard:editLook", again);
		const inputs = flatten(modal.data);
		const input = (key: string) => inputs.find(({ custom_id: id }) => id === key);
		expect(input("color")?.default).toBe(0xff5733);
		expect(input("thumbnailSize")?.options[2]).toMatchObject({
			value: "4",
			default: true,
		});
	});

	test("moves the message, and removes its images", async ({ bot }) => {
		const { panel, id } = addTicketType(bot);
		const wizard = await edit(bot, panel);
		await editLook(bot, wizard, {
			color: 0,
			image: [bot.discord.addFile("b.png")],
		});
		expect(textOf(wizard)).toContain("**Apparence**\n-# Couleur · Bannière");
		await bot.click("wizard:look", wizard);
		expect(textOf(wizard)).toContain("**Couleur** : `#000000`");
		expect(customIds(wizard)).not.toContain("wizard:removeLook:thumbnail");
		for (const key of ["color", "image"]) {
			await bot.click(`wizard:removeLook:${key}`, wizard);
			expect(customIds(wizard)).not.toContain(`wizard:removeLook:${key}`);
		}
		await bot.click("wizard:view", wizard);
		expect(textOf(wizard)).toContain("Ni couleur, ni image");
		await bot.fillFrom("wizard:content", wizard, { channel: [CONFIG] });

		bot.discord.failNext("POST", new RegExp(`${CONFIG}/messages`));
		await bot.click("wizard:save", wizard);
		expect(bot.discord.messages.has(panel.id)).toBe(true);
		expect(bot.takeErrors()).toHaveLength(1);

		await bot.click("wizard:save", wizard);
		expect(bot.discord.messages.has(panel.id)).toBe(false);
		const moved = bot.discord.messagesIn(CONFIG).at(-1)!;
		expect(customIds(moved)).toEqual([id]);
		expect(moved.attachments).toEqual([]);
		expect(json(moved)).not.toContain("accent_color");
	});

	test("is moved even if the old message can't be deleted", async ({ bot }) => {
		const { panel, id } = addTicketType(bot);
		const wizard = await edit(bot, panel);
		await bot.fillFrom("wizard:content", wizard, { channel: [CONFIG] });
		bot.discord.messages.delete(panel.id);
		await bot.click("wizard:save", wizard);
		expect(customIds(bot.discord.messagesIn(CONFIG).at(-1)!)).toEqual([id]);
		expect(customIds(wizard)).toEqual([]);
		expect(bot.takeErrors()).toHaveLength(1);
	});

	test("keeps the look when nothing is changed", async ({ bot }) => {
		const { panel } = addTicketType(bot);
		const before = structuredClone(panel.components);
		const wizard = await edit(bot, panel);
		await editLook(bot, wizard, {});
		await bot.click("wizard:save", wizard);
		expect(panel.components).toMatchObject(before!);
		expect(json(panel)).not.toContain("accent_color");
	});

	test("refuses an image too big", async ({ bot }) => {
		const { panel } = addTicketType(bot);
		const wizard = await edit(bot, panel);
		const image = { ...bot.discord.addFile("huge.png"), size: 20_000_000 };
		expect(await editLook(bot, wizard, { image: [image] })).toContain("moins de 10 Mo");
	});

	test("changes nothing if an image expired", async ({ bot }) => {
		const template = addTemplate(bot.discord);
		const image = { url: "https://cdn.discordapp.com/expired.png" };
		const panel = addLegacyPanel(bot.discord, template, { image });
		const wizard = await edit(bot, panel);
		await bot.click("wizard:save", wizard);
		expect(textOf(wizard)).toContain("images sont toujours disponibles");
		expect(panel.embeds).toHaveLength(1);
		expect(bot.takeErrors()).toHaveLength(1);
	});

	test("goes back to the last valid preview if Discord refuses it", async ({ bot }) => {
		const { panel } = addTicketType(bot);
		const wizard = await edit(bot, panel);
		const { modal } = await bot.click("wizard:content", wizard);
		bot.discord.failNext("POST", /callback/);
		await bot.submit(modal, { title: "Refusé" });
		expect(bot.takeErrors()).toHaveLength(1);
		expect(textOf(wizard)).toContain("Discord a refusé");
		expect(textOf(wizard)).toContain("## Support");
	});

	const CUSTOM = { id: "300000000000000001", name: "bug", animated: true };
	test.for([
		["🐛", { name: "🐛" }],
		["❤️", { name: "❤️" }],
		["👩‍💻", { name: "👩‍💻" }],
		["bug", CUSTOM],
		[":bug:", CUSTOM],
		[`<a:bug:${CUSTOM.id}>`, CUSTOM],
	] as const)("accepts the emoji %s", async ([input, emoji], { bot }) => {
		bot.discord.emojis.push(CUSTOM);
		const { panel, id } = addTicketType(bot);
		const wizard = await edit(bot, panel);
		await bot.click("wizard:types", wizard);
		await bot.fillFrom("wizard:type:0", wizard, { emoji: input });
		await bot.click("wizard:view", wizard);
		await bot.click("wizard:save", wizard);
		expect(findComponent(panel, id)?.emoji).toMatchObject(emoji);
	});

	test.for(["nope", "<:x:300000000000000009>", "ab cd"])(
		"refuses the emoji %s",
		async (emoji, { bot }) => {
			const wizard = await edit(bot, addTicketType(bot).panel);
			await bot.click("wizard:types", wizard);
			await bot.fillFrom("wizard:type:0", wizard, { emoji });
			expect(textOf(wizard)).toContain("emoji n'a pas été trouvé");
		}
	);
});

describe("Edit ticket, on an embed of the previous versions", () => {
	test("converts it to the new format", async ({ bot }) => {
		const template = addTemplate(bot.discord);
		const { url } = bot.discord.addFile("t.webp");
		const panel = addLegacyPanel(bot.discord, template, { thumbnail: { url } });
		await bot.click("wizard:save", await edit(bot, panel));
		expect(panel).toMatchObject({ content: "", embeds: [], flags: 1 << 15 });
		expect(textOf(panel)).toBe("## Support\nBesoin d'aide ?");
		expect(findComponent(panel, openId(template))).toMatchObject({
			label: "Créer un ticket",
			emoji: { name: "📝" },
		});
		expect(panel.attachments[0].filename).toBe("thumbnail.webp");
	});

	test("refuses a text too long for the new format", async ({ bot }) => {
		const template = addTemplate(bot.discord);
		const description = "y".repeat(4000);
		const panel = addLegacyPanel(bot.discord, template, { description });
		const wizard = await edit(bot, panel);
		await bot.click("wizard:save", wizard);
		expect(textOf(wizard)).toContain("trop long");
		expect(panel.embeds).toHaveLength(1);
	});
});

describe("questions of the public message", () => {
	async function editFaq(bot: Bot, panel: APIMessage) {
		const wizard = await edit(bot, panel);
		await bot.click("wizard:faq", wizard);
		return wizard;
	}

	const items = (panel: APIMessage) =>
		flatten(panel.components)
			.find(({ type }) => type === 24)
			?.items.map(({ label, components }: Raw) => [label, components[0].content]);

	async function addQuestions(bot: Bot, wizard: APIMessage, answers: string[]) {
		for (const [i, answer] of answers.entries())
			await bot.fillFrom(`wizard:question:${i}`, wizard, {
				question: `Question ${i}`,
				answer,
			});
	}

	async function save(bot: Bot, wizard: APIMessage) {
		await bot.click("wizard:view", wizard);
		await bot.click("wizard:save", wizard);
	}

	test("adds, edits, and removes them", async ({ bot }) => {
		const { panel, id } = addTicketType(bot);
		const wizard = await editFaq(bot, panel);
		await addQuestions(bot, wizard, ["zéro", "un", "deux"]);
		// A double click must not remove the next one
		const remove = "wizard:removeQuestion:0:3";
		await Promise.all([bot.click(remove, wizard), bot.click(remove, wizard)]);
		await save(bot, wizard);
		expect(items(panel)).toEqual([
			["Question 1", "un"],
			["Question 2", "deux"],
		]);
		expect(customIds(panel)).toEqual([id]);

		const again = await editFaq(bot, panel);
		await bot.fillFrom("wizard:question:1", again, { answer: "**2**" });
		await bot.click("wizard:removeQuestion:0:2", again);
		await save(bot, again);
		expect(items(panel)).toEqual([["Question 2", "**2**"]]);

		const last = await editFaq(bot, panel);
		await bot.click("wizard:removeQuestion:0:1", last);
		await save(bot, last);
		expect(items(panel)).toBeUndefined();
	});

	test("accepts 5 questions", async ({ bot }) => {
		const wizard = await editFaq(bot, addTicketType(bot).panel);
		await addQuestions(bot, wizard, ["0", "1", "2", "3", "4"]);
		expect(findComponent(wizard, "wizard:question:5")?.disabled).toBe(true);
	});

	test("refuses a message too long, and saves it once shortened", async ({ bot }) => {
		const { panel } = addTicketType(bot);
		const wizard = await editFaq(bot, panel);
		const long = "y".repeat(1000);
		await addQuestions(bot, wizard, [long, long, long, long]);
		expect(textOf(wizard)).toContain("le message est trop long");
		await save(bot, wizard);
		expect(textOf(wizard)).toContain("le message est trop long");
		expect(items(panel)).toBeUndefined();

		await bot.click("wizard:faq", wizard);
		await bot.click("wizard:removeQuestion:3:4", wizard);
		await save(bot, wizard);
		expect(items(panel)?.[0]).toEqual(["Question 0", long]);
	});

	test("shows a preview within the limits of Discord", async ({ bot }) => {
		const wizard = await edit(bot, addTicketType(bot).panel);
		const description = "d".repeat(3500);
		await bot.fillFrom("wizard:content", wizard, {
			description,
			footer: "f".repeat(200),
		});
		await bot.click("wizard:faq", wizard);
		await addQuestions(bot, wizard, Array(5).fill("y".repeat(1000)));
		await bot.click("wizard:view", wizard);
		await bot.click("wizard:save", wizard);
		expect(textOf(wizard)).toContain("le message est trop long");
	});
});

describe("several types of tickets", () => {
	async function editTypes(bot: Bot, panel: APIMessage) {
		const wizard = await edit(bot, panel);
		await bot.click("wizard:types", wizard);
		return wizard;
	}

	async function save(bot: Bot, wizard: APIMessage) {
		await bot.click("wizard:view", wizard);
		await bot.click("wizard:save", wizard);
	}

	const link = ({ channel_id: channel, id }: APIMessage) =>
		`https://discord.com/channels/${GUILD}/${channel}/${id}`;

	test("adds a pinned template", async ({ bot }) => {
		const { panel, template } = addTicketType(bot);
		const other = addTemplate(bot.discord, "Partenariat");
		const wizard = await editTypes(bot, panel);
		const { modal } = await bot.click("wizard:addType", wizard);
		const menu = flatten(modal.data).find(({ custom_id: id }) => id === "template");
		expect(menu?.options.map(({ label }: { label: string }) => label)).toEqual([
			"Partenariat",
		]);
		await bot.submit(modal, { template: [`${CONFIG}:${other.id}`] });
		await save(bot, wizard);
		expect(customIds(panel)).toEqual([openId(template), openId(other)]);
		expect(findComponent(panel, openId(other))?.label).toBe("Partenariat");
	});

	test("doesn't list the templates of a hidden channel", async ({ bot }) => {
		const [used, other] = ["Support", "Secret"].map((name) => {
			const template = addTemplate(bot.discord, name);
			template.channel_id = PRIVATE;
			return template;
		});
		const wizard = await editTypes(bot, addPanel(bot.discord, used));
		const list = async (member?: Member) => {
			const { modal } = await bot.click("wizard:addType", wizard, member);
			return JSON.stringify(modal.data);
		};
		expect(await list()).toContain(other.id);
		expect(await list(HELPER)).not.toContain("Secret");
	});

	test("adds a template from its link", async ({ bot }) => {
		const { panel, template } = addTicketType(bot);
		const other = addTemplate(bot.discord, "Partenariat");
		const wizard = await editTypes(bot, panel);
		await bot.fillFrom("wizard:addType", wizard, { link: "https://example.com" });
		expect(textOf(wizard)).toContain("Template introuvable");
		await bot.fillFrom("wizard:addType", wizard, { link: link(template) });
		expect(textOf(wizard)).toContain("déjà dans le message");
		await bot.fillFrom("wizard:addType", wizard, { link: link(other) });
		expect(findComponent(wizard, "wizard:type:1")?.label).toBe("Partenariat");
	});

	test("displays them as a menu, and reads it back", async ({ bot }) => {
		const { panel } = addTicketType(bot);
		const other = addTemplate(bot.discord, "Partenariat");
		const wizard = await editTypes(bot, panel);
		await bot.fillFrom("wizard:addType", wizard, { link: link(other) });
		await bot.fillFrom("wizard:type:1", wizard, { description: "Une description" });
		await bot.click("wizard:menu", wizard);
		await save(bot, wizard);
		expect(findComponent(panel, "createTicket:menu")).toMatchObject({
			placeholder: "Choisissez un type de ticket",
			options: [{ label: "Créer un ticket" }, { description: "Une description" }],
		});

		const again = await editTypes(bot, panel);
		expect(textOf(again)).toContain("**Partenariat** : Une description");
	});

	test("removes a type, but never the last one", async ({ bot }) => {
		const { panel, template } = addTicketType(bot);
		const other = addTemplate(bot.discord, "Partenariat");
		const wizard = await editTypes(bot, panel);
		await bot.fillFrom("wizard:addType", wizard, { link: link(other) });
		// A double click must not remove the next one
		const remove = `wizard:removeType:${template.id}`;
		await Promise.all([bot.click(remove, wizard), bot.click(remove, wizard)]);
		expect(findComponent(wizard, `wizard:removeType:${other.id}`)?.disabled).toBe(true);
		await save(bot, wizard);
		expect(customIds(panel)).toEqual([openId(other)]);
		expect(bot.discord.messages.has(template.id)).toBe(true);
	});

	test("can't remove the type being created", async ({ bot }) => {
		const other = addTemplate(bot.discord, "Partenariat");
		const { modal } = await bot.command("new");
		const { message: wizard } = await bot.submit(modal, {
			name: "Bug",
			description: "Signaler",
			threadName: "bug",
			roles: [MODS],
			channel: [TICKETS],
		});
		await bot.click("wizard:view", wizard);
		await bot.click("wizard:types", wizard);
		await bot.fillFrom("wizard:addType", wizard, { link: link(other) });
		expect(findComponent(wizard, "wizard:removeType:new")?.disabled).toBe(true);
		await bot.click(`wizard:removeType:${other.id}`, wizard);
		expect(customIds(wizard)).not.toContain(`wizard:removeType:${other.id}`);
	});

	test("accepts 10 types", async ({ bot }) => {
		const template = addTemplate(bot.discord);
		const panel = addPanel(bot.discord, template);
		const wizard = await editTypes(bot, panel);
		for (let i = 0; i < 9; i++) {
			const other = addTemplate(bot.discord, `Type ${i}`);
			await bot.fillFrom("wizard:addType", wizard, { link: link(other) });
		}
		expect(findComponent(wizard, "wizard:addType")?.disabled).toBe(true);
		// The view with the most components: 10 types and an error
		await bot.fillFrom("wizard:type:9", wizard, { emoji: "nope" });
		expect(textOf(wizard)).toContain("emoji n'a pas été trouvé");
		await bot.click("wizard:view", wizard);
		// The preview with the most components
		await bot.fillFrom("wizard:content", wizard, { footer: "Pied" });
		await editLook(bot, wizard, {
			color: 0xff5733,
			thumbnail: [bot.discord.addFile("a.png")],
			image: [bot.discord.addFile("b.png")],
		});
		await bot.click("wizard:faq", wizard);
		for (let i = 0; i < 5; i++)
			await bot.fillFrom(`wizard:question:${i}`, wizard, { question: "Q", answer: "R" });
		await bot.click("wizard:view", wizard);
		expect(textOf(wizard)).toContain("6 types affichés sur 10");
		expect(textOf(wizard)).toContain("**FAQ**\n-# 5 questions");
		// With an error, both pages use the 40 components
		const huge = { ...bot.discord.addFile("huge.png"), size: 20_000_000 };
		const look = await editLook(bot, wizard, { image: [huge] });
		expect(look).toContain("moins de 10 Mo");
		expect(look).not.toContain("affichés sur");
		bot.discord.failNext("PATCH", /channels/);
		await bot.click("wizard:save", wizard);
		expect(bot.takeErrors()).toHaveLength(1);
		expect(flatten(wizard.components)).toHaveLength(40);
		await bot.click("wizard:save", wizard);
		expect(customIds(panel)).toHaveLength(10);
	});
});
