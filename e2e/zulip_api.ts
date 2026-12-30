/// <reference types="node" />

// A small client for the Zulip server's REST API, used to set up test
// data and to act as other users while a test drives the app.

import * as z from "zod/mini";

// The same server that `vite.config.ts` forwards API requests to.
export const zulip_server_url = process.env["ZULIP_SERVER_URL"] ?? "http://localhost:9991";

type Params = Record<string, string | number | boolean | object>;

const success_schema = z.object({result: z.literal("success")});

async function request<T>(options: {
    auth: {email: string; api_key: string} | undefined;
    method: "GET" | "POST" | "PATCH" | "DELETE";
    path: string;
    params?: Params;
    schema: z.ZodMiniType<T>;
}): Promise<T> {
    const params = new URLSearchParams();
    const entries = Object.entries(options.params ?? {});
    for (const [key, value] of entries) {
        params.append(key, typeof value === "object" ? JSON.stringify(value) : String(value));
    }
    const url = new URL(`/api/v1${options.path}`, zulip_server_url);
    const headers = new Headers();
    if (options.auth !== undefined) {
        headers.set(
            "Authorization",
            `Basic ${Buffer.from(`${options.auth.email}:${options.auth.api_key}`).toString("base64")}`,
        );
    }
    let body: URLSearchParams | null = null;
    if (options.method === "GET") {
        url.search = params.toString();
    } else {
        body = params;
    }
    const response = await fetch(url, {method: options.method, headers, body});
    const json: unknown = await response.json();
    if (!response.ok) {
        throw new Error(
            `${options.method} ${options.path} failed with ${response.status}: ${JSON.stringify(json)}`,
        );
    }
    return options.schema.parse(json);
}

export type ZulipUser = {
    email: string;
    api_key: string;
    user_id: number;
    full_name: string;
};

export type SessionCookie = {
    name: string;
    value: string;
    domain: string;
    path: string;
    expires: number;
    httpOnly: boolean;
    secure: boolean;
    sameSite: "Lax";
};

const api_key_schema = z.object({api_key: z.string()});
const own_user_schema = z.object({user_id: z.number(), full_name: z.string()});

// Logs in as a user of the development server, through the
// development-only endpoint that its /devlogin/ page uses.
export async function dev_login(email: string): Promise<ZulipUser> {
    const {api_key} = await request({
        auth: undefined,
        method: "POST",
        path: "/dev_fetch_api_key",
        params: {username: email},
        schema: api_key_schema,
    });
    const {user_id, full_name} = await request({
        auth: {email, api_key},
        method: "GET",
        path: "/users/me",
        schema: own_user_schema,
    });
    return {email, api_key, user_id, full_name};
}

// Signs in as a user as the server's /devlogin/ page does. Returns
// the cookies a browser gets, for a Playwright storageState.
export async function dev_login_cookies(email: string): Promise<SessionCookie[]> {
    const response = await fetch(new URL("/accounts/login/local/", zulip_server_url), {
        method: "POST",
        body: new URLSearchParams({direct_email: email}),
        redirect: "manual",
    });
    const cookies = response.headers.getSetCookie().map((header) => {
        const [pair = ""] = header.split(";", 1);
        const separator = pair.indexOf("=");
        return {
            name: pair.slice(0, separator),
            value: pair.slice(separator + 1),
            domain: "localhost",
            path: "/",
            expires: -1,
            httpOnly: true,
            secure: false,
            sameSite: "Lax" as const,
        };
    });
    if (cookies.every((cookie) => cookie.name !== "sessionid")) {
        throw new Error(`Could not log in as ${email}: ${response.status}.`);
    }
    return cookies;
}

// Through the development-only endpoint that makes up a name and an
// email. Returns the session's cookies.
async function sign_up(): Promise<string[]> {
    const response = await fetch(new URL("/devtools/register_user/", zulip_server_url), {
        method: "POST",
        redirect: "manual",
    });
    return response.headers.getSetCookie().map((header) => header.split(";", 1)[0] ?? "");
}

