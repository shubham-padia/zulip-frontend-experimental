// Video and voice call links for the compose box, as zulip/zulip's
// compose_call.ts and compose_call_ui.ts (Apache-2.0).
//
// This client makes calls only with Jitsi Meet, whose links it can
// make itself. The other providers need the server's /calls/
// endpoints, which the API documentation does not cover.

import {$t} from "../i18n.ts";
import type {Realm} from "../state/types.ts";

type CallRealm = Pick<
    Realm,
    | "realm_video_chat_provider"
    | "realm_available_video_chat_providers"
    | "realm_jitsi_server_url"
    | "server_jitsi_server_url"
>;

// As Zulip's get_jitsi_server_url.
function jitsi_server_url(realm: CallRealm): URL | undefined {
    const base_url = realm.realm_jitsi_server_url ?? realm.server_jitsi_server_url;
    if (base_url === null || base_url === "") {
        return undefined;
    }
    try {
        return new URL(base_url);
    } catch {
        return undefined;
    }
}

// Whether the compose box can add call links: the organization uses
// Jitsi Meet, and there is a Jitsi server.
export function can_add_call_link(realm: CallRealm): boolean {
    const jitsi = realm.realm_available_video_chat_providers["jitsi_meet"];
    return (
        jitsi !== undefined &&
        realm.realm_video_chat_provider === jitsi.id &&
        jitsi_server_url(realm) !== undefined
    );
}

// As Zulip's generate_and_insert_audio_or_video_call_link for Jitsi
// Meet: a link to a new room, with a random 15-digit name. Jitsi
// remembers the last call's camera setting, so the link says
// whether the camera starts off.
export function call_link_markdown(
    realm: CallRealm,
    is_audio_call: boolean,
    random: () => number = Math.random,
): string | undefined {
    const url = jitsi_server_url(realm);
    if (url === undefined || !can_add_call_link(realm)) {
        return undefined;
    }
    const call_id = 100_000_000_000_000 + Math.floor(random() * 900_000_000_000_000);
    const separator = url.pathname.endsWith("/") ? "" : "/";
    url.pathname += `${separator}${call_id}`;
    url.hash = `config.startWithVideoMuted=${is_audio_call ? "true" : "false"}`;
    const link_text = is_audio_call
        ? $t({defaultMessage: "Join voice call."})
        : $t({defaultMessage: "Join video call."});
    return `[${link_text}](${url.href})`;
}
