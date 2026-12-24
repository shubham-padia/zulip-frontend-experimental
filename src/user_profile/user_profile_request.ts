// Which user's profile to show, and at which tab. Apart from the
// profile itself, so that what opens it does not load its code.

import {createSignal} from "solid-js";

import {parse_channels_hash} from "../channels/channels_route.ts";
import {parse_groups_hash} from "../groups/groups_route.ts";
import {parse_settings_hash} from "../settings/settings_sections.ts";

import {user_profile_hash} from "./user_profile_route.ts";

// "manage" shows the form to change the user in place of the details.
export type ProfileTab = "profile" | "manage";

export type ProfileRequest = {user_id: number; tab: ProfileTab};

// A profile opened over another overlay, which keeps its hash, as
// the web app opens the profile as a modal then.
export const [modal_request, set_modal_request] = createSignal<ProfileRequest>();
// The tab that the next opened profile shows.
export const [requested_tab, set_requested_tab] = createSignal<ProfileRequest>();

// The overlays that the profile opens over, as a modal, keeping
// their hash: the channels, groups and settings overlays.
export function opens_profile_as_modal(hash: string): boolean {
    return (
        parse_channels_hash(hash) !== undefined ||
        parse_groups_hash(hash) !== undefined ||
        parse_settings_hash(hash) !== undefined
    );
}

// Opens a user's profile at a tab.
export function show_user_profile(user_id: number, tab: ProfileTab = "profile"): void {
    if (opens_profile_as_modal(window.location.hash)) {
        set_modal_request({user_id, tab});
        return;
    }
    set_requested_tab({user_id, tab});
    window.location.hash = user_profile_hash(user_id);
}
