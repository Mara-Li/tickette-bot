/**
 * The type of the input field
 * - short: single line input
 * - paragraph: multi line input
 * - choice: one answer among the options of the field
 * - file: file upload
 * - user: user select
 * - role: role select
 * - channel: channel select
 * - mention: mention select
 */
export const TEMPLATE_TYPES = [
	"short",
	"paragraph",
	"choice",
	"file",
	"user",
	"role",
	"channel",
	"mention",
] as const;

export type TemplateType = (typeof TEMPLATE_TYPES)[number];

/** Discord allows at most 5 components in a modal */
export const MAX_FIELDS = 5;

/** Discord allows at most 25 options in a select menu */
export const MAX_CHOICES = 25;

export interface TemplateModals {
	name: string;
	description: string;
	type: TemplateType;
	required: boolean;
	id: string;
	/** Only for the "choice" type */
	options?: string[];
}

export interface Ticket {
	fields: TemplateModals[];
	roles: string[]; // role id
	threadName: string;
	ping?: boolean;
	/** First message of the ticket */
	welcome?: string;
	/** How many tickets of this type a member can have open. No limit if not set */
	maxOpen?: number;
	/** Id of the channel of the logs */
	logs?: string;
	/** Attach a copy of the messages to the logs when a ticket is closed */
	transcript?: boolean;
}
