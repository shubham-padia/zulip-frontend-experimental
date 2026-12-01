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
function is_settings_field(key: string): boolean {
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
            // For the channels' own notification settings, which
            // AppState.channels does not keep.
            "subscriptions",
            "upgrade_text_for_wide_organization_logo",
            "user_id",
            "user_settings",
            "zulip_feature_level",
            "zulip_version",
        ].includes(key)
    );
}

export function build_settings_data(raw: Record<string, unknown>): SettingsData {
    const data: SettingsData = {};
    for (const [key, value] of Object.entries(raw)) {
        if (is_settings_field(key)) {
            data[key] = value;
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

const subscription_list_event_schema = z.object({
    subscriptions: z.array(z.looseObject({stream_id: z.number()})),
});
const subscription_update_event_schema = z.object({
    stream_id: z.number(),
    property: z.string(),
    value: z.unknown(),
});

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
    // Keeps each subscription's properties, from "update" events, and
    // the list of subscriptions, from "add" and "remove" ones.
    subscription(data, event) {
        const current = data["subscriptions"];
        const subscriptions: unknown[] = Array.isArray(current) ? current : [];
        const has_stream_id = (subscription: unknown, stream_ids: unknown[]): boolean =>
            is_record(subscription) && stream_ids.includes(subscription["stream_id"]);
        const added = subscription_list_event_schema.safeParse(event);
        if (added.success && event["op"] === "add") {
            const stream_ids = added.data.subscriptions.map(({stream_id}) => stream_id);
            data["subscriptions"] = [
                ...subscriptions.filter((subscription) => !has_stream_id(subscription, stream_ids)),
                ...added.data.subscriptions,
            ];
            return;
        }
        if (added.success && event["op"] === "remove") {
            const stream_ids = added.data.subscriptions.map(({stream_id}) => stream_id);
            data["subscriptions"] = subscriptions.filter(
                (subscription) => !has_stream_id(subscription, stream_ids),
            );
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
