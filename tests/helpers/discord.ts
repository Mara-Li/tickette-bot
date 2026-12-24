/**
 * A fake Discord API, in memory: only the routes used by the bot exist.
 * It refuses what Discord would refuse, so a panel over the limits makes the test fail.
 */
import {
	type APIAttachment,
	type APIMessage,
	type APITextChannel,
	type APIThreadChannel,
	type APIUser,
	ChannelType,
	ComponentType,
	DiscordAPIError,
	InteractionResponseType,
	MessageFlags,
	type RawFile,
} from "discord.js";

export const GUILD = "100000000000000001";
export const CONFIG = "100000000000000002";
export const TICKETS = "100000000000000003";
export const LOGS = "100000000000000004";
export const PRIVATE = "100000000000000005";
export const STAFF = "100000000000000010";
export const MODS = "100000000000000011";
export const BOT_ROLE = "100000000000000012";

export const BOT_USER = createUser("100000000000000020", "bot", true);

// biome-ignore lint/suspicious/noExplicitAny: raw data, with a different shape for each component
export type Raw = Record<string, any>;

interface Request {
	method: string;
	path: string;
	body: Raw;
}

/** Shown to the user who made the interaction */
export interface InteractionAnswer {
	modal?: Raw;
	message?: APIMessage;
}

const MAX_COMPONENTS = 40;
const MAX_TEXT = 4000;

let lastId = 200000000000000000n;
export function nextId() {
	lastId += 1n;
	return lastId.toString();
}

export function createUser(id: string, username: string, bot = false): APIUser {
	const name = username[0].toUpperCase() + username.slice(1);
	return { id, username, global_name: name, discriminator: "0", avatar: null, bot };
}

/** A component and everything inside, in the order of the display */
export function flatten(component: unknown): Raw[] {
	if (Array.isArray(component)) return component.flatMap(flatten);
	if (!component) return [];
	const raw = component as Raw;
	return [
		raw,
		...flatten(raw.components),
		...flatten(raw.accessory),
		...flatten(raw.component),
		// The items of a collapsible and the groups of a "…" menu are not components
		...[...(raw.items ?? []), ...(raw.groups ?? [])].flatMap((item: Raw) =>
			flatten(item.components)
		),
	];
}

/** Every text of a message, without the labels of the components */
export function textOf({ content, embeds, components }: APIMessage) {
	return [
		content,
		...embeds.flatMap(({ title, description, fields = [] }) => [
			title,
			description,
			...fields.map(({ name, value }) => `${name}: ${value}`),
		]),
		...flatten(components).map((component) => component.content),
	]
		.filter(Boolean)
		.join("\n");
}

export class FakeDiscord {
	readonly channels = new Map<string, APITextChannel>();
	readonly messages = new Map<string, APIMessage>();
	readonly threads = new Map<string, APIThreadChannel>();
	readonly threadMembers = new Map<string, Set<string>>();
	readonly emojis: Raw[] = [];
	readonly requests: Request[] = [];
	/** Content of the files, by url */
	readonly files = new Map<string, Buffer>();
	/** By token of interaction */
	readonly answers = new Map<string, InteractionAnswer>();
	private readonly failures: { method: string; path: RegExp }[] = [];

	/** Make the next matching request fail */
	failNext(method: string, path: RegExp) {
		this.failures.push({ method, path });
	}

	messagesIn(channelId: string) {
		return [...this.messages.values()].filter(
			(message) => message.channel_id === channelId
		);
	}

	/** Replace the global fetch: the bot downloads its files with it */
	readonly download = async (url: string | URL | globalThis.Request) => {
		const file = this.files.get(String(url));
		return file
			? new Response(new Uint8Array(file))
			: new Response(null, { status: 404 });
	};

	addFile(name: string, content: string | Buffer = "content") {
		const id = nextId();
		const url = `https://cdn.discordapp.com/${id}/${name}?ex=1`;
		this.files.set(url, Buffer.from(content));
		const file: APIAttachment = {
			id,
			filename: name,
			size: 10,
			url,
			proxy_url: url,
			content_type: name.endsWith(".zip") ? "application/zip" : "image/png",
		};
		return file;
	}

