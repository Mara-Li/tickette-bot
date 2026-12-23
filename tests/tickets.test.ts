import { PermissionFlagsBits } from "discord.js";
import { describe, expect, vi } from "vitest";

import {
	ADMIN,
	BOB,
	Bot,
	customIds,
	EVE,
	findComponent,
	HELPER,
	test,
} from "./helpers/bot";
import { CONFIG, LOGS, nextId, STAFF, TICKETS, textOf } from "./helpers/discord";
import {
	addLegacyPanel,
	addTemplate,
	addTicketType,
	createField,
	lastTicket,
	openId,
	openTicket,
} from "./helpers/tickets";

describe("opening a ticket", () => {
	test("creates a private thread with the answers", async ({ bot }) => {
		const { panel, id } = addTicketType(bot, {
			fields: [
				createField("type", { type: "choice", options: ["Bug", "Question"] }),
				createField("details", { type: "paragraph" }),
				createField("who", { type: "mention" }),
			],
			threadName: "{{TYPE}} | {{nickname}} {{nope}}",
			welcome: "Salut {{nickname}}, voir {{who}}",
		});
		const { modal } = await bot.click(id, panel, BOB);
		const result = await bot.submit(modal, {
			type: ["Bug"],
			details: "z".repeat(3000),
			who: [STAFF, ADMIN.user.id],
		});

		const { thread, control, closeId } = lastTicket(bot);
		expect(thread).toMatchObject({ name: "Bug | Bob {{nope}}", parent_id: TICKETS });
		expect(result.text).toContain(`<#${thread.id}>`);
		expect([...bot.discord.threadMembers.get(thread.id)!]).toEqual([BOB.user.id]);
		const mentions = `<@&${STAFF}>, <@${ADMIN.user.id}>`;
		expect(textOf(control)).toBe(`Salut Bob, voir ${mentions}`);
		expect(closeId).toBe(`ticket:close:${BOB.user.id}:${id.slice(13)}`);

		// The long answer has its own message
		const [, summary, long] = bot.discord.messagesIn(thread.id);
		expect(textOf(summary)).toContain("type: Bug");
		expect(textOf(summary)).toContain(`who: ${mentions}`);
		expect(textOf(long)).toContain("z".repeat(3000));
	});

	test("skips the form without field", async ({ bot }) => {
		const { panel } = addTicketType(bot);
		const { result, thread, control } = await openTicket(bot, panel, BOB);
		expect(result.hasModal).toBe(false);
		expect(thread.name).toBe("Bob");
		expect(textOf(control)).toContain(`Bienvenue <@${BOB.user.id}>`);
	});

	test("replaces the date and the time", async ({ bot }) => {
		vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 0, 5, 4, 3) });
		try {
			const { panel } = addTicketType(bot, { threadName: "{{date}} {{time}}" });
			expect((await openTicket(bot, panel, BOB)).thread.name).toBe("05/01/2026 04:03");
		} finally {
			vi.useRealTimers();
		}
	});

	test.for([true, false])("adds the roles, with ping: %s", async (ping, { bot }) => {
		const { panel } = addTicketType(bot, { ping });
		const { thread } = await openTicket(bot, panel, BOB);
		const mention = `<@&${STAFF}>`;
		const methods = bot.discord.requests
			.filter(({ body }) => body.content === mention)
			.map(({ method }) => method);
		expect(methods).toEqual([ping ? "POST" : "PATCH"]);
		const contents = bot.discord.messagesIn(thread.id).map(({ content }) => content);
		expect(contents.includes(mention)).toBe(ping);
	});

	test("sends the files again, or explains why it can't", async ({ bot }) => {
		const fields = [createField("shot", { type: "file" })];
		const { panel, id } = addTicketType(bot, { fields, threadName: "{{shot}}" });
		const { modal } = await bot.click(id, panel, BOB);
		const huge = { ...bot.discord.addFile("huge.zip"), size: 500_000_000 };
		await bot.submit(modal, { shot: [bot.discord.addFile("cap.png"), huge] });
		const { thread } = lastTicket(bot);
		expect(thread.name).toBe("cap.png");
		const messages = bot.discord.messagesIn(thread.id);
		expect(messages.flatMap((message) => message.attachments)).toMatchObject([
			{ filename: "cap.png" },
		]);
		expect(messages.at(-1)?.content).toContain("huge.zip");
		expect(bot.takeErrors()).toEqual(["Error: huge.zip is too big"]);
	});

	test("opens a ticket from the menu", async ({ bot }) => {
		const { panel, template } = addTicketType(bot);
		const { message: wizard } = await bot.edit(panel);
		await bot.click("wizard:types", wizard);
		await bot.click("wizard:menu", wizard);
		await bot.click("wizard:view", wizard);
		await bot.click("wizard:save", wizard);

		// The choice was only cleared
		await bot.select("createTicket:menu", panel, [], BOB);
		expect(bot.discord.threads.size).toBe(0);
		await bot.select("createTicket:menu", panel, [`${CONFIG}:${template.id}`], BOB);
		expect(bot.discord.threads.size).toBe(1);
	});

	test("still works from the embeds of the previous versions", async ({ bot }) => {
		const template = addTemplate(bot.discord);
		const panel = addLegacyPanel(bot.discord, template);
		const { thread, closeId } = await openTicket(bot, panel, BOB);
		expect(thread.name).toBe("Bob");
		expect(closeId).toContain(template.id);
	});

	test("explains that the template was deleted", async ({ bot }) => {
		const { panel, template, id } = addTicketType(bot);
		bot.discord.messages.delete(template.id);
		expect((await bot.click(id, panel, BOB)).text).toContain("n'existe plus");
		expect(bot.discord.messages.has(panel.id)).toBe(true);
	});

	test("uses the default welcome message if the custom one is empty", async ({ bot }) => {
		const { panel, id } = addTicketType(bot, {
			fields: [createField("details")],
			welcome: "{{details}}",
		});
		await bot.submit((await bot.click(id, panel, BOB)).modal);
		expect(textOf(lastTicket(bot).control)).toContain(`<@${BOB.user.id}>`);
	});

	test("removes a ticket that can't be used", async ({ bot }) => {
		const { panel, id } = addTicketType(bot, { maxOpen: 1, roles: [] });
		bot.discord.failNext("POST", /channels\/\d+\/messages/);
		const { text } = await bot.click(id, panel, BOB);
		expect(text).not.toContain("a été créé");
		expect(bot.discord.threads.size).toBe(0);
		expect(bot.takeErrors()).toHaveLength(1);
		expect((await openTicket(bot, panel, BOB)).result.text).toContain("a été créé");
	});

	test("answers to an unexpected error", async ({ bot }) => {
		const { panel, id } = addTicketType(bot);
		bot.discord.failNext("GET", /messages/);
		expect((await bot.click(id, panel, BOB)).text).toContain("Une erreur est survenue");
		expect(bot.takeErrors()).toHaveLength(1);
	});
});