export async function register_user(): Promise<ZulipUser> {
    let cookies = await sign_up();
    // Two sign-ups at the same moment get the same email, and the
    // server then signs in only one of them.
    for (let retries = 0; retries < 5 && cookies.length === 0; retries += 1) {
        cookies = await sign_up();
    }
    const own_user = await fetch(new URL("/json/users/me", zulip_server_url), {
        headers: {Cookie: cookies.join("; ")},
    });
    const {delivery_email} = z.object({delivery_email: z.string()}).parse(await own_user.json());
    return dev_login(delivery_email);
}

export async function deactivate_user(admin: ZulipUser, user_id: number): Promise<void> {
    await request({
        auth: admin,
        method: "DELETE",
        path: `/users/${user_id}`,
        schema: success_schema,
    });
}

const subscriptions_schema = z.object({
    subscriptions: z.array(
        z.object({
            stream_id: z.number(),
            name: z.string(),
            is_archived: z.optional(z.boolean()),
        }),
    ),
});

export async function get_subscriptions(
    user: ZulipUser,
): Promise<{stream_id: number; name: string}[]> {
    const {subscriptions} = await request({
        auth: user,
        method: "GET",
        path: "/users/me/subscriptions",
        schema: subscriptions_schema,
    });
    return subscriptions.filter((subscription) => subscription.is_archived !== true);
}

export async function get_channel_id(user: ZulipUser, name: string): Promise<number> {
    const channel = (await get_subscriptions(user)).find(
        (subscription) => subscription.name === name,
    );
    if (channel === undefined) {
        throw new Error(`${user.email} is not subscribed to ${name}.`);
    }
    return channel.stream_id;
}

const send_schema = z.object({id: z.number()});

export async function send_channel_message(
    user: ZulipUser,
    to: {channel: string; topic: string},
    content: string,
): Promise<number> {
    const {id} = await request({
        auth: user,
        method: "POST",
        path: "/messages",
        params: {type: "channel", to: to.channel, topic: to.topic, content},
        schema: send_schema,
    });
    return id;
}

// Sends a message with a widget of a bot, such as buttons for the
// answers of a quiz.
export async function send_widget_message(
    user: ZulipUser,
    to: {channel: string; topic: string},
    content: string,
    widget_content: Record<string, unknown>,
): Promise<number> {
    const {id} = await request({
        auth: user,
        method: "POST",
        path: "/messages",
        params: {
            type: "channel",
            to: to.channel,
            topic: to.topic,
            content,
            widget_content: JSON.stringify(widget_content),
        },
        schema: send_schema,
    });
    return id;
}

export async function send_direct_message(
    user: ZulipUser,
    to_user_ids: number[],
    content: string,
): Promise<number> {
    const {id} = await request({
        auth: user,
        method: "POST",
        path: "/messages",
        params: {type: "direct", to: to_user_ids, content},
        schema: send_schema,
    });
    return id;
}

export async function edit_message(
    user: ZulipUser,
    message_id: number,
    content: string,
): Promise<void> {
    await request({
        auth: user,
        method: "PATCH",
        path: `/messages/${message_id}`,
        params: {content},
        schema: success_schema,
    });
}

export async function move_message(
    user: ZulipUser,
    message_id: number,
    topic: string,
): Promise<void> {
    await request({
        auth: user,
        method: "PATCH",
        path: `/messages/${message_id}`,
        params: {topic, propagate_mode: "change_one", send_notification_to_new_thread: false},
        schema: success_schema,
    });
}

// Moves a message, and those after it in its topic, to another topic,
// as another client of the user would.
export async function move_messages(
    user: ZulipUser,
    message_id: number,
    topic: string,
): Promise<void> {
    await request({
        auth: user,
        method: "PATCH",
        path: `/messages/${message_id}`,
        params: {topic, propagate_mode: "change_later"},
        schema: success_schema,
    });
}

export async function delete_message(user: ZulipUser, message_id: number): Promise<void> {
    await request({
        auth: user,
        method: "DELETE",
        path: `/messages/${message_id}`,
        schema: success_schema,
    });
}

async function create_channel_with(
    user: ZulipUser,
    name: string,
    options: {other_users: ZulipUser[]; invite_only: boolean},
): Promise<number> {
    await request({
        auth: user,
        method: "POST",
        path: "/users/me/subscriptions",
        params: {
            subscriptions: [{name}],
            principals: [user.user_id, ...options.other_users.map((other) => other.user_id)],
            invite_only: options.invite_only,
        },
        schema: success_schema,
    });
    return get_channel_id(user, name);
}

