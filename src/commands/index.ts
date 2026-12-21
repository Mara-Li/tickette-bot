import { embedCommands } from "./editEmbed";
import { editTemplate } from "./editTemplate";
import { create } from "./new";
import { privateThread } from "./private_thread";

export const slashCommands = [create, embedCommands, privateThread];
export const messageCommands = [editTemplate];

/** Every command to register on Discord */
export const commandsList = [...slashCommands, ...messageCommands];
