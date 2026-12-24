/**
 * The real bot, connected to the fake Discord API, with what a member can do:
 * use a command, click on a button, choose in a menu and fill a modal.
 */
import { setImmediate } from "node:timers/promises";
import {
	type APIAttachment,
	type APIMessage,
	type APITextChannel,
	type APIUser,
	ApplicationFlags,
	ApplicationFlagsBitField,
	type BaseInteraction,
	ChannelType,
	Client,
	ClientUser,
	ComponentType,
	GatewayIntentBits,
	InteractionType,
	Partials,
	PermissionFlagsBits,
	PermissionsBitField,
} from "discord.js";
import { test as base, expect, vi } from "vitest";
import {
	BOT_ROLE,
	BOT_USER,
	CONFIG,
	createUser,
	FakeDiscord,
	flatten,
	GUILD,
	type InteractionAnswer,
	LOGS,
	MODS,
	nextId,
	PRIVATE,
	type Raw,
	STAFF,
	TICKETS,
	textOf,
} from "./discord";

export interface Member {
	user: APIUser;
	roles: string[];
	permissions: string;
}

function createMember(id: string, name: string, roles: string[] = [], permissions = 0n) {
	return { user: createUser(id, name), roles, permissions: permissions.toString() };
}

export const ADMIN = createMember(
	"100000000000000030",
	"mara",
	[],
	PermissionFlagsBits.Administrator
);
export const BOB = createMember("100000000000000031", "bob");
export const EVE = createMember("100000000000000032", "eve");
export const HELPER = createMember("100000000000000033", "helper", [STAFF]);

type Value = string | boolean | number | (string | APIAttachment)[];

/** What the member sees after an interaction */
export class Result {
	constructor(
		private readonly answer: InteractionAnswer,
		private readonly origin: { message?: APIMessage; member: Member },
		/** Resolved once the bot has nothing more to do */
		readonly done: Promise<void>
	) {}

	get hasModal() {
		return !!this.answer.modal;
	}

	get modal() {
		if (!this.answer.modal) throw new Error(`No modal, but: ${this.text}`);
		return { ...this.origin, data: this.answer.modal };
	}

	/** The message of the answer, or the edited one */
	get message() {
		if (!this.answer.message) throw new Error("The bot didn't answer with a message");
		return this.answer.message;
	}

	get text() {
		return this.answer.message ? textOf(this.answer.message) : "";
	}
}

export type Modal = Result["modal"];

function channel(id: string, name: string, denied = 0n): APITextChannel {
	const overwrite = { id: GUILD, type: 0, allow: "0", deny: denied.toString() };
	return {
		id,
		name,
		type: ChannelType.GuildText,
		guild_id: GUILD,
		position: 0,
		permission_overwrites: denied ? [overwrite] : [],
	} as unknown as APITextChannel;
}

function role(id: string, name: string, permissions = 0n) {
	return {
		id,
		name,
		permissions: permissions.toString(),
		position: 1,
		color: 0,
		colors: { primary_color: 0 },
		hoist: false,
		managed: false,
		mentionable: false,
		flags: 0,
	};
}

const EVERYONE = PermissionsBitField.resolve([
	"ViewChannel",
	"SendMessages",
	"SendMessagesInThreads",
	"CreatePrivateThreads",
	"EmbedLinks",
	"AttachFiles",
	"ReadMessageHistory",
]);

const ROLES: Raw = {
	[STAFF]: role(STAFF, "Staff"),
	[MODS]: role(MODS, "Mods"),
	[BOT_ROLE]: role(
		BOT_ROLE,
		"Bot",
		PermissionsBitField.resolve(["ManageThreads", "ManageMessages"])
	),
};

function rawMember({ user, roles, permissions }: Member) {
	return { user, roles, permissions, joined_at: new Date().toISOString(), flags: 0 };
}

export class Bot {
	readonly errors: unknown[] = [];
	readonly client = new Client({
		intents: [GatewayIntentBits.Guilds],
		partials: [Partials.Channel],
	});
	private listener!: (interaction: BaseInteraction) => Promise<void>;

	private constructor(readonly discord: FakeDiscord) {}