// Creates a public channel and subscribes the user and the given
// other users to it. Returns its id.
export async function create_channel(
    user: ZulipUser,
    name: string,
    other_users: ZulipUser[] = [],
): Promise<number> {
    return create_channel_with(user, name, {other_users, invite_only: false});
}

// As create_channel, for a private channel.
export async function create_private_channel(
    user: ZulipUser,
    name: string,
    other_users: ZulipUser[],
): Promise<number> {
    return create_channel_with(user, name, {other_users, invite_only: true});
}

// Removes another user from a channel, which its creator may do.
export async function remove_subscriber(
    user: ZulipUser,
    channel_name: string,
    removed_user: ZulipUser,
): Promise<void> {
    await request({
        auth: user,
        method: "DELETE",
        path: "/users/me/subscriptions",
        params: {subscriptions: [channel_name], principals: [removed_user.user_id]},
        schema: success_schema,
    });
}

// Adds a code playground, which an administrator may do, and
// returns its id.
export async function add_playground(
    user: ZulipUser,
    playground: {name: string; pygments_language: string; url_template: string},
): Promise<number> {
    const {id} = await request({
        auth: user,
        method: "POST",
        path: "/realm/playgrounds",
        params: playground,
        schema: z.object({id: z.number()}),
    });
    return id;
}

export async function delete_playground(user: ZulipUser, playground_id: number): Promise<void> {
    await request({
        auth: user,
        method: "DELETE",
        path: `/realm/playgrounds/${playground_id}`,
        schema: success_schema,
    });
}

// Adds a linkifier, which an administrator may do, and returns its
// id.
export async function add_linkifier(
    user: ZulipUser,
    linkifier: {
        pattern: string;
        url_template: string;
        example_input: string;
        reverse_template: string;
    },
): Promise<number> {
    const {id} = await request({
        auth: user,
        method: "POST",
        path: "/realm/filters",
        params: linkifier,
        schema: z.object({id: z.number()}),
    });
    return id;
}

export async function delete_linkifier(user: ZulipUser, linkifier_id: number): Promise<void> {
    await request({
        auth: user,
        method: "DELETE",
        path: `/realm/filters/${linkifier_id}`,
        schema: success_schema,
    });
}

// The private channel that reports of messages go to. -1 turns reports
// off. Needs an administrator.
export async function set_moderation_request_channel(
    user: ZulipUser,
    moderation_request_channel_id: number,
): Promise<void> {
    await request({
        auth: user,
        method: "PATCH",
        path: "/realm",
        params: {moderation_request_channel_id},
        schema: success_schema,
    });
}

// Archives a channel, which an administrator may do.
export async function archive_channel(user: ZulipUser, channel_id: number): Promise<void> {
    await request({
        auth: user,
        method: "DELETE",
        path: `/streams/${channel_id}`,
        schema: success_schema,
    });
}

export async function add_reaction(
    user: ZulipUser,
    message_id: number,
    emoji_name: string,
): Promise<void> {
    await request({
        auth: user,
        method: "POST",
        path: `/messages/${message_id}/reactions`,
        params: {emoji_name},
        schema: success_schema,
    });
}

// Uploads a picture, and returns the Markdown that shows it.
export async function upload_image(user: ZulipUser, png: Uint8Array<ArrayBuffer>): Promise<string> {
    const body = new FormData();
    body.append("file", new Blob([png], {type: "image/png"}), "picture.png");
    const authorization = Buffer.from(`${user.email}:${user.api_key}`).toString("base64");
    const response = await fetch(new URL("/api/v1/user_uploads", zulip_server_url), {
        method: "POST",
        headers: {Authorization: `Basic ${authorization}`},
        body,
    });
    const {url} = z.object({url: z.string()}).parse(await response.json());
    return `[picture.png](${url})`;
}

const message_flags_schema = z.object({message: z.object({flags: z.array(z.string())})});

