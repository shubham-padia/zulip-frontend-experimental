// realm_bot events, applied to settings_data["realm_bots"]: the bots
// the current user can administer, as the server sent them in
// register. As zulip/zulip's web/src/bot_data.ts (Apache-2.0): "add"
// adds a bot, "update" changes some of its fields, and "delete"
// removes it, as when its owner changes to someone else. Since
// feature level 474, a bot's name, email, type, owner and whether it
// is active come only from realm_user events, onto the user object.

import * as z from "zod/mini";

import type {RawEvent, SettingsData} from "./settings_data.ts";
import {settings_event_handlers} from "./settings_data.ts";

const bot_schema = z.looseObject({user_id: z.number()});

const realm_bot_event_schema = z.object({
    op: z.enum(["add", "update", "delete"]),
    bot: bot_schema,
});

type RawBot = z.infer<typeof bot_schema>;

function is_record(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function bots_of(data: SettingsData): RawBot[] {
    const parsed = z.array(bot_schema).safeParse(data["realm_bots"]);
    return parsed.success ? parsed.data : [];
}

// As bot_data.update: the fields in the event replace the bot's, and
// the one service, of an outgoing webhook or embedded bot, is merged.
function update_bot(bot: RawBot, change: RawBot): RawBot {
    const {services: services_change, ...rest} = change;
    const updated: RawBot = {...bot, ...rest};
    const services = bot["services"];
    if (Array.isArray(services) && Array.isArray(services_change)) {
        const service: unknown = services[0];
        const service_change: unknown = services_change[0];
        if (is_record(service) && is_record(service_change)) {
            updated["services"] = [{...service, ...service_change}];
        }
    }
    return updated;
}

export function apply_realm_bot_event(data: SettingsData, event: RawEvent): void {
    const parsed = realm_bot_event_schema.safeParse(event);
    if (!parsed.success) {
        return;
    }
    const {op, bot} = parsed.data;
    const bots = bots_of(data);
    const others = bots.filter((candidate) => candidate.user_id !== bot.user_id);
    switch (op) {
        case "add":
            data["realm_bots"] = [...others, bot];
            return;
        case "delete":
            data["realm_bots"] = others;
            return;
        case "update":
            data["realm_bots"] = bots.map((candidate) =>
                candidate.user_id === bot.user_id ? update_bot(candidate, bot) : candidate,
            );
    }
}

settings_event_handlers["realm_bot"] = apply_realm_bot_event;
