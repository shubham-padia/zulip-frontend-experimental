// The current view, from the location's hash. The hash formats are
// the Zulip web app's, so links between the two keep working.

import {type Accessor, createMemo, createSignal, onSettled} from "solid-js";

import {parse_channels_hash} from "../channels/channels_route.ts";
import {parse_groups_hash} from "../groups/groups_route.ts";
import {is_help_hash} from "../help/help_hash.ts";
import {invite_hash} from "../invite/invite_state.ts";
import {
    type Narrow,
    type NarrowUrlContext,
    parse_channel_topic_list_hash,
    parse_narrow_location,
} from "../narrow_url.ts";
import {parse_settings_hash} from "../settings/settings_sections.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {AppState} from "../state/types.ts";
import {parse_user_profile_hash} from "../user_profile/user_profile_route.ts";

import {hash_or_home_view} from "./home_view.ts";

export type NarrowRoute =
    // The view, and the message to open it at, if the link names one.
    | {kind: "narrow"; narrow: Narrow; anchor_message_id?: number}
    | {kind: "inbox"}
    | {kind: "recent"}
    // The Inbox view of one channel, its list of topics; the channel
    // is undefined if it cannot be found.
    | {kind: "channel_topics"; channel_id: number | undefined}
    // Zulip's drafts overlay, which this client shows as a view.
    | {kind: "drafts"}
    // Zulip's scheduled messages overlay, also shown as a view.
    | {kind: "scheduled"}
    // Zulip's reminders overlay, also shown as a view.
    | {kind: "reminders"}
    // A hash this client has no view for.
    | {kind: "unsupported"; hash: string};

export function parse_route(hash: string, context: NarrowUrlContext): NarrowRoute {
    // As the web app's hashchange.ts, which still takes the old name
    // of Recent conversations.
    if (hash === "#inbox") {
        return {kind: "inbox"};
    }
    if (hash === "#recent" || hash === "#recent_topics") {
        return {kind: "recent"};
    }
    if (hash === "#drafts") {
        return {kind: "drafts"};
    }
    if (hash === "#scheduled") {
        return {kind: "scheduled"};
    }
    const topic_list = parse_channel_topic_list_hash(hash, context);
    if (topic_list !== undefined) {
        return {kind: "channel_topics", ...topic_list};
    }
    if (hash === "#reminders") {
        return {kind: "reminders"};
    }
    const location = parse_narrow_location(hash, context);
    return location === undefined ? {kind: "unsupported", hash} : {kind: "narrow", ...location};
}

// An overlay, such as #channels/all, #settings/profile or #user/8,
// opens over the view before it, which stays.
function is_overlay_hash(hash: string): boolean {
    return (
        parse_channels_hash(hash) !== undefined ||
        parse_settings_hash(hash) !== undefined ||
        parse_user_profile_hash(hash) !== undefined ||
        parse_groups_hash(hash) !== undefined ||
        hash === invite_hash ||
        is_help_hash(hash)
    );
}

// The hash of the last view shown, without the overlays. An overlay's
// code may load only once its hash is there, when the component can no
// longer tell which view it opened over.
let last_view_hash = "";

export function view_hash_behind_overlay(): string {
    return last_view_hash;
}

function read_location_hash(): string {
    const {hash} = window.location;
    if (!is_overlay_hash(hash)) {
        last_view_hash = hash;
    }
    return hash;
}

// location.hash, updated on each hashchange. Must be called in a
// reactive owner, which removes the listener when disposed.
export function create_location_hash(): Accessor<string> {
    const [hash, set_hash] = createSignal(read_location_hash());
    onSettled(() => {
        const update = (): void => {
            set_hash(read_location_hash());
        };
        // The hash may have changed before the listener was added.
        update();
        window.addEventListener("hashchange", update);
        return () => {
            window.removeEventListener("hashchange", update);
        };
    });
    return hash;
}

// The route for the hash at the time of the call, for code outside of
// components.
export function current_route(state: AppState): NarrowRoute {
    const {hash} = window.location;
    return parse_route(
        hash_or_home_view(is_overlay_hash(hash) ? "" : hash, state),
        make_narrow_url_context(state),
    );
}

// The route for the current hash. It keeps its identity while the
// narrow stays the same, such as when unrelated state changes, so
// views are not rebuilt.
export function create_narrow_route(state: AppState): Accessor<NarrowRoute> {
    const location_hash = create_location_hash();
    const hash = createMemo<string>((previous = "") =>
        is_overlay_hash(location_hash()) ? previous : location_hash(),
    );
    // The context reads the store, so the route is updated when
    // channels or users change.
    return createMemo(
        () => parse_route(hash_or_home_view(hash(), state), make_narrow_url_context(state)),
        {equals: (a, b) => JSON.stringify(a) === JSON.stringify(b)},
    );
}