// The flags of a message, such as "read", for the user.
export async function get_message_flags(user: ZulipUser, message_id: number): Promise<string[]> {
    const {message} = await request({
        auth: user,
        method: "GET",
        path: `/messages/${message_id}`,
        schema: message_flags_schema,
    });
    return message.flags;
}

// Marks messages as read for the user.
export async function mark_as_read(user: ZulipUser, message_ids: number[]): Promise<void> {
    await update_message_flags(user, message_ids, "add", "read");
}

// Marks all of the user's direct messages as read.
export async function mark_direct_messages_as_read(user: ZulipUser): Promise<void> {
    await request({
        auth: user,
        method: "POST",
        path: "/messages/flags/narrow",
        params: {
            anchor: "newest",
            num_before: 5000,
            num_after: 0,
            narrow: [
                {operator: "is", operand: "dm"},
                {operator: "is", operand: "unread"},
            ],
            op: "add",
            flag: "read",
        },
        schema: success_schema,
    });
}

// Adds or removes a flag of messages for the user, as another of
// their clients would.
export async function update_message_flags(
    user: ZulipUser,
    message_ids: number[],
    op: "add" | "remove",
    flag: string,
): Promise<void> {
    await request({
        auth: user,
        method: "POST",
        path: "/messages/flags",
        params: {messages: message_ids, op, flag},
        schema: success_schema,
    });
}

// The Markdown source of a message, as the server stored it.
export async function get_raw_content(user: ZulipUser, message_id: number): Promise<string> {
    const result = await request({
        auth: user,
        method: "GET",
        path: `/messages/${message_id}`,
        params: {apply_markdown: false},
        schema: z.object({raw_content: z.string()}),
    });
    // The server reads this from its database. The message beside it
    // comes from a cache, which can keep the old text of a message
    // that was being read while its edit was saved.
    return result.raw_content;
}

const user_settings_schema = z.object({user_settings: z.object({enter_sends: z.boolean()})});

export async function get_enter_sends(user: ZulipUser): Promise<boolean> {
    const {user_settings} = await request({
        auth: user,
        method: "POST",
        path: "/register",
        params: {fetch_event_types: ["user_settings"]},
        schema: user_settings_schema,
    });
    return user_settings.enter_sends;
}

export async function set_enter_sends(user: ZulipUser, enter_sends: boolean): Promise<void> {
    await request({
        auth: user,
        method: "PATCH",
        path: "/settings",
        params: {enter_sends},
        schema: success_schema,
    });
}

export async function set_language(user: ZulipUser, default_language: string): Promise<void> {
    await request({
        auth: user,
        method: "PATCH",
        path: "/settings",
        params: {default_language},
        schema: success_schema,
    });
}

// 1 is "always", 2 is "only in conversation views" and 3 is "never".
export async function set_mark_read_on_scroll_policy(
    user: ZulipUser,
    policy: 1 | 2 | 3,
): Promise<void> {
    await request({
        auth: user,
        method: "PATCH",
        path: "/settings",
        params: {web_mark_read_on_scroll_policy: policy},
        schema: success_schema,
    });
}

// As the web app's settings_config.user_list_style_values.
const user_list_style_codes = {compact: 1, with_status: 2, with_avatar: 3};

export async function set_user_list_style(
    user: ZulipUser,
    style: keyof typeof user_list_style_codes,
): Promise<void> {
    await request({
        auth: user,
        method: "PATCH",
        path: "/settings",
        params: {user_list_style: user_list_style_codes[style]},
        schema: success_schema,
    });
}

// The offer to update the time zone, above the navbar, depends on the
// computer that runs the tests.
export async function stop_time_zone_offers(user: ZulipUser): Promise<void> {
    await request({
        auth: user,
        method: "PATCH",
        path: "/settings",
        params: {web_suggest_update_timezone: false},
        schema: success_schema,
    });
}

export async function set_right_click_opens_menu(
    user: ZulipUser,
    web_right_click_opens_message_actions_menu: boolean,
): Promise<void> {
    await request({
        auth: user,
        method: "PATCH",
        path: "/settings",
        params: {web_right_click_opens_message_actions_menu},
        schema: success_schema,
    });
}

