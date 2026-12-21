# Tickette - Discord Ticket Bot

-> [Invite the bot](https://discord.com/api/oauth2/authorize?client_id=1186067111760629812&permissions=395137248256&scope=bot+applications.commands)

## Overview

Tickette is a Discord bot that creates customizable ticket systems using threads. When users click on a ticket button, a modal opens where they can fill in information you've configured. This information is then used to generate the ticket thread name and determine who gets access.

**Key Features:**
- **No Database Required** - All templates are stored as JSON files in your Discord server for maximum security
- **Thread-Based Tickets** - Easy management with Discord's native thread features (archive, add users, delete)
- **Customizable Fields** - Create modal forms with various input types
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

## What are Fields?

**Fields** are the input elements shown in the modal when a user opens a ticket. They allow you to collect information that can be used in the thread name.

### Field Properties

Each field has the following properties:

| Property      | Required | Description                                                           | Example                       |
|---------------|----------|-----------------------------------------------------------------------|-------------------------------|
| `id`          | ❌ No     | Unique identifier used as a variable in thread names (e.g., `{{id}}`). Automatic if empty | `type`, `issue`, `username`   |
| `name`        | ✅ Yes    | The question or label shown to the user (max 45 characters)           | "What is your problem?"       |
| `description` | ❌ No     | Help text shown under the question (max 100 characters)               | "Describe your issue briefly" |
| `required`    | ❌ No     | Whether the field must be filled (default: `false`)                   | `true` or `false`             |
| `type`        | ❌ No     | Input type (default: `short`)                                         | See types below               |

### Field Types

| Type          | Description            | Max Length      |
|---------------|------------------------|-----------------|
| `short`       | Single-line text input | 100 characters  |
| `paragraph`   | Multi-line text input  | 4000 characters |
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

You can use these pre-defined variables in your thread name template without creating fields:

| Variable       | Description                             | Example                  |
|----------------|-----------------------------------------|--------------------------|
| `{{nickname}}` | User's global Discord display name      | "JohnDoe123"             |
| `{{username}}` | User's Discord username (without @)     | "johndoe"                |
| `{{display}}`  | Server nickname (if set) or global name | "Johnny" or "JohnDoe123" |
| `{{user_id}}`  | User's Discord ID (snowflake)           | "123456789012345678"     |
| `{{date}}`     | Current date                            | "2025-10-10"             |
| `{{time}}`     | Current time (24h format)               | "14:30"                  |

---

# Commands Guide

## Important Notes

- **Template Storage**: Templates are saved as JSON files pinned in the channel where you run `/new`. Don't delete these messages: the ticket buttons need them
- **Message ID**: The `/embed` commands require a `message_id`. Enable Developer Mode in Discord, right-click the message, and select "Copy Message ID"
- **Message Link**: You can also use a Discord message link instead of just the ID
- **Channel Context**: If using only the message ID (not a link), run the command in the same channel as the message

---

## `/new` - Create a New Ticket Type

The command has no parameter: it opens a form, then a panel only you can see.

1. **Fill in the form**

   | Input       | Description                                                       |
   |-------------|-------------------------------------------------------------------|
   | Title       | The title shown on the embed                                      |
   | Message     | The message content in the embed                                  |
   | Thread name | Template for thread names (use variables like `{{nickname}}`)     |
   | Roles       | Role(s) added to every ticket                                     |
   | Channel     | Where the ticket button will be posted and threads created        |

2. **Complete the ticket type from the panel**
   - **Edit** the general information, or any field
   - **Add a field** (up to 5), or **remove** one
   - Choose if the roles are **pinged** when a ticket is created
   - The panel warns you when the thread name uses a variable that no field defines
3. **Click on "Create"**: the template is saved and pinned in the current channel, and the ticket button is sent in the chosen one

> [!note]
> Nothing is saved before you click on "Create". The panel expires after one hour without activity, or if the bot restarts.

---

## "Edit ticket template" - Edit a Ticket Type

Right-click on the template message (the one with the `ticket.json` file), then **Apps > Edit ticket template**. On mobile, long-press the message.

The same panel opens, to edit the thread name, the roles, the ping and the fields. Click on "Save" to update the template: the existing ticket buttons use it immediately.

> [!note]
> The title and message of the embed are not part of the template: use `/embed edit` to change them.

---

## `/embed` - Manage Embed Appearance

### `/embed edit` - Edit the Embed

Modifies the appearance of the ticket button embed.

> [!important]
> This command must be used in the channel where the embed is located.

#### Parameters

| Parameter     | Required | Description                                                        |
|---------------|----------|--------------------------------------------------------------------|
| `message_id`  | ✅ Yes    | ID or link of the **embed message** (not the JSON template)        |
| `title`       | ❌ No     | New embed title                                                    |
| `description` | ❌ No     | New embed content                                                  |
| `color`       | ❌ No     | Hex code (`#FF5733`), RGB (`(255, 87, 51)`), or color name (`Red`) |
| `thumbnail`   | ❌ No     | Image attachment for the embed thumbnail                           |
| `channel`     | ❌ No     | Move the embed to a different channel                              |

> [!note]
> When moving to another channel, the original embed is deleted and recreated in the new location.

#### Example Usage

```
/embed edit
  message_id: 9876543210
  color: #00FF00
  title: "🎫 Open a Support Ticket"
```

---

### `/embed recreate` - Recreate a Deleted Embed

Recreates the ticket button embed if it was accidentally deleted.

#### Parameters

| Parameter     | Required | Description                             |
|---------------|----------|-----------------------------------------|
| `channel`     | ✅ Yes    | Channel where to create the embed       |
| `message_id`  | ✅ Yes    | ID or link of the template JSON message |
| `title`       | ✅ Yes    | Embed title                             |
| `description` | ✅ Yes    | Embed content                           |

#### Example Usage

```
/embed recreate
  channel: #tickets
  message_id: 1234567890
  title: "Support Tickets"
  description: "Click below to open a ticket"
```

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

## Need Help?

If you encounter issues or have questions:
1. Check that you have the `Manage Channels` permission
2. Verify you're using the correct message ID
3. Ensure Developer Mode is enabled in Discord settings
4. Make sure the bot has appropriate permissions in the channels

The footer of each embed contains the `channel_id` and `message_id` for reference.
