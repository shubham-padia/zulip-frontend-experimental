// Keeps register's realm_bots live from realm_bot events, as
// zulip/zulip's web/src/bot_data.ts (Apache-2.0). From feature level
// 474, a bot in realm_bots carries only its user_id, its default
// channels and its services; its name, type, owner and whether it is
// active come from its user object.

import * as z from "zod/mini";

import type {RawEvent, SettingsData} from "./settings_data.ts";

const bot_event_schema = z.object({
    op: z.enum(["add", "update", "delete"]),
    bot: z.looseObject({user_id: z.number()}),
});

function is_record(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

// The bots in data, to change in place. zod's parse would copy them.
function realm_bots(data: SettingsData): unknown[] {
    const bots = data["realm_bots"];
    if (Array.isArray(bots)) {
        return bots;
    }
    const empty: unknown[] = [];
    data["realm_bots"] = empty;
    return empty;
}

export function apply_realm_bot_event(data: SettingsData, event: RawEvent): void {
    const parsed = bot_event_schema.safeParse(event);
    if (!parsed.success) {
        return;
    }
    const {op, bot} = parsed.data;
    const bots = realm_bots(data);
    const index = bots.findIndex(
        (candidate) => is_record(candidate) && candidate["user_id"] === bot.user_id,
    );
    switch (op) {
        case "add":
            if (index === -1) {
                bots.push(bot);
            } else {
                bots[index] = bot;
            }
            return;
        case "delete":
            if (index !== -1) {
                bots.splice(index, 1);
            }
            return;
        case "update": {
            const current = bots[index];
            if (!is_record(current)) {
                return;
            }
            const {services, ...changes} = bot;
            Object.assign(current, changes);
            // A bot has one service; an update carries its changed
            // fields.
            const new_service: unknown = Array.isArray(services) ? services[0] : undefined;
            if (!is_record(new_service)) {
                return;
            }
            const old_services = current["services"];
            const old_service: unknown = Array.isArray(old_services) ? old_services[0] : undefined;
            if (is_record(old_service)) {
                Object.assign(old_service, new_service);
            } else {
                current["services"] = [new_service];
            }
        }
    }
}
