// The data behind the settings overlay. The overlay reads many
// register fields that the rest of the client does not, so they are
// kept as the server sent them, keyed by their register names (such
// as "realm_name", "user_settings" or "alert_words"), and each reader
// validates the field it uses, with zod, when it reads it.
//
// Events for these fields are applied here, as zulip/zulip's
// web/src/server_events_dispatch.js does (Apache-2.0). A section that
// needs an event type with its own shape adds a handler to
// settings_event_handlers.

import * as z from "zod/mini";

import {ROLE_ADMINISTRATOR, ROLE_GUEST, ROLE_MODERATOR, ROLE_OWNER} from "../user_roles.ts";
import {is_record} from "../util.ts";

import {apply_realm_bot_event} from "./realm_bot_events.ts";
import {apply_realm_user_event} from "./realm_user_events.ts";

export type SettingsData = Record<string, unknown>;

export type RawEvent = Record<string, unknown> & {type?: unknown};

// The register fields the overlay keeps. Everything else in the
// response is either typed in AppState or unused.
// Large lists the rest of the client keeps, typed, in AppState.
// The organization's user settings also keep realm_users and
// realm_non_active_users, for the fields only they read, such as
// date_joined; see realm_user_events.ts.
const typed_lists = new Set(["realm_user_groups", "realm_emoji"]);

function is_settings_field(key: string): boolean {
    if (typed_lists.has(key)) {
        return false;
    }
    return (
        key.startsWith("realm_") ||
        key.startsWith("server_") ||
        key.startsWith("max_") ||
        [
            "alert_words",
            "avatar_source",
            "avatar_url",
            "avatar_url_medium",
            "can_create_streams",
            "can_invite_others_to_realm",
            "channel_folders",
            "cross_realm_bots",
            "custom_profile_field_types",
            "custom_profile_fields",
            "delivery_email",
            "demo_organization_scheduled_deletion_date",
            "email",
            "full_name",
            "giphy_api_key",
            "gif_rating_policy_options",
            "has_google_meet_token",
            "has_webex_token",
            "has_zoom_token",
            "is_admin",
            "is_guest",
            "is_moderator",
            "is_owner",
            "klipy_api_key",
            "muted_users",
            "password_min_guesses",
            "password_min_length",
            "plan_includes_wide_organization_logo",
            "settings_send_digest_emails",
            "streams",
            // For the channels' own notification settings, which
            // AppState.channels does not keep.
            "subscriptions",
            "tenor_api_key",
            "upgrade_text_for_wide_organization_logo",
            "user_id",
            "user_settings",
            "user_topics",
            "zulip_feature_level",
            "zulip_merge_base",
            "zulip_plan_is_not_limited",
            "zulip_version",
        ].includes(key)
    );
}

// The current user's own entry in realm_users, for the fields the
// profile settings read that the register response has nowhere else.
const own_user_schema = z.object({
    user_id: z.number(),
    date_joined: z.optional(z.string()),
    profile_data: z.optional(z.record(z.string(), z.unknown())),
});

export function build_settings_data(raw: Record<string, unknown>): SettingsData {
    const data: SettingsData = {};
    for (const [key, value] of Object.entries(raw)) {
        if (is_settings_field(key)) {
            data[key] = value;
        }
    }
    const users = raw["realm_users"];
    if (Array.isArray(users)) {
        for (const user of users) {
            const own = own_user_schema.safeParse(user);
            if (own.success && own.data.user_id === raw["user_id"]) {
                // As the web app's current_user and people data:
                // the date the user joined, and their custom profile
                // field values by field id.
                data["date_joined"] = own.data.date_joined;
                data["profile_data"] = own.data.profile_data ?? {};
            }
        }
    }
    return data;
}

const property_event_schema = z.object({property: z.string(), value: z.unknown()});
const dict_event_schema = z.object({
    op: z.literal("update_dict"),
    property: z.string(),
    data: z.record(z.string(), z.unknown()),
});