	addMessage(channelId: string, message: Partial<APIMessage> = {}) {
		const created: APIMessage = {
			id: nextId(),
			channel_id: channelId,
			author: BOT_USER,
			content: "",
			embeds: [],
			components: [],
			attachments: [],
			timestamp: new Date().toISOString(),
			edited_timestamp: null,
			type: 0,
			flags: 0,
			mentions: [],
			mention_roles: [],
			pinned: false,
			tts: false,
			mention_everyone: false,
			...message,
		};
		this.messages.set(created.id, created);
		return created;
	}

	readonly request = async (options: {
		method: string;
		fullRoute: string;
		body?: unknown;
		files?: RawFile[];
		query?: URLSearchParams;
	}): Promise<unknown> => {
		const { method, files = [], query = new URLSearchParams() } = options;
		const path = decodeURIComponent(options.fullRoute);
		const body: Raw = JSON.parse(JSON.stringify(options.body ?? {}));
		this.requests.push({ method, path, body });

		const failure = this.failures.findIndex(
			(failure) => failure.method === method && failure.path.test(path)
		);
		if (failure >= 0) {
			this.failures.splice(failure, 1);
			throw new Error(`${method} ${path} failed`);
		}

		const [root, id, resource, target, last] = path.slice(1).split("/");
		const route = `${method} ${root}/${resource ?? ""}`;
		// The answers are copied: the bot must not change the data of the API
		return structuredClone(
			this.handle(route, { id, target, last, body, files, query, path })
		);
	};

	private handle(
		route: string,
		{
			id,
			target,
			last,
			body,
			files,
			query,
			path,
		}: {
			id: string;
			target?: string;
			last?: string;
			body: Raw;
			files: RawFile[];
			query: URLSearchParams;
			path: string;
		}
	): unknown {
		switch (route) {
			case `POST interactions/${path.split("/")[3]}`:
				return this.answer(path.split("/")[3], body);
			case `POST webhooks/${path.split("/")[3]}`:
				return this.addMessage(CONFIG, checkMessage(body));
			case `PATCH webhooks/${path.split("/")[3]}`: {
				const message = this.answers.get(path.split("/")[3])?.message;
				if (last !== "@original" || !message) throw unknownError(10008, path);
				return this.editMessage(message, body, files);
			}
			case "GET guilds/emojis":
				return this.emojis;
			case "GET guilds/threads":
				return {
					threads: [...this.threads.values()].filter(
						(thread) => !thread.thread_metadata?.archived
					),
					members: [],
				};
			case "GET channels/":
			case "PATCH channels/": {
				const channel = this.threads.get(id) ?? this.channels.get(id);
				if (!channel) throw unknownError(10003, path);
				if ("thread_metadata" in channel) {
					const { archived, locked } = body;
					if (archived !== undefined) channel.thread_metadata!.archived = archived;
					if (locked !== undefined) channel.thread_metadata!.locked = locked;
				}
				return channel;
			}
			case "POST channels/threads":
				return this.addThread(id, body);
			case "PUT channels/thread-members":
				this.threadMembers.get(id)?.add(target!);
				return;
			case "GET channels/messages":
				if (target === "pins") return this.pins(id);
				return target ? this.findMessage(target, path) : this.history(id, query);
			case "PUT channels/messages":
			case "PUT channels/pins": {
				const message = this.findMessage(last ?? target!, path);
				message.pinned = true;
				return;
			}
			case "POST channels/messages": {
				const thread = this.threads.get(id);
				// Discord opens the thread again
				if (thread) thread.thread_metadata!.archived = false;
				const message = this.addMessage(id, { ...checkMessage(body), attachments: [] });
				return this.attach(message, files);
			}
			case "DELETE channels/":
				this.threads.delete(id);
				return;
			case "PATCH channels/messages":
				return this.editMessage(this.findMessage(target!, path), body, files);
			case "DELETE channels/messages":
				this.messages.delete(this.findMessage(target!, path).id);
				return;
			default:
				throw new Error(`Unknown route: ${route} (${path})`);
		}
	}

	private answer(token: string, { type, data }: Raw) {
		const answer = this.answers.get(token) ?? {};
		this.answers.set(token, answer);
		switch (type) {
			case InteractionResponseType.ChannelMessageWithSource:
			case InteractionResponseType.DeferredChannelMessageWithSource:
				answer.message = this.addMessage(CONFIG, checkMessage(data ?? {}));
				// Only its author can see it: it is not a message of the channel
				this.messages.delete(answer.message.id);
				break;
			case InteractionResponseType.UpdateMessage:
				if (!answer.message) throw new Error("No message to update");
				this.editMessage(answer.message, data);
				break;
			case InteractionResponseType.Modal:
				answer.modal = checkModal(data);
				break;
		}
		return {
			interaction: { id: nextId(), type: 3 },
			resource: { type, message: answer.message },
		};
	}

