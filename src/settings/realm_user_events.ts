// Keeps register's realm_users and realm_non_active_users live from
// realm_user events, for the fields that only settings read, such as
// date_joined, is_imported_stub and profile_data. AppState.users has
// the rest; see src/state/events.ts.

import * as z from "zod/mini";

import type {RawEvent, SettingsData} from "./settings_data.ts";

const user_event_schema = z.object({
    op: z.enum(["add", "update", "remove"]),
    person: z.looseObject({user_id: z.number()}),
});

const profile_field_change_schema = z.object({
    id: z.number(),
    value: z.nullable(z.string()),
    rendered_value: z.optional(z.string()),
});

function is_record(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

// The users in data[key], to change in place. zod's parse would copy
// them.
function user_list(data: SettingsData, key: string): unknown[] {
    const users = data[key];
    if (Array.isArray(users)) {
        return users;
    }
    const empty: unknown[] = [];
    data[key] = empty;
    return empty;
}

function find_user(
    list: unknown[],
    user_id: number,
): {index: number; user: Record<string, unknown>} | undefined {
    const index = list.findIndex(
        (candidate) => is_record(candidate) && candidate["user_id"] === user_id,
    );
    const user = list[index];
    return is_record(user) ? {index, user} : undefined;
}

export function apply_realm_user_event(data: SettingsData, event: RawEvent): void {
    const parsed = user_event_schema.safeParse(event);
    if (!parsed.success) {
        return;
    }
    const {op, person} = parsed.data;
    const active = user_list(data, "realm_users");
    const non_active = user_list(data, "realm_non_active_users");
    if (op === "add") {
        if (find_user(active, person.user_id) === undefined) {
            active.push(person);
        }
        return;
    }
    if (op === "remove") {
        return;
    }
    const found_active = find_user(active, person.user_id);
    const found = found_active ?? find_user(non_active, person.user_id);
    if (found === undefined) {
        return;
    }
    const {custom_profile_field, new_email, ...changes} = person;
    Object.assign(found.user, changes);
    if (typeof new_email === "string") {
        found.user["email"] = new_email;
    }
    const field = profile_field_change_schema.safeParse(custom_profile_field);
    if (field.success) {
        if (!is_record(found.user["profile_data"])) {
            found.user["profile_data"] = {};
        }
        const profile_data = found.user["profile_data"];
        if (is_record(profile_data)) {
            if (field.data.value === null) {
                Reflect.deleteProperty(profile_data, String(field.data.id));
            } else {
                profile_data[String(field.data.id)] = {
                    value: field.data.value,
                    ...(field.data.rendered_value !== undefined && {
                        rendered_value: field.data.rendered_value,
                    }),
                };
            }
        }
    }
    if (typeof changes["is_active"] === "boolean") {
        const from = found_active === undefined ? non_active : active;
        const to = changes["is_active"] ? active : non_active;
        if (from !== to) {
            from.splice(found.index, 1);
            to.push(found.user);
        }
    }
}
