# Tickette - Discord Ticket Bot

-> [Invite the bot](https://discord.com/api/oauth2/authorize?client_id=1186067111760629812&permissions=395137248256&scope=bot+applications.commands)

## Overview

Tickette is a Discord bot that creates customizable ticket systems using threads. When users click on a ticket button, a modal opens where they can fill in information you've configured. This information is then used to generate the ticket thread name and determine who gets access.

**Key Features:**
- **No Database Required** - All templates are stored as JSON files in your Discord server for maximum security
- **Thread-Based Tickets** - Easy management with Discord's native thread features (archive, add users, delete)
- **Customizable Fields** - Create modal forms with various input types, including lists of choices and files
- **Several Ticket Types per Message** - As buttons or as a menu
- **FAQ** - Questions to unfold on the public message, before opening a ticket
- **Close Button, Limits and Logs** - Close and reopen tickets, limit them per member, and follow them in a channel
- **Dynamic Thread Names** - Use templates with variables that get replaced by user input

> [!important]
> Commands can only be used by users with the `Manage Channels` permission.

---

# Understanding Templates and Fields

## What is a Template?

A **template** is a blueprint for creating tickets. Each template contains:
- **Thread Name Template** - Pattern for naming the ticket thread (e.g., `{{type}} | {{nickname}}`)
- **Role(s)** - Role(s) automatically added to the ticket thread
- **Optional Fields** - Custom form fields shown in the modal
- **Options** - Welcome message, limit per member, logs (see [the options](#ticket-options))

## What are Fields?

**Fields** are the input elements shown in the modal when a user opens a ticket. They allow you to collect information that can be used in the thread name and the welcome message.

### Field Properties

Each field has the following properties:

| Property      | Required | Description                                                           | Example                       |
|---------------|----------|-----------------------------------------------------------------------|-------------------------------|
| `id`          | ❌ No     | Unique identifier used as a variable (e.g., `{{id}}`). Automatic if empty | `type`, `issue`, `username`   |
| `name`        | ✅ Yes    | The question or label shown to the user (max 45 characters)           | "What is your problem?"       |
| `description` | ❌ No     | Help text shown under the question (max 100 characters)               | "Describe your issue briefly" |
| `required`    | ❌ No     | Whether the field must be filled (default: `false`)                   | `true` or `false`             |
| `type`        | ❌ No     | Input type (default: `short`)                                         | See types below               |

### Field Types

| Type          | Description            | Max Length      |
|---------------|------------------------|-----------------|
| `short`       | Single-line text input | 4000 characters |
| `paragraph`   | Multi-line text input  | 4000 characters |
| `choice`      | One answer among a list | 25 choices of 100 characters |
| `file`        | File upload (sent again in the ticket) | 5 files |
| `user`        | User selector          | N/A             |
| `role`        | Role selector          | N/A             |
| `mention`     | User or role selector  | N/A             |
| `channel`     | Channel selector       | N/A             |

### Example

If you create a field with:
- **id**: `problem_type`
- **name**: "What type of issue?"
- **type**: `short`
- **required**: `true`
- **description**: "e.g., Technical, Billing, General"

And set the thread name template to: `{{problem_type}} - {{nickname}}`

When a user fills in "Technical Support" and their nickname is "John", the thread will be named: **"Technical Support - John"**

## Built-in Template Variables

You can use these pre-defined variables in the thread name and the welcome message without creating fields:

| Variable       | Description                             | Example                  |
|----------------|-----------------------------------------|--------------------------|
| `{{nickname}}` | User's global Discord display name      | "JohnDoe123"             |
| `{{username}}` | User's Discord username (without @)     | "johndoe"                |
| `{{display}}`  | Server nickname (if set) or global name | "Johnny" or "JohnDoe123" |
| `{{user_id}}`  | User's Discord ID (snowflake)           | "123456789012345678"     |
| `{{date}}`     | Current date                            | "10/12/2025" (DD/MM/YYYY) |
| `{{time}}`     | Current time (24h format)               | "14:30"                  |

## Ticket Options

| Option               | Description                                                                          |
|----------------------|--------------------------------------------------------------------------------------|
| Welcome message      | First message of the ticket, with the same variables as the thread name              |
| Limit per member     | How many tickets of this type a member can have open at the same time                |
| Logs                 | Channel where the bot reports the tickets being opened, closed and reopened          |
| Copy of the messages | Text file with the messages of the ticket, sent in the logs when it is closed         |
| Ping the roles       | Otherwise, the roles are added to the ticket without notification                    |

> [!important]
> The copy of the messages needs the **Message Content** intent: enable it in the [Discord developer portal](https://discord.com/developers/applications) (Bot > Privileged Gateway Intents), then restart the bot. Without it, Discord hides the messages from the bot, and no copy is made.

---

# Closing a Ticket

Each ticket starts with a **"Close the ticket"** button. The member who opened the ticket, its roles, and the members with the `Manage Threads` permission can use it, with an optional reason. The thread is then locked and archived.

The roles of the ticket and the members with the `Manage Threads` permission can **reopen** it, from the closing message or from the logs.

> [!note]
> - The bot needs the `Manage Threads` permission to lock the thread. Without it, the ticket is only archived
> - A thread archived by Discord after a period of inactivity doesn't count in the limit per member
> - The staff can reopen a ticket even if its author reached the limit

---

# Commands Guide

## Important Notes

- **Template Storage**: Templates are saved as JSON files pinned in the channel where you run `/new`, or in the one you choose with `template_channel`. Don't delete these messages: the ticket buttons need them
- **No Message ID**: To edit something, right-click on its message, then **Apps > Edit ticket**. On mobile, long-press the message

---

## `/new` - Create a New Ticket Type

The command opens a form, then a panel only you can see.

| Parameter          | Required | Description                                                                 |
|--------------------|----------|-----------------------------------------------------------------------------|
| `template_channel` | ❌ No     | Where the template is saved, such as a private channel (default: this channel) |

1. **Fill in the form**

   | Input       | Description                                                       |
   |-------------|-------------------------------------------------------------------|
   | Title       | The title of the public message                                   |
   | Message     | The content of the public message                                 |
   | Thread name | Template for thread names (use variables like `{{nickname}}`)     |
   | Roles       | Role(s) added to every ticket                                     |
   | Ticket channel | Where the message with the button is sent. Each ticket is a private thread of this channel |

2. **Complete the ticket type from the panel**
   - **Edit** the general information, with the button next to the title
   - **Add a field** (up to 5)
   - **Edit** a field, with the button next to it: its question, its choices if it is a list, or remove it
   - Set the [**options**](#ticket-options) of the ticket
   - Change the **look of the message**, with a live preview (see [the options](#on-the-public-message))
   - The panel warns you when the thread name or the welcome message uses a variable that no field defines
3. **Click on "Create"**: the template is saved and pinned in its channel, and the message with the button is sent in the ticket channel

> [!note]
> Nothing is saved before you click on "Create". The panel expires after one hour without activity, or if the bot restarts.

---

## "Edit ticket" - Edit a Ticket Type

Right-click on a message, then **Apps > Edit ticket**. What you can edit depends on the message.

### On the template

The template is the message with the `ticket.json` file. The panel of `/new` opens again, to edit the thread name, the roles, the options and the fields. Click on "Save" to update the template: the existing ticket buttons use it immediately.

If the public message was deleted, **"Send the message again"** creates a new one.

### On the public message

The public message is the one with the button to create a ticket. Each part of the message has its own "Edit" button. A preview is updated after each change, and nothing is applied before you click on "Save".

| Button | Options                                                                              |
|--------|--------------------------------------------------------------------------------------|
| Text   | Title, message (max 3500 characters), footer, and channel                            |
| Look   | Color, thumbnail and its size, and banner. The images are uploaded from the form (max 10 MB) |
| Types of tickets | Text, emoji (standard, or the name of an emoji of the server) and color of each button. See below |
| FAQ    | Up to 5 questions, which the members can unfold to read the answers before opening a ticket. The whole message can't exceed 4000 characters |

In **Look**, the 🗑️ buttons remove the color, the thumbnail or the banner.

#### Several types of tickets on the same message

1. Create each type with `/new`
2. Edit one of the public messages, then open **"Types of tickets"**
3. **Add a type**: choose a pinned template, or paste the link of the message with its `ticket.json` file
4. Click on a type to edit it, or on 🗑️ to remove it from the message
5. Choose to display them as **buttons**, or as a **menu** with a description for each type

A message can have up to 10 types. Removing one from the message keeps its template. You can then delete the public messages you no longer need.

> [!note]
> When you choose another channel, the message is sent there and the original one is deleted.

> [!note]
> The embeds sent by the previous versions still work. They are converted to the new format the first time you save them.

---

## `/private_thread` - Create a Private Thread

Creates a new private thread in any text channel and invites selected users or roles to it.

> [!note]
> This command is independent of the ticket system and can be used to quickly create private discussions.

### Parameters

| Parameter | Required | Description                                    |
|-----------|----------|------------------------------------------------|
| `name`    | ✅ Yes    | The name of the private thread                 |
| `message` | ❌ No     | The first message to post in the thread        |

### How It Works

1. Run the command with the thread name (and optional message)
2. A modal will appear where you can select users and/or roles to invite
3. The bot creates the private thread and adds all selected users
4. If you select roles, all members with those roles will be added to the thread

> [!important]
> - The bot needs permission to create threads in the channel
> - Private threads are only visible to invited members
> - You can select up to 25 users/roles in the modal
> - The user who runs the command is automatically added to the thread

### Example Usage

```
/private_thread
  name: "Team Discussion - Project Alpha"
  message: "Let's discuss the new project requirements here."
```

After running this command, a modal will open where you can select which users or roles should be added to the private thread.

---

## Development

```bash
bun install
bun run dev        # start the bot, and restart it on each change
bun run test       # run the tests once (test:watch to keep them running)
bun run typecheck  # check the types of the bot and of the tests
```

The tests use [Vitest](https://vitest.dev). They run the real bot with a fake Discord API (`tests/helpers`), so they need neither a token nor a server.

---

## Need Help?

If you encounter issues or have questions:
1. Check that you have the `Manage Channels` permission
2. Make sure the bot has appropriate permissions in the channels