	static async start(discord = new FakeDiscord()) {
		const bot = new Bot(discord);
		vi.stubGlobal("fetch", discord.download);
		vi.spyOn(console, "error").mockImplementation((error) => bot.errors.push(error));
		if (!discord.channels.size) {
			for (const data of [
				channel(CONFIG, "config"),
				channel(TICKETS, "tickets"),
				channel(LOGS, "logs"),
				channel(
					PRIVATE,
					"private",
					PermissionFlagsBits.SendMessages | PermissionFlagsBits.ViewChannel
				),
			])
				discord.channels.set(data.id, data);
		}

		const { client } = bot;
		Object.assign(client, {
			user: Reflect.construct(ClientUser, [client, BOT_USER]),
			application: { id: BOT_USER.id, flags: new ApplicationFlagsBitField() },
		});
		Object.assign(client.rest, { request: discord.request });
		Reflect.get(client.guilds, "_add").call(client.guilds, {
			id: GUILD,
			name: "guild",
			owner_id: ADMIN.user.id,
			preferred_locale: "fr",
			roles: [role(GUILD, "@everyone", EVERYONE), ...Object.values(ROLES)],
			channels: [...discord.channels.values()],
			members: [
				rawMember({ user: BOT_USER, roles: [BOT_ROLE], permissions: "0" }),
				rawMember(HELPER),
			],
			features: [],
			emojis: [],
			stickers: [],
		});

		// Imported here: the memory of the bot is lost when the modules are reset
		const { default: handler } = await import("../../src/events/interaction");
		handler(client);
		// Called directly, to know when the interaction is over
		const [listener] = client.listeners("interactionCreate");
		client.removeAllListeners("interactionCreate");
		bot.listener = listener as unknown as Bot["listener"];
		return bot;
	}

	get guild() {
		return this.client.guilds.cache.get(GUILD)!;
	}

	/** The errors are unexpected unless they are taken by the test */
	takeErrors() {
		return this.errors.splice(0).map(String);
	}

	allowMessageContent() {
		this.client.application!.flags = new ApplicationFlagsBitField(
			ApplicationFlags.GatewayMessageContentLimited
		);
	}

	private async interact(
		type: InteractionType,
		data: Raw,
		{
			message,
			member = ADMIN,
			channelId = message?.channel_id ?? CONFIG,
		}: { message?: APIMessage; member?: Member; channelId?: string }
	) {
		const { discord, client } = this;
		const id = nextId();
		const token = `token${id}`;
		const answer: InteractionAnswer = { message };
		discord.answers.set(token, answer);

		let interaction: BaseInteraction | undefined;
		client.once("interactionCreate", (created) => {
			interaction = created;
		});
		const payload = {
			id,
			application_id: BOT_USER.id,
			type,
			token,
			version: 1,
			guild_id: GUILD,
			// Only a part of the channel, without its server
			channel: {
				...(discord.threads.get(channelId) ?? discord.channels.get(channelId)),
				guild_id: undefined,
			},
			channel_id: channelId,
			locale: "fr",
			guild_locale: "fr",
			member: rawMember(member),
			data,
			entitlements: [],
			authorizing_integration_owners: {},
			attachment_size_limit: 10 * 1024 * 1024,
			...(message ? { message } : {}),
		};
		Reflect.get(client, "actions").InteractionCreate.handle(structuredClone(payload));

		// A command can wait for its modal
		const done = this.listener(interaction!);
		let isDone = false;
		done.finally(() => {
			isDone = true;
		});
		await vi.waitUntil(() => isDone || answer.modal, { interval: 1 });
		await setImmediate();
		return new Result(answer, { message, member }, done);
	}

	async command(name: string, options: Record<string, string> = {}) {
		const channels = Object.values(options).filter((id) => this.discord.channels.has(id));
		return await this.interact(
			InteractionType.ApplicationCommand,
			{
				id: nextId(),
				name,
				type: 1,
				options: Object.entries(options).map(([name, value]) => ({
					name,
					value,
					type: channels.includes(value) ? 7 : 3,
				})),
				resolved: {
					channels: Object.fromEntries(
						channels.map((id) => [id, this.discord.channels.get(id)])
					),
				},
			},
			{}
		);
	}

	/** Right click on a message */
	async edit(message: APIMessage) {
		const { id } = message;
		return await this.interact(
			InteractionType.ApplicationCommand,
			{
				id: nextId(),
				name: "Edit ticket",
				type: 3,
				target_id: id,
				resolved: { messages: { [id]: message } },
			},
			{ channelId: message.channel_id }
		);
	}

	/** A button, an item of a "…" menu, or an option whose value is an id */
	async click(customId: string, message: APIMessage, member?: Member) {
		const menu = flatten(message.components).find(({ options }) =>
			options?.some(({ value }: Raw) => value === customId)
		);
		if (menu) return await this.select(menu.custom_id, message, [customId], member);
		const button = findComponent(message, customId);
		const isClickable =
			button?.type === ComponentType.Button ||
			button?.type === ComponentType.MenuActionItem;
		if (!isClickable || button.disabled)
			throw new Error(`No button ${customId} in: ${customIds(message).join(", ")}`);
		return await this.interact(
			InteractionType.MessageComponent,
			{ custom_id: customId, component_type: button.type },
			{ message, member }
		);
	}

