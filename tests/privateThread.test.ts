import { expect, vi } from "vitest";

import { ADMIN, BOB, type Bot, HELPER, test } from "./helpers/bot";
import { STAFF } from "./helpers/discord";

async function createThread(
	bot: Bot,
	options: Record<string, string>,
	invited: string[]
) {
	const command = await bot.command("private_thread", { name: "Privé", ...options });
	const result = await bot.submit(command.modal, {
		private_thread_mentionable: invited,
	});
	await command.done;
	const [thread] = bot.discord.threads.values();
	return { result, thread, members: bot.discord.threadMembers.get(thread.id)! };
}

test("sends the message, without inviting anyone", async ({ bot }) => {
	const { result, thread, members } = await createThread(
		bot,
		{ message: "Bonjour !" },
		[]
	);
	expect(thread.name).toBe("Privé");
	expect([...members]).toEqual([ADMIN.user.id]);
	expect(bot.discord.messagesIn(thread.id)).toMatchObject([{ content: "Bonjour !" }]);
	expect(result.text).toContain(`<#${thread.id}>`);
});

test("invites the users, and the members of the roles", async ({ bot }) => {
	const { members: manager } = bot.guild;
	vi.spyOn(manager, "fetch").mockResolvedValue(manager.cache as never);
	const { members } = await createThread(bot, {}, [STAFF, BOB.user.id]);
	expect(members).toEqual(new Set([ADMIN.user.id, HELPER.user.id, BOB.user.id]));
});

test("explains that the thread can't be created", async ({ bot }) => {
	bot.discord.failNext("POST", /threads/);
	const command = await bot.command("private_thread", { name: "Privé" });
	const result = await bot.submit(command.modal);
	await command.done;
	expect(result.text).toContain("❌");
	expect(bot.takeErrors()).toHaveLength(1);
});
