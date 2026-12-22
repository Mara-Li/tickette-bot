import { type Channel, TextChannel } from "discord.js";

export function isTextChannel(
	channel: Channel | null | undefined
): channel is TextChannel {
	// noinspection SuspiciousTypeOfGuard
	return channel instanceof TextChannel;
}