	private findMessage(id: string, path: string) {
		const message = this.messages.get(id);
		if (!message) throw unknownError(10008, path);
		return message;
	}

	private editMessage(message: APIMessage, body: Raw, files: RawFile[] = []) {
		if (this.threads.get(message.channel_id)?.thread_metadata?.archived)
			throw unknownError(50083, `message ${message.id}`);
		const edited = { ...message };
		if (body.attachments) edited.attachments = [];
		for (const key of ["content", "embeds", "components", "flags"] as const)
			if (key in body) Object.assign(edited, { [key]: body[key] ?? "" });
		// A refused edit changes nothing
		Object.assign(message, checkMessage(edited));
		return this.attach(message, files);
	}

	private attach(message: APIMessage, files: RawFile[]) {
		for (const { name, data } of files)
			message.attachments.push(this.addFile(name, Buffer.from(data as Buffer)));
		const urls = new Map(message.attachments.map(({ filename, url }) => [filename, url]));
		message.components = JSON.parse(
			JSON.stringify(message.components).replace(
				/attachment:\/\/([\w.]+)/g,
				(_, name) => urls.get(name) ?? "missing"
			)
		);
		return message;
	}

	private addThread(parentId: string, { name }: Raw) {
		const thread = {
			id: nextId(),
			name,
			type: ChannelType.PrivateThread,
			guild_id: GUILD,
			parent_id: parentId,
			owner_id: BOT_USER.id,
			member_count: 1,
			message_count: 0,
			thread_metadata: {
				archived: false,
				locked: false,
				auto_archive_duration: 60,
				archive_timestamp: new Date().toISOString(),
			},
		} as unknown as APIThreadChannel;
		this.threads.set(thread.id, thread);
		this.threadMembers.set(thread.id, new Set());
		return thread;
	}

	private pins(channelId: string) {
		const items = this.messagesIn(channelId)
			.filter(({ pinned }) => pinned)
			.map((message) => ({ pinned_at: message.timestamp, message }));
		return { items, has_more: false };
	}

	/** The newest messages first */
	private history(channelId: string, query: URLSearchParams) {
		const limit = Number(query.get("limit") ?? 50);
		const before = query.get("before");
		const after = query.get("after");
		const messages = this.messagesIn(channelId).filter(
			({ id }) =>
				(!before || BigInt(id) < BigInt(before)) && (!after || BigInt(id) > BigInt(after))
		);
		return (after ? messages.slice(0, limit) : messages.slice(-limit)).reverse();
	}
}

function unknownError(code: number, path: string) {
	return new DiscordAPIError(
		{ code, message: `Error ${code}` },
		code,
		404,
		"GET",
		path,
		{}
	);
}

function checkCustomIds(components: Raw[]) {
	const ids = components.map(({ custom_id: id }) => id).filter(Boolean);
	if (new Set(ids).size !== ids.length) throw new Error(`Duplicated id among ${ids}`);
	if (ids.some((id) => id.length > 100)) throw new Error("Custom id too long");
}

function checkMessage<T extends Raw>(message: T) {
	const components = flatten(message.components);
	checkCustomIds(components);
	const { flags = 0, content, embeds } = message;
	if (!(flags & MessageFlags.IsComponentsV2)) return message;
	if (content || embeds?.length)
		throw new Error("Components V2 with a content or embeds");
	if (components.length > MAX_COMPONENTS)
		throw new Error(`Too many components: ${components.length}`);
	const text = components.map(({ content = "" }) => content).join("");
	if (text.length > MAX_TEXT) throw new Error(`Text too long: ${text.length}`);
	return message;
}

function checkModal(modal: Raw) {
	const { length } = modal.components;
	if (length < 1 || length > 5) throw new Error(`${length} components in a modal`);
	const components = flatten(modal.components);
	checkCustomIds(components);
	if (components.some(({ type, label }) => type === ComponentType.Label && !label))
		throw new Error("Empty label");
	return modal;
}
