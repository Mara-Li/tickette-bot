import { loadEnvFile } from "node:process";
import { Client, GatewayIntentBits, Partials } from "discord.js";

import pkg from "../package.json" with { type: "json" };
import interaction from "./events/interaction";
import join from "./events/join";
import ready from "./events/ready";

if (process.env.ENV === "production") loadEnvFile(".env.prod");
else loadEnvFile(".env");

export const client = new Client({
	intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers],
	partials: [Partials.Channel, Partials.GuildMember, Partials.User],
});

export const VERSION = pkg.version ?? "0.0.0";

try {
	ready(client);
	interaction(client);
	join(client);
} catch (error) {
	console.error(error);
}

client.login(process.env.DISCORD_TOKEN).then().catch(console.error);