// The fields of a realm_user update event for the current user that
// the settings keep, as server_events_dispatch.js applies them to
// current_user.
const own_user_update_schema = z.object({
    user_id: z.number(),
    full_name: z.optional(z.string()),
    delivery_email: z.optional(z.nullable(z.string())),
    avatar_source: z.optional(z.string()),
    avatar_url: z.optional(z.nullable(z.string())),
    avatar_url_medium: z.optional(z.nullable(z.string())),
    role: z.optional(z.number()),
    custom_profile_field: z.optional(
        z.object({
            id: z.number(),
            value: z.nullable(z.string()),
            rendered_value: z.optional(z.string()),
        }),
    ),
});

const own_user_copied_fields: readonly (
    "full_name" | "delivery_email" | "avatar_source" | "avatar_url" | "avatar_url_medium"
)[] = ["full_name", "delivery_email", "avatar_source", "avatar_url", "avatar_url_medium"];

const export_consent_event_schema = z.object({user_id: z.number(), consented: z.boolean()});

const subscription_list_event_schema = z.object({
    subscriptions: z.array(z.looseObject({stream_id: z.number()})),
});
const subscription_update_event_schema = z.object({
    stream_id: z.number(),
    property: z.string(),
    value: z.unknown(),
});

// The records in data[key], an array of objects, to change in
// place; a new array if missing or of another shape.
function records_of(data: SettingsData, key: string): Record<string, unknown>[] {
    const value: unknown = data[key];
    if (Array.isArray(value) && value.every((item) => is_record(item))) {
        return value;
    }
    const records: Record<string, unknown>[] = [];
    data[key] = records;
    return records;
}

const stream_event_schema = z.discriminatedUnion("op", [
    z.object({op: z.literal("create"), streams: z.array(z.looseObject({stream_id: z.number()}))}),
    z.object({
        op: z.literal("delete"),
        // From feature level 343; before, only streams.
        stream_ids: z.optional(z.array(z.number())),
        streams: z.optional(z.array(z.looseObject({stream_id: z.number()}))),
    }),
    z.object({
        op: z.literal("update"),
        stream_id: z.number(),
        property: z.string(),
        value: z.unknown(),
        rendered_description: z.optional(z.string()),
        history_public_to_subscribers: z.optional(z.boolean()),
        is_web_public: z.optional(z.boolean()),
    }),
]);

const channel_folder_event_schema = z.discriminatedUnion("op", [
    z.object({op: z.literal("add"), channel_folder: z.looseObject({id: z.number()})}),
    z.object({
        op: z.literal("update"),
        channel_folder_id: z.number(),
        data: z.record(z.string(), z.unknown()),
    }),
    z.object({op: z.literal("reorder"), order: z.array(z.number())}),
]);

// The record in data[key], to change in place; a new one if missing.
function record_of(data: SettingsData, key: string): Record<string, unknown> {
    const value = data[key];
    if (is_record(value)) {
        return value;
    }
    const record: Record<string, unknown> = {};
    data[key] = record;
    return record;
}

const user_topic_event_schema = z.object({
    stream_id: z.number(),
    topic_name: z.string(),
    last_updated: z.number(),
    visibility_policy: z.number(),
});
const user_topics_schema = z.array(z.looseObject({stream_id: z.number(), topic_name: z.string()}));

const attachment_event_schema = z.object({
    op: z.enum(["add", "update", "remove"]),
    attachment: z.looseObject({id: z.number()}),
    upload_space_used: z.number(),
});

// What attachment events changed since register, kept for the
// uploaded files section, which fetches the list when it opens: each
// changed attachment by id, null if removed, and the newest
// upload_space_used. Each change is at least as new as the fetched
// list, so the section shows the list with these changes on top.
export type AttachmentChanges = {
    by_id: Record<number, Record<string, unknown> | null>;
    upload_space_used: number | undefined;
};

export const attachment_changes_key = "attachment_changes";

