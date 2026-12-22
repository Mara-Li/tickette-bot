/**
 * @module tickets/registry
 * @desc Remember who opened each ticket, to limit their number.
 * There is no database: the button to close a ticket contains its author and its template,
 * and it is read again after a restart.
 */
import type { AnyThreadChannel, Guild } from "discord.js";

import { formatRef, parseRef, type TemplateRef } from "./template";

export const CLOSE_TICKET = "ticket:close";

interface OpenedTicket {
	opener: string;
	ref: TemplateRef;
}

/** By thread id. Null if the thread is not a ticket */
const tickets = new Map<string, OpenedTicket | null>();

/** The first messages of a ticket are the mention of the roles, then the close button */
const SEARCHED_MESSAGES = 10;

export function closeId({ opener, ref }: OpenedTicket) {
	return `${CLOSE_TICKET}:${opener}:${formatRef(ref)}`;
}

export function parseCloseId(customId: string): OpenedTicket | undefined {
	const [, opener, text] = /^ticket:close:(\d+):(.+)$/.exec(customId) ?? [];
	const ref = parseRef(text);
	return ref && { opener, ref };
}

export function registerTicket(threadId: string, ticket: OpenedTicket) {
	tickets.set(threadId, ticket);
}

/** Tickets of this type that a member has open, among the known ones */
export function openTickets(guild: Guild, { opener, ref }: OpenedTicket) {
	const threads: AnyThreadChannel[] = [];
	for (const [threadId, ticket] of tickets) {
		if (ticket?.opener !== opener || ticket.ref.messageId !== ref.messageId) continue;
		const thread = guild.channels.cache.get(threadId);
		if (thread?.isThread() && !thread.archived && !thread.locked) threads.push(thread);
	}
	return threads;
}

/** Find the tickets opened before the last restart */
export async function refreshTickets(guild: Guild) {
	const { threads } = await guild.channels.fetchActiveThreads();
	const unknown = threads.filter(
		(thread) => thread.ownerId === guild.client.user.id && !tickets.has(thread.id)
	);
	await Promise.all(
		unknown.map(async (thread) => {
			const ticket = await readOpenedTicket(thread);
			// It may have been registered in the meantime
			if (!tickets.has(thread.id)) tickets.set(thread.id, ticket);
		})
	);
}

async function readOpenedTicket(thread: AnyThreadChannel): Promise<OpenedTicket | null> {
	const messages = await thread.messages.fetch({
		after: thread.id,
		limit: SEARCHED_MESSAGES,
	});
	for (const message of messages.values()) {
		if (message.author.id !== thread.client.user.id) continue;
		for (const row of message.components) {
			if (!("components" in row)) continue;
			for (const component of row.components) {
				const ticket =
					"customId" in component && component.customId
						? parseCloseId(component.customId)
						: undefined;
				if (ticket) return ticket;
			}
		}
	}
	return null;
}