	async select(customId: string, message: APIMessage, values: string[], member?: Member) {
		const menu = findComponent(message, customId);
		if (menu?.type !== ComponentType.StringSelect) throw new Error(`No menu ${customId}`);
		checkOptions(menu, values);
		if (values.length < (menu.min_values ?? 1)) throw new Error("Not enough values");
		return await this.interact(
			InteractionType.MessageComponent,
			{ custom_id: customId, component_type: ComponentType.StringSelect, values },
			{ message, member }
		);
	}

	/** Send a modal. The answers that are not given keep their default value */
	async submit(modal: Modal, answers: Record<string, Value> = {}) {
		const { data, message, member } = modal;
		const inputs: Raw[] = data.components.map(({ component }: Raw) => component);
		const unknown = Object.keys(answers).filter(
			(id) => !inputs.some(({ custom_id: input }) => input === id)
		);
		if (unknown.length) throw new Error(`No input ${unknown} in the modal`);

		const resolved: Raw = {};
		const components = inputs.map((input) => ({
			type: ComponentType.Label,
			id: 1,
			component: this.fill(input, answers[input.custom_id], resolved),
		}));
		return await this.interact(
			InteractionType.ModalSubmit,
			{ custom_id: data.custom_id, components, resolved },
			{ message, member }
		);
	}

	/** Click on a button that opens a modal, then send it */
	async fillFrom(customId: string, message: APIMessage, answers: Record<string, Value>) {
		return await this.submit((await this.click(customId, message)).modal, answers);
	}

	private fill(input: Raw, answer: Value | undefined, resolved: Raw) {
		const { type, custom_id, required = true } = input;
		const base = { type, custom_id, id: 1 };
		switch (type) {
			case ComponentType.TextInput: {
				const value = (answer ?? input.value ?? "") as string;
				if (required && !value) throw new Error(`${custom_id} is required`);
				if (value.length > (input.max_length ?? 4000))
					throw new Error(`${custom_id} is too long`);
				return { ...base, value };
			}
			case ComponentType.RadioGroup: {
				const selected = input.options.find((option: Raw) => option.default)?.value;
				const value = answer ?? selected;
				checkOptions(input, [value]);
				return { ...base, value };
			}
			case ComponentType.ColorPicker:
				return { ...base, value: answer ?? input.default ?? null };
			case ComponentType.Checkbox:
				return { ...base, value: answer ?? input.default ?? false };
		}

		const defaults = [
			...(input.default_values ?? []).map(({ id }: Raw) => id),
			...(input.options ?? [])
				.filter((option: Raw) => option.default)
				.map(({ value }: Raw) => value),
		];
		const selected = (answer ?? defaults) as (string | APIAttachment)[];
		if (required && !selected.length) throw new Error(`${custom_id} is required`);
		if (input.options) checkOptions(input, selected as string[]);
		const values = selected.map((value) => {
			if (typeof value !== "string") {
				resolved.attachments = { ...resolved.attachments, [value.id]: value };
				return value.id;
			}
			this.resolve(value, resolved);
			return value;
		});
		return { ...base, values };
	}

	/** Discord also sends the data of the selected roles, channels and users */
	private resolve(id: string, resolved: Raw) {
		const add = (key: string, data: unknown) => {
			resolved[key] = { ...resolved[key], [id]: data };
		};
		if (ROLES[id]) add("roles", ROLES[id]);
		if (this.discord.channels.has(id)) add("channels", this.discord.channels.get(id));
		const member = [ADMIN, BOB, EVE, HELPER].find(({ user }) => user.id === id);
		if (member) {
			add("users", member.user);
			const { user: _, ...data } = rawMember(member);
			add("members", data);
		}
	}
}

function checkOptions({ custom_id, options }: Raw, values: string[]) {
	const known = options.map(({ value }: Raw) => value);
	const unknown = values.filter((value) => !known.includes(value));
	if (unknown.length) throw new Error(`No option ${unknown} in ${custom_id}: ${known}`);
}

export function findComponent(message: APIMessage, customId: string) {
	return flatten(message.components).find(({ custom_id: id }) => id === customId);
}

export function customIds(message: APIMessage): string[] {
	return flatten(message.components).flatMap(({ custom_id: id }) => id ?? []);
}

export const test = base.extend<{ bot: Bot }>({
	// biome-ignore lint/correctness/noEmptyPattern: Vitest needs it
	bot: async ({}, use) => {
		const bot = await Bot.start();
		await use(bot);
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		expect(bot.errors).toEqual([]);
	},
});