// The domains new users' emails may be in, when the organization
// restricts them; see https://zulip.com/api/get-events#realm_domains-add.
export const realm_domain_schema = z.object({domain: z.string(), allow_subdomains: z.boolean()});
export type RealmDomain = z.infer<typeof realm_domain_schema>;
export const realm_domains_schema = z.array(realm_domain_schema);

const realm_domain_event_schema = z.discriminatedUnion("op", [
    z.object({op: z.literal("add"), realm_domain: realm_domain_schema}),
    z.object({op: z.literal("change"), realm_domain: realm_domain_schema}),
    z.object({op: z.literal("remove"), domain: z.string()}),
]);

function apply_token_event(data: SettingsData, event: RawEvent): void {
    if (typeof event.type === "string" && typeof event["value"] === "boolean") {
        data[event.type] = event["value"];
    }
}

// Handlers for event types whose state is one register field that
// each event replaces, or that need their own logic. Keyed by event
// type. A handler changes the draft in place.
export const settings_event_handlers: Record<
    string,
    (data: SettingsData, event: RawEvent) => void
> = {
    realm(data, event) {
        const dict = dict_event_schema.safeParse(event);
        if (dict.success) {
            // Such as property "default", whose keys are realm
            // fields without the "realm_" prefix.
            for (const [key, value] of Object.entries(dict.data.data)) {
                // These two keep their register names, which have
                // no prefix.
                if (
                    key === "max_file_upload_size_mib" ||
                    key === "demo_organization_scheduled_deletion_date"
                ) {
                    data[key] = value;
                } else {
                    data[`realm_${key}`] = value;
                }
            }
            return;
        }
        const update = property_event_schema.safeParse(event);
        if (update.success && event["op"] === "update") {
            data[`realm_${update.data.property}`] = update.data.value;
        }
    },
    user_settings(data, event) {
        const update = property_event_schema.safeParse(event);
        if (update.success) {
            record_of(data, "user_settings")[update.data.property] = update.data.value;
        }
    },
    realm_user_settings_defaults(data, event) {
        const update = property_event_schema.safeParse(event);
        if (update.success) {
            record_of(data, "realm_user_settings_defaults")[update.data.property] =
                update.data.value;
        }
    },
    // Keeps each subscription's properties, from "update" events, and
    // the list of subscriptions, from "add" and "remove" ones.
    subscription(data, event) {
        const current = data["subscriptions"];
        const subscriptions: unknown[] = Array.isArray(current) ? current : [];
        // Changed in place, rather than replaced with a new list, so
        // that readers of the subscriptions the event leaves alone do
        // not re-run.
        const remove_stream_ids = (stream_ids: unknown[]): void => {
            for (let index = subscriptions.length - 1; index >= 0; index -= 1) {
                const subscription = subscriptions[index];
                if (is_record(subscription) && stream_ids.includes(subscription["stream_id"])) {
                    subscriptions.splice(index, 1);
                }
            }
        };
        const added = subscription_list_event_schema.safeParse(event);
        if (added.success && (event["op"] === "add" || event["op"] === "remove")) {
            remove_stream_ids(added.data.subscriptions.map(({stream_id}) => stream_id));
            if (event["op"] === "add") {
                subscriptions.push(...added.data.subscriptions);
            }
            if (subscriptions !== current) {
                data["subscriptions"] = subscriptions;
            }
            return;
        }
        const update = subscription_update_event_schema.safeParse(event);
        if (update.success && event["op"] === "update") {
            for (const subscription of subscriptions) {
                if (
                    is_record(subscription) &&
                    subscription["stream_id"] === update.data.stream_id
                ) {
                    subscription[update.data.property] = update.data.value;
                }
            }
        }
    },
    // The server restarted, perhaps with another version.
    restart(data, event) {
        data["zulip_version"] = event["zulip_version"];
        data["zulip_merge_base"] = event["zulip_merge_base"];
    },
    alert_words(data, event) {
        data["alert_words"] = event["alert_words"];
    },
    realm_linkifiers(data, event) {
        data["realm_linkifiers"] = event["realm_linkifiers"];
    },
    realm_playgrounds(data, event) {
        data["realm_playgrounds"] = event["realm_playgrounds"];
    },
    default_streams(data, event) {
        data["realm_default_streams"] = event["default_streams"];
    },
    custom_profile_fields(data, event) {
        data["custom_profile_fields"] = event["fields"];
    },
    realm_user(data, event) {
        apply_realm_user_event(data, event);
        const update = own_user_update_schema.safeParse(event["person"]);
        if (
            event["op"] !== "update" ||
            !update.success ||
            update.data.user_id !== data["user_id"]
        ) {
            return;
        }
        const person = update.data;
        for (const key of own_user_copied_fields) {
            if (person[key] !== undefined) {
                data[key] = person[key];
            }
        }
        if (person.role !== undefined) {
            data["is_owner"] = person.role === ROLE_OWNER;
            data["is_admin"] = person.role <= ROLE_ADMINISTRATOR;
            data["is_moderator"] = person.role === ROLE_MODERATOR;
            data["is_guest"] = person.role === ROLE_GUEST;
        }
        const field = person.custom_profile_field;
        if (field !== undefined) {
            const profile_data = record_of(data, "profile_data");
            if (field.value === null) {
                Reflect.deleteProperty(profile_data, String(field.id));
            } else {
                profile_data[String(field.id)] = {
                    value: field.value,
                    ...(field.rendered_value !== undefined && {
                        rendered_value: field.rendered_value,
                    }),
                };
            }
        }
    },
    // Keeps "streams", every channel the user can see, as the
    // server's apply_event does.
    stream(data, event) {
        const parsed = stream_event_schema.safeParse(event);
        if (!parsed.success) {
            return;
        }
        const streams = records_of(data, "streams");
        const update = parsed.data;
        switch (update.op) {
            case "create": {
                const known = new Set(streams.map((stream) => stream["stream_id"]));
                streams.push(...update.streams.filter((stream) => !known.has(stream.stream_id)));
                break;
            }
            case "delete": {
                const deleted = new Set(
                    update.stream_ids ?? (update.streams ?? []).map((stream) => stream.stream_id),
                );
                data["streams"] = streams.filter(
                    (stream) =>
                        typeof stream["stream_id"] !== "number" ||
                        !deleted.has(stream["stream_id"]),
                );
                break;
            }
            case "update": {
                const stream = streams.find((item) => item["stream_id"] === update.stream_id);
                if (stream === undefined) {
                    return;
                }
                stream[update.property] = update.value;
                if (update.rendered_description !== undefined) {
                    stream["rendered_description"] = update.rendered_description;
                }
                if (update.history_public_to_subscribers !== undefined) {
                    stream["history_public_to_subscribers"] = update.history_public_to_subscribers;
                }
                if (update.is_web_public !== undefined) {
                    stream["is_web_public"] = update.is_web_public;
                }
                break;
            }
        }
    },
    channel_folder(data, event) {
        const parsed = channel_folder_event_schema.safeParse(event);
        if (!parsed.success) {
            return;
        }
        const folders = records_of(data, "channel_folders");
        const update = parsed.data;
        switch (update.op) {
            case "add":
                folders.push(update.channel_folder);
                break;
            case "update": {
                const folder = folders.find((item) => item["id"] === update.channel_folder_id);
                if (folder !== undefined) {
                    Object.assign(folder, update.data);
                }
                break;
            }
            case "reorder":
                for (const folder of folders) {
                    const index = update.order.findIndex((id) => id === folder["id"]);
                    if (index !== -1) {
                        folder["order"] = index;
                    }
                }
                break;
        }
    },
    realm_bot: apply_realm_bot_event,
    // Each event carries the new value of the register field of its
    // own name.
    has_google_meet_token: apply_token_event,
    has_webex_token: apply_token_event,
    has_zoom_token: apply_token_event,
    // Register has no data exports; the event carries all of them.
    realm_export(data, event) {
        data["realm_exports"] = event["exports"];
    },
    // Consents that changed since register, by user id, over those
    // that GET /export/realm/consents returns.
    realm_export_consent(data, event) {
        const consent = export_consent_event_schema.safeParse(event);
        if (consent.success) {
            record_of(data, "export_consent_changes")[String(consent.data.user_id)] =
                consent.data.consented;
        }
    },
    // The invitations changed; whoever shows them fetches them again.
    invites_changed(data) {
        const count = data["invites_changed_count"];
        data["invites_changed_count"] = (typeof count === "number" ? count : 0) + 1;
    },
    muted_users(data, event) {
        data["muted_users"] = event["muted_users"];
    },
    // A topic's new visibility policy; 0 removes it.
    user_topic(data, event) {
        const parsed = user_topic_event_schema.safeParse(event);
        if (!parsed.success) {
            return;
        }
        const {stream_id, topic_name, last_updated, visibility_policy} = parsed.data;
        const existing = user_topics_schema.safeParse(data["user_topics"]);
        const others = (existing.success ? existing.data : []).filter(
            (user_topic) =>
                user_topic.stream_id !== stream_id ||
                user_topic.topic_name.toLowerCase() !== topic_name.toLowerCase(),
        );
        data["user_topics"] =
            visibility_policy === 0
                ? others
                : [...others, {stream_id, topic_name, last_updated, visibility_policy}];
    },
    attachment(data, event) {
        const parsed = attachment_event_schema.safeParse(event);
        if (!parsed.success) {
            return;
        }
        const changes = record_of(data, attachment_changes_key);
        const by_id = is_record(changes["by_id"]) ? changes["by_id"] : {};
        by_id[parsed.data.attachment.id] =
            parsed.data.op === "remove" ? null : parsed.data.attachment;
        changes["by_id"] = by_id;
        changes["upload_space_used"] = parsed.data.upload_space_used;
    },
    realm_domains(data, event) {
        const domains = read_setting(data, "realm_domains", realm_domains_schema) ?? [];
        const change = realm_domain_event_schema.safeParse(event);
        if (!change.success) {
            return;
        }
        switch (change.data.op) {
            case "add":
                data["realm_domains"] = [...domains, change.data.realm_domain];
                break;
            case "change": {
                const {domain, allow_subdomains} = change.data.realm_domain;
                data["realm_domains"] = domains.map((realm_domain) =>
                    realm_domain.domain === domain ? {domain, allow_subdomains} : realm_domain,
                );
                break;
            }
            case "remove": {
                const removed = change.data.domain;
                data["realm_domains"] = domains.filter(
                    (realm_domain) => realm_domain.domain !== removed,
                );
                break;
            }
        }
    },
};

// Applies one poll's raw events, in order, to a draft of the data.
export function apply_settings_events(data: SettingsData, events: RawEvent[]): void {
    for (const event of events) {
        if (typeof event.type !== "string") {
            continue;
        }
        const handler = settings_event_handlers[event.type];
        if (handler !== undefined) {
            handler(data, event);
        }
    }
}

// Reads a field, or undefined when it is missing or of another
// shape, such as from an older server.
export function read_setting<T>(
    data: SettingsData,
    key: string,
    schema: z.ZodMiniType<T>,
): T | undefined {
    const parsed = schema.safeParse(data[key]);
    return parsed.success ? parsed.data : undefined;
}

export function read_user_setting<T>(
    data: SettingsData,
    key: string,
    schema: z.ZodMiniType<T>,
): T | undefined {
    const user_settings = data["user_settings"];
    if (!is_record(user_settings)) {
        return undefined;
    }
    const parsed = schema.safeParse(user_settings[key]);
    return parsed.success ? parsed.data : undefined;
}
