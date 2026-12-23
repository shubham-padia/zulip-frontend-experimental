// Which call buttons the compose box shows, and the links they
// insert, as zulip/zulip's compose_call.ts and compose_call_ui.ts
// (Apache-2.0).

import * as z from "zod/mini";

import type {CallRequest} from "../api/calls.ts";
import {group_setting_value_schema} from "../api/register.ts";
import {$t} from "../i18n.ts";
import {get_display_full_name} from "../people.ts";
import type {SettingsData} from "../settings/settings_data.ts";
import {read_setting} from "../settings/settings_data.ts";
import {user_has_permission_for_group_setting} from "../state/permissions.ts";
import type {AppState} from "../state/types.ts";
import {get_final_topic_display_name} from "../topics.ts";
import {strcmp} from "../util.ts";

import type {ComposeRecipient} from "./compose_recipient.ts";

// The keys of realm_available_video_chat_providers that the client
// can create calls with. Each provider is in that record only on
// servers that support it.
const call_providers = [
    "jitsi_meet",
    "zoom",
    "zoom_server_to_server",
    "big_blue_button",
    "constructor_groups",
    "nextcloud_talk",
    "webex",
    "google_meet",
] as const;
export type CallProvider = (typeof call_providers)[number];

// The providers whose calls need the user's own OAuth token, by the
// name of their endpoints and token.
export type OAuthCallProvider = "zoom" | "webex" | "google_meet";

const providers_schema = z.record(z.string(), z.object({name: z.string(), id: z.number()}));
const nullable_url_schema = z.nullable(z.string());

// The organization's call provider, or undefined when calls are
// disabled or the provider is one the client does not know.
export function current_call_provider(data: SettingsData): CallProvider | undefined {
    const provider_id = read_setting(data, "realm_video_chat_provider", z.number());
    const providers = read_setting(data, "realm_available_video_chat_providers", providers_schema);
    if (provider_id === undefined || providers === undefined) {
        return undefined;
    }
    return call_providers.find((provider) => providers[provider]?.id === provider_id);
}

export function oauth_call_provider(provider: CallProvider): OAuthCallProvider | undefined {
    switch (provider) {
        case "zoom":
        case "zoom_server_to_server":
            return "zoom";
        case "webex":
        case "google_meet":
            return provider;
        default:
            return undefined;
    }
}

// Whether the user may create a call without the OAuth flow. A Zoom
// server-to-server app needs no token of the user's own.
export function has_call_token(data: SettingsData, provider: CallProvider): boolean {
    const oauth_provider = oauth_call_provider(provider);
    return (
        oauth_provider === undefined ||
        provider === "zoom_server_to_server" ||
        read_setting(data, `has_${oauth_provider}_token`, z.boolean()) === true
    );
}

// The organization's Jitsi server, or the server's default, with
// the call's id as the last part of its path.
export function jitsi_server_url(data: SettingsData, video_call_id?: string): URL | undefined {
    const base_url =
        read_setting(data, "realm_jitsi_server_url", nullable_url_schema) ??
        read_setting(data, "server_jitsi_server_url", nullable_url_schema);
    if (base_url === null || base_url === undefined || !URL.canParse(base_url)) {
        return undefined;
    }
    const url = new URL(base_url);
    if (video_call_id !== undefined) {
        const separator = url.pathname.endsWith("/") ? "" : "/";
        url.pathname += `${separator}${video_call_id}`;
    }
    return url;
}

type CallsState = Pick<
    AppState,
    "settings_data" | "realm" | "users" | "user_groups" | "current_user_id"
>;

// Everyone may create calls on servers without the setting, which is
// new in feature level 533.
function can_create_call_links(state: CallsState): boolean {
    const group = read_setting(
        state.settings_data,
        "realm_can_create_calls_group",
        group_setting_value_schema,
    );
    return (
        group === undefined ||
        user_has_permission_for_group_setting(group, "can_create_calls_group", "realm", state)
    );
}

export function show_video_call_button(state: CallsState): boolean {
    const data = state.settings_data;
    if (!can_create_call_links(state)) {
        return false;
    }
    const provider = current_call_provider(data);
    if (provider === "jitsi_meet") {
        return jitsi_server_url(data) !== undefined;
    }
    return provider !== undefined;
}

// Only some providers let the creator ask for a call without video.
export function show_voice_call_button(state: CallsState): boolean {
    const data = state.settings_data;
    if (!can_create_call_links(state)) {
        return false;
    }
    switch (current_call_provider(data)) {
        case "jitsi_meet":
            return jitsi_server_url(data) !== undefined;
        case "zoom":
        case "zoom_server_to_server":
        case "big_blue_button":
            return true;
        default:
            return false;
    }
}

// A new Jitsi call, with a random id as the web app's. Jitsi
// remembers in the browser whether the last call joined had video
// muted, so the link says either way.
export function jitsi_call_url(
    data: SettingsData,
    is_voice_call: boolean,
    random: () => number = Math.random,
): string | undefined {
    const min = 100_000_000_000_000;
    const max = 999_999_999_999_999;
    const video_call_id = Math.floor(random() * (max - min + 1)) + min;
    const url = jitsi_server_url(data, String(video_call_id));
    if (url === undefined) {
        return undefined;
    }
    url.hash = `config.startWithVideoMuted=${String(is_voice_call)}`;
    return url.href;
}

export function call_link_syntax(url: string, is_voice_call: boolean): string {
    const link_text = is_voice_call
        ? $t({defaultMessage: "Join voice call."})
        : $t({defaultMessage: "Join video call."});
    return `[${link_text}](${url})`;
}

// As Zulip's compose_closed_ui recipient labels, which name the
// meeting or room of some providers: "#channel > topic", or the
// other participants' names, sorted.
export function recipient_label(
    recipient: ComposeRecipient,
    state: Pick<
        AppState,
        | "channels"
        | "unsubscribed_channels"
        | "users"
        | "muted_user_ids"
        | "realm"
        | "current_user_id"
    >,
): string {
    if (recipient.kind === "channel") {
        if (recipient.channel_id === undefined) {
            return "";
        }
        const channel =
            state.channels[recipient.channel_id] ??
            state.unsubscribed_channels[recipient.channel_id];
        if (channel === undefined) {
            return "";
        }
        const topic = get_final_topic_display_name(recipient.topic, state.realm);
        return `#${channel.name} > ${topic}`;
    }
    const names = recipient.user_ids
        .filter((user_id) => user_id !== state.current_user_id)
        .map((user_id) => get_display_full_name(user_id, state));
    names.sort(strcmp);
    return names.join(", ");
}

// What to send to create a call with a provider that needs the
// server, or undefined for Jitsi, whose links the client makes.
export function call_request(
    provider: CallProvider,
    is_voice_call: boolean,
    label: string,
): CallRequest | undefined {
    switch (provider) {
        case "jitsi_meet":
            return undefined;
        case "zoom":
        case "zoom_server_to_server":
            return {provider: "zoom", is_video_call: !is_voice_call};
        case "webex":
        case "google_meet":
            return {provider};
        case "big_blue_button":
            return {
                provider,
                meeting_name: `${label} meeting`.trimStart(),
                voice_only: is_voice_call,
            };
        case "constructor_groups":
            return {provider};
    }
    return {provider, room_name: `${label} conversation`.trimStart()};
}