export async function set_navigate_to_sent_message(
    user: ZulipUser,
    web_navigate_to_sent_message: boolean,
): Promise<void> {
    await request({
        auth: user,
        method: "PATCH",
        path: "/settings",
        params: {web_navigate_to_sent_message},
        schema: success_schema,
    });
}

export async function set_presence_enabled(
    user: ZulipUser,
    presence_enabled: boolean,
): Promise<void> {
    await request({
        auth: user,
        method: "PATCH",
        path: "/settings",
        params: {presence_enabled},
        schema: success_schema,
    });
}

export async function set_user_status(
    user: ZulipUser,
    status: {status_text: string; emoji_name: string},
): Promise<void> {
    await request({
        auth: user,
        method: "POST",
        path: "/users/me/status",
        params: status,
        schema: success_schema,
    });
}

// Oldest first: the messages of a topic, as the server has them.
export async function get_topic_message_ids(
    user: ZulipUser,
    to: {channel: string; topic: string},
): Promise<number[]> {
    const {messages} = await request({
        auth: user,
        method: "GET",
        path: "/messages",
        params: {
            anchor: "newest",
            num_before: 100,
            num_after: 0,
            narrow: [
                {operator: "channel", operand: to.channel},
                {operator: "topic", operand: to.topic},
            ],
        },
        schema: z.object({messages: z.array(z.object({id: z.number()}))}),
    });
    return messages.map((message) => message.id);
}

// Oldest first: the HTML of a channel's newest messages.
export async function get_channel_messages(user: ZulipUser, channel: string): Promise<string[]> {
    const {messages} = await request({
        auth: user,
        method: "GET",
        path: "/messages",
        params: {
            anchor: "newest",
            num_before: 100,
            num_after: 0,
            narrow: [{operator: "channel", operand: channel}],
        },
        schema: z.object({messages: z.array(z.object({content: z.string()}))}),
    });
    return messages.map((message) => message.content);
}

// Reports the user's presence, as their client would.
export async function set_presence(user: ZulipUser, status: "active" | "idle"): Promise<void> {
    await request({
        auth: user,
        method: "POST",
        path: "/users/me/presence",
        params: {status, ping_only: true},
        schema: success_schema,
    });
}

// Oldest first: the messages of the current user's direct message
// conversation with these users.
export async function get_direct_message_ids(
    user: ZulipUser,
    user_ids: number[],
): Promise<number[]> {
    const {messages} = await request({
        auth: user,
        method: "GET",
        path: "/messages",
        params: {
            anchor: "newest",
            num_before: 20,
            num_after: 0,
            narrow: [{operator: "dm", operand: user_ids}],
        },
        schema: z.object({messages: z.array(z.object({id: z.number()}))}),
    });
    return messages.map((message) => message.id);
}

// Sends a widget event, such as a vote in a poll, as the web app
// does when a user acts on a message's widget.
export async function send_widget_event(
    user: ZulipUser,
    message_id: number,
    data: Record<string, unknown>,
): Promise<void> {
    await request({
        auth: user,
        method: "POST",
        path: "/submessage",
        params: {message_id, msg_type: "widget", content: JSON.stringify(data)},
        schema: success_schema,
    });
}

// Tells the recipients that the user started or stopped typing.
export async function set_typing_status(
    user: ZulipUser,
    to: {stream_id: number; topic: string} | {user_ids: number[]},
    op: "start" | "stop",
): Promise<void> {
    await request({
        auth: user,
        method: "POST",
        path: "/typing",
        params:
            "user_ids" in to
                ? {type: "direct", op, to: to.user_ids}
                : {type: "stream", op, stream_id: to.stream_id, topic: to.topic},
        schema: success_schema,
    });
}

const drafts_schema = z.object({
    drafts: z.array(
        z.object({
            id: z.number(),
            type: z.string(),
            to: z.array(z.number()),
            topic: z.string(),
            content: z.string(),
        }),
    ),
});

const scheduled_messages_schema = z.object({
    scheduled_messages: z.array(
        z.object({
            scheduled_message_id: z.number(),
            content: z.string(),
            scheduled_delivery_timestamp: z.number(),
        }),
    ),
});

export type ServerDraft = z.infer<typeof drafts_schema>["drafts"][number];

