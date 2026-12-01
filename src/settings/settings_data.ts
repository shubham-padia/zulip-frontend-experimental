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
            "giphy_api_key",
            "gif_rating_policy_options",
            "is_admin",
            "is_guest",
            "is_moderator",
            "is_owner",
            "klipy_api_key",
            "password_min_guesses",
            "password_min_length",
            "plan_includes_wide_organization_logo",
            "settings_send_digest_emails",
            "tenor_api_key",
            "upgrade_text_for_wide_organization_logo",
            "user_id",
            "user_settings",
            "zulip_feature_level",
            "zulip_plan_is_not_limited",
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