describe("limit of open tickets", () => {
	test("is checked before and after the form", async ({ bot }) => {
		const { panel, id } = addTicketType(bot, {
			maxOpen: 1,
			fields: [createField("details")],
		});
		const { modal } = await bot.click(id, panel, BOB);
		await bot.submit(modal);
		const { thread } = lastTicket(bot);

		const refused = await bot.click(id, panel, BOB);
		expect(refused.text).toContain("déjà 1 ticket");
		expect(refused.text).toContain(`<#${thread.id}>`);
		// The form was already open
		expect((await bot.submit(modal)).text).toContain("déjà 1 ticket");
		expect((await bot.click(id, panel, EVE)).hasModal).toBe(true);
		expect(bot.discord.threads.size).toBe(1);
	});

	test("ignores the closed tickets", async ({ bot }) => {
		const { panel } = addTicketType(bot, { maxOpen: 1 });
		const { control, closeId, thread } = await openTicket(bot, panel, BOB);
		await bot.submit((await bot.click(closeId, control, BOB)).modal);
		expect((await openTicket(bot, panel, BOB)).thread.id).not.toBe(thread.id);
	});

	test("ignores the tickets of another type", async ({ bot }) => {
		await openTicket(bot, addTicketType(bot, { maxOpen: 1 }).panel, BOB);
		await openTicket(bot, addTicketType(bot, { maxOpen: 1 }).panel, BOB);
		expect(bot.discord.threads.size).toBe(2);
	});

	test("survives a restart of the bot", async ({ bot }) => {
		const { panel, id } = addTicketType(bot, { maxOpen: 1 });
		await openTicket(bot, panel, BOB);
		vi.resetModules();
		const restarted = await Bot.start(bot.discord);
		expect((await restarted.click(id, panel, BOB)).text).toContain("déjà 1 ticket");
		expect(bot.discord.threads.size).toBe(1);
		expect(restarted.errors).toEqual([]);
	});

	test("ignores a double click, even without limit", async ({ bot }) => {
		const { panel, id } = addTicketType(bot);
		const results = await Promise.all([
			bot.click(id, panel, BOB),
			bot.click(id, panel, BOB),
		]);
		expect(bot.discord.threads.size).toBe(1);
		expect(results[1].text).toContain("déjà en cours");
	});
});

