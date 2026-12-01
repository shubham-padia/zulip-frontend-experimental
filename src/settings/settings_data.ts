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

export type SettingsData = Record<string, unknown>;

export type RawEvent = Record<string, unknown> & {type?: unknown};

// The register fields the overlay keeps. Everything else in the
// response is either typed in AppState or unused.
// Large lists the rest of the client keeps, typed, in AppState.
const typed_lists = new Set([
    "realm_users",
    "realm_non_active_users",
    "realm_user_groups",
    "realm_emoji",
]);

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
            "custom_profile_field_types",
            "custom_profile_fields",
            "delivery_email",
            "email",
            "full_name",
            "is_admin",
            "is_guest",
            "is_moderator",
            "is_owner",
            "password_min_guesses",
            "password_min_length",
            "plan_includes_wide_organization_logo",
            "upgrade_text_for_wide_organization_logo",
            "user_id",
            "user_settings",
            "zulip_feature_level",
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

const ROLE_OWNER = 100;
const ROLE_ADMINISTRATOR = 200;
const ROLE_MODERATOR = 300;
const ROLE_GUEST = 600;

function is_record(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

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
                data[`realm_${key}`] = value;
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
