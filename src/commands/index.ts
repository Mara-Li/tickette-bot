import { editTicket } from "./editTicket";
import { create } from "./new";
import { privateThread } from "./private_thread";

export const slashCommands = [create, privateThread];
export const messageCommands = [editTicket];

/** Every command to register on Discord */
export const commandsList = [...slashCommands, ...messageCommands];