describe("closing a ticket", () => {
	test("locks and archives the thread, with the reason", async ({ bot }) => {
		const { panel } = addTicketType(bot);
		const { control, closeId, thread } = await openTicket(bot, panel, BOB);
		const { modal } = await bot.click(closeId, control, BOB);
		await bot.submit(modal, { reason: "Résolu" });
		expect(thread.thread_metadata).toMatchObject({ archived: true, locked: true });
		const closing = bot.discord.messagesIn(thread.id).at(-1)!;
		expect(textOf(closing)).toContain(`Ticket fermé par <@${BOB.user.id}>`);
		expect(textOf(closing)).toContain("Raison: Résolu");

		expect((await bot.click(closeId, control, BOB)).text).toContain("déjà fermé");
		expect((await bot.submit(modal)).text).toContain("déjà fermé");
	});

	test("is allowed to the author and the staff only", async ({ bot }) => {
		const { panel } = addTicketType(bot);
		const { control, closeId } = await openTicket(bot, panel, BOB);
		for (const member of [BOB, HELPER, ADMIN])
			expect((await bot.click(closeId, control, member)).hasModal).toBe(true);
		expect((await bot.click(closeId, control, EVE)).text).toContain("pas le droit");
	});

	test("works on a thread archived by Discord", async ({ bot }) => {
		const { panel } = addTicketType(bot);
		const { control, closeId, thread } = await openTicket(bot, panel, BOB);
		thread.thread_metadata!.archived = true;
		bot.client.channels.cache.delete(thread.id);
		const { modal } = await bot.click(closeId, control, BOB);
		await bot.submit(modal);
		expect(thread.thread_metadata).toMatchObject({ archived: true, locked: true });
	});

	test("works without its template", async ({ bot }) => {
		const { panel, template } = addTicketType(bot);
		const { control, closeId, thread } = await openTicket(bot, panel, BOB);
		bot.discord.messages.delete(template.id);
		await bot.submit((await bot.click(closeId, control, BOB)).modal);
		expect(thread.thread_metadata?.locked).toBe(true);
	});
});

describe("reopening a ticket", () => {
	async function closeTicket(bot: Bot, logs?: string) {
		const { panel } = addTicketType(bot, { logs });
		const { control, closeId, thread } = await openTicket(bot, panel, BOB);
		await bot.submit((await bot.click(closeId, control, BOB)).modal);
		const closing = bot.discord.messagesIn(thread.id).at(-1)!;
		return { thread, closing, reopenId: customIds(closing)[0] };
	}

	test("unlocks the thread", async ({ bot }) => {
		const { thread, closing, reopenId } = await closeTicket(bot);
		await bot.click(reopenId, closing, HELPER);
		expect(thread.thread_metadata).toMatchObject({ archived: false, locked: false });
		expect(customIds(closing)).toEqual([]);
		expect(textOf(bot.discord.messagesIn(thread.id).at(-1)!)).toContain(
			`Ticket rouvert par <@${HELPER.user.id}>`
		);
	});

	test("is refused to the author", async ({ bot }) => {
		const { thread, closing, reopenId } = await closeTicket(bot);
		expect((await bot.click(reopenId, closing, BOB)).text).toContain("pas le droit");
		expect(thread.thread_metadata?.locked).toBe(true);
	});

	test("works from the logs, only once", async ({ bot }) => {
		const { thread, closing, reopenId } = await closeTicket(bot, LOGS);
		const log = bot.discord.messagesIn(LOGS).at(-1)!;
		await bot.click(reopenId, log, HELPER);
		expect(thread.thread_metadata?.locked).toBe(false);
		expect((await bot.click(reopenId, closing, HELPER)).text).toContain("déjà ouvert");
	});

	test("ignores a double click", async ({ bot }) => {
		const { thread, closing, reopenId } = await closeTicket(bot);
		await Promise.all([
			bot.click(reopenId, closing, HELPER),
			bot.click(reopenId, structuredClone(closing), HELPER),
		]);
		const texts = bot.discord.messagesIn(thread.id).map(textOf);
		expect(texts.filter((text) => text.includes("Ticket rouvert"))).toHaveLength(1);
	});

	test("depends on the permissions in the thread, not in the logs", async ({ bot }) => {
		const { thread, reopenId } = await closeTicket(bot, LOGS);
		const log = bot.discord.messagesIn(LOGS).at(-1)!;
		const permissions = PermissionFlagsBits.ManageThreads.toString();
		const result = await bot.click(reopenId, log, { ...EVE, permissions });
		expect(result.text).toContain("pas le droit");
		expect(thread.thread_metadata?.locked).toBe(true);
	});

	test("explains that the thread was deleted", async ({ bot }) => {
		const { thread, reopenId } = await closeTicket(bot, LOGS);
		bot.discord.threads.delete(thread.id);
		const log = bot.discord.messagesIn(LOGS).at(-1)!;
		expect((await bot.click(reopenId, log, HELPER)).text).toContain("n'existe plus");
	});
});