// The user's drafts on the server, which it keeps when the user's
// enable_drafts_synchronization is on.
export async function get_drafts(user: ZulipUser): Promise<ServerDraft[]> {
    const {drafts} = await request({
        auth: user,
        method: "GET",
        path: "/drafts",
        schema: drafts_schema,
    });
    return drafts;
}

// Creates a draft as another of the user's clients would.
export async function create_channel_draft(
    user: ZulipUser,
    to: {stream_id: number; topic: string},
    content: string,
): Promise<number> {
    const {ids} = await request({
        auth: user,
        method: "POST",
        path: "/drafts",
        params: {
            drafts: [
                {
                    type: "stream",
                    to: [to.stream_id],
                    topic: to.topic,
                    content,
                    timestamp: Math.floor(Date.now() / 1000),
                },
            ],
        },
        schema: z.object({ids: z.array(z.number())}),
    });
    const [id] = ids;
    if (id === undefined) {
        throw new Error("The server created no draft.");
    }
    return id;
}

export async function delete_draft(user: ZulipUser, draft_id: number): Promise<void> {
    await request({
        auth: user,
        method: "DELETE",
        path: `/drafts/${draft_id}`,
        schema: success_schema,
    });
}

// The user's scheduled messages that are not sent yet.
export async function get_scheduled_messages(
    user: ZulipUser,
): Promise<
    {scheduled_message_id: number; content: string; scheduled_delivery_timestamp: number}[]
> {
    const {scheduled_messages} = await request({
        auth: user,
        method: "GET",
        path: "/scheduled_messages",
        schema: scheduled_messages_schema,
    });
    return scheduled_messages;
}

export async function delete_scheduled_message(
    user: ZulipUser,
    scheduled_message_id: number,
): Promise<void> {
    await request({
        auth: user,
        method: "DELETE",
        path: `/scheduled_messages/${scheduled_message_id}`,
        schema: z.object({}),
    });
}

const flags_narrow_schema = z.object({
    found_newest: z.boolean(),
    last_processed_id: z.nullable(z.number()),
});

// Marks every message the user has as read, so that a test starts
// with no unread messages.
export async function mark_all_as_read(user: ZulipUser): Promise<void> {
    let anchor: "oldest" | number = "oldest";
    for (;;) {
        const result: {found_newest: boolean; last_processed_id: number | null} = await request({
            auth: user,
            method: "POST",
            path: "/messages/flags/narrow",
            params: {
                anchor,
                include_anchor: false,
                num_before: 0,
                num_after: 5000,
                narrow: [],
                op: "add",
                flag: "read",
            },
            schema: flags_narrow_schema,
        });
        if (result.found_newest || result.last_processed_id === null) {
            return;
        }
        anchor = result.last_processed_id;
    }
}

// Mutes or unmutes another user for the user, as another client
// would.
export async function set_user_muted(
    user: ZulipUser,
    muted_user_id: number,
    muted: boolean,
): Promise<void> {
    await request({
        auth: user,
        method: muted ? "POST" : "DELETE",
        path: `/users/me/muted_users/${muted_user_id}`,
        schema: success_schema,
    });
}

// As an administrator, renames another user.
export async function set_user_full_name(
    admin: ZulipUser,
    user_id: number,
    full_name: string,
): Promise<void> {
    await request({
        auth: admin,
        method: "PATCH",
        path: `/users/${String(user_id)}`,
        params: {full_name},
        schema: success_schema,
    });
}

const user_groups_schema = z.object({
    user_groups: z.array(
        z.object({id: z.number(), name: z.string(), members: z.array(z.number())}),
    ),
});

export async function get_user_group(
    user: ZulipUser,
    name: string,
): Promise<{id: number; members: number[]}> {
    const {user_groups} = await request({
        auth: user,
        method: "GET",
        path: "/user_groups",
        schema: user_groups_schema,
    });
    const group = user_groups.find((user_group) => user_group.name === name);
    if (group === undefined) {
        throw new Error(`There is no user group ${name}.`);
    }
    return group;
}

// Deactivates a user group, as groups cannot be deleted.
export async function deactivate_user_group(user: ZulipUser, group_id: number): Promise<void> {
    await request({
        auth: user,
        method: "POST",
        path: `/user_groups/${group_id}/deactivate`,
        schema: success_schema,
    });
}

