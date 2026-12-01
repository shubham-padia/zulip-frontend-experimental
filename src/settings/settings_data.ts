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
            "channel_folders",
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
            "streams",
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

function is_record(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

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