describe("logs", () => {
	const logs = ({ discord }: Bot) => discord.messagesIn(LOGS);

	async function closeWithTranscript(bot: Bot) {
		const { panel } = addTicketType(bot, { logs: LOGS, transcript: true });
		const { control, closeId, thread } = await openTicket(bot, panel, BOB);
		// More than one page of messages
		for (let i = 1; i <= 120; i++)
			bot.discord.addMessage(thread.id, { author: BOB.user, content: `message ${i}.` });
		await bot.submit((await bot.click(closeId, control, BOB)).modal, { reason: "Fini" });
		return logs(bot).at(-1)!;
	}

	test("follow the ticket", async ({ bot }) => {
		const { panel } = addTicketType(bot, { logs: LOGS });
		const { control, closeId, thread } = await openTicket(bot, panel, BOB);
		await bot.submit((await bot.click(closeId, control, HELPER)).modal);
		await bot.click(customIds(logs(bot).at(-1)!)[0], logs(bot).at(-1)!, HELPER);
		const texts = logs(bot).map(textOf);
		expect(texts).toHaveLength(3);
		expect(texts[0]).toContain("Ticket ouvert");
		expect(texts[1]).toContain("Ticket fermé");
		expect(texts[1]).toContain(`Fermé par: <@${HELPER.user.id}>`);
		expect(texts[2]).toContain("Ticket rouvert");
		for (const text of texts) expect(text).toContain(`<#${thread.id}>`);
	});

	test("contain every message, from the oldest", async ({ bot }) => {
		bot.allowMessageContent();
		const [file] = (await closeWithTranscript(bot)).attachments;
		const text = String(bot.discord.files.get(file.url));
		expect(text).toContain("bob\nmessage 1.");
		expect(text.match(/message \d+\./g)).toHaveLength(120);
		expect(text.indexOf("message 1.")).toBeLessThan(text.indexOf("message 120."));
	});

	test("have no copy of the messages without the intent", async ({ bot }) => {
		const log = await closeWithTranscript(bot);
		expect(textOf(log)).toContain("Raison: Fini");
		expect(log.attachments).toEqual([]);
	});

	test("never block a ticket", async ({ bot }) => {
		const { panel } = addTicketType(bot, { logs: nextId() });
		const { control, closeId, thread } = await openTicket(bot, panel, BOB);
		await bot.submit((await bot.click(closeId, control, BOB)).modal);
		expect(thread.thread_metadata?.locked).toBe(true);
		expect(findComponent(control, closeId)).toBeDefined();
		expect(bot.takeErrors()).toHaveLength(2);
	});
});

test("a button uses its own template", async ({ bot }) => {
	const first = addTemplate(bot.discord, "Un", { threadName: "un" });
	const second = addTemplate(bot.discord, "Deux", { threadName: "deux" });
	const panel = addLegacyPanel(bot.discord, first);
	panel.components = [
		{
			type: 1,
			components: [{ type: 2, custom_id: openId(second), label: "Deux", style: 1 }],
		},
	];
	expect((await openTicket(bot, panel, BOB)).thread.name).toBe("deux");
});