export async function add_alert_words(user: ZulipUser, alert_words: string[]): Promise<void> {
    await request({
        auth: user,
        method: "POST",
        path: "/users/me/alert_words",
        params: {alert_words},
        schema: success_schema,
    });
}

const invites_schema = z.object({
    invites: z.array(
        z.object({id: z.number(), email: z.optional(z.string()), is_multiuse: z.boolean()}),
    ),
});

export async function get_invites(
    user: ZulipUser,
): Promise<{id: number; email?: string | undefined; is_multiuse: boolean}[]> {
    const {invites} = await request({
        auth: user,
        method: "GET",
        path: "/invites",
        schema: invites_schema,
    });
    return invites;
}

// Revokes an email invitation or an invitation link.
export async function revoke_invite(
    user: ZulipUser,
    invite: {id: number; is_multiuse: boolean},
): Promise<void> {
    await request({
        auth: user,
        method: "DELETE",
        path: invite.is_multiuse ? `/invites/multiuse/${invite.id}` : `/invites/${invite.id}`,
        schema: success_schema,
    });
}

export async function remove_alert_words(user: ZulipUser, alert_words: string[]): Promise<void> {
    await request({
        auth: user,
        method: "DELETE",
        path: "/users/me/alert_words",
        params: {alert_words},
        schema: success_schema,
    });
}

const reminders_schema = z.object({
    reminders: z.array(
        z.object({
            reminder_id: z.number(),
            content: z.string(),
            scheduled_delivery_timestamp: z.number(),
            reminder_target_message_id: z.number(),
        }),
    ),
});

// The user's reminders that are not sent yet.
export async function get_reminders(
    user: ZulipUser,
): Promise<z.infer<typeof reminders_schema>["reminders"]> {
    const {reminders} = await request({
        auth: user,
        method: "GET",
        path: "/reminders",
        schema: reminders_schema,
    });
    return reminders;
}

export async function delete_reminder(user: ZulipUser, reminder_id: number): Promise<void> {
    await request({
        auth: user,
        method: "DELETE",
        path: `/reminders/${reminder_id}`,
        schema: z.object({}),
    });
}

export async function set_default_language(user: ZulipUser, language: string): Promise<void> {
    await request({
        auth: user,
        method: "PATCH",
        path: "/settings",
        params: {default_language: language},
        schema: success_schema,
    });
}

// Marks a one-time notice as seen, so that it does not show.
export async function mark_onboarding_step_as_read(
    user: ZulipUser,
    onboarding_step: string,
): Promise<void> {
    await request({
        auth: user,
        method: "POST",
        path: "/users/me/onboarding_steps",
        params: {onboarding_step},
        schema: success_schema,
    });
}

// The newest link that the server emailed to an address, as a path, or
// undefined until the server's queue has sent the email. The
// development server lists the emails it would have sent.
export async function get_emailed_link(email: string, path: string): Promise<string | undefined> {
    const response = await fetch(new URL("/emails/", zulip_server_url));
    const log = await response.text();
    const message = log.slice(log.indexOf(email));
    const start = message.indexOf(path);
    if (!log.includes(email) || start === -1) {
        return undefined;
    }
    return message
        .slice(start)
        .split(/["\s<]/, 1)
        .join("");
}

// The server's answer for the channel's message at an anchor, as the
// oracle for where the feed opens. "oldest" is message id 0, which
// is no message, so the answer is the first message returned.
export async function channel_message_at(
    user: ZulipUser,
    channel: string,
    place: {anchor: "oldest"} | {anchor: "date"; date: string},
): Promise<{id: number; timestamp: number}> {
    const {messages} = await request({
        auth: user,
        method: "GET",
        path: "/messages",
        params: {
            num_before: 0,
            num_after: 1,
            include_anchor: true,
            narrow: [{operator: "channel", operand: channel}],
            anchor: place.anchor,
            ...(place.anchor === "date" && {anchor_date: place.date}),
        },
        schema: z.object({messages: z.array(z.object({id: z.number(), timestamp: z.number()}))}),
    });
    return messages[0]!;
}
