// The settings of the channel that the create channel form is about.

import type {Accessor} from "solid-js";
import {createMemo, createSignal} from "solid-js";
import * as z from "zod/mini";

import type {NewChannel} from "../api/channels.ts";
import {create_form_value} from "../forms/form_value.ts";
import {read_setting} from "../settings/settings_data.ts";
import {use_app} from "../state/app_context.ts";
import {get_channel_info} from "../state/channel_info.ts";
import type {AppState, ChannelInfo} from "../state/types.ts";

import type {ChannelPrivacy} from "./channel_permissions.ts";
import {creatable_channel_privacies} from "./channel_permissions.ts";
import type {ChannelPurpose} from "./channel_purposes.ts";
import {
    available_purposes,
    purpose_group_settings,
    purpose_privacy,
    purpose_with_privacy,
} from "./channel_purposes.ts";
import {retention_request_value} from "./channel_settings_data.ts";
import type {NewChannelPermissions} from "./new_channel_permissions.ts";
import {default_channel_permissions} from "./new_channel_permissions.ts";

// Where the server announces new channels, as the web app's
// get_new_stream_announcements_stream: "none" if the organization
// has no such channel, or "unknown" for one the user cannot see.
function announcements_channel(state: AppState): ChannelInfo | "none" | "unknown" {
    const channel_id =
        read_setting(state.settings_data, "realm_new_stream_announcements_stream_id", z.number()) ??
        -1;
    if (channel_id === -1) {
        return "none";
    }
    return get_channel_info(state, channel_id) ?? "unknown";
}

export type NewChannelSettings = {
    name: Accessor<string>;
    set_name: (name: string) => void;
    description: Accessor<string>;
    set_description: (description: string) => void;
    // What the channel may be for, and is.
    purposes: Accessor<ChannelPurpose[]>;
    purpose: () => ChannelPurpose;
    choose_purpose: (purpose: ChannelPurpose) => void;
    // The kinds of channel that the user may create.
    privacies: Accessor<ChannelPrivacy[]>;
    privacy: () => ChannelPrivacy | undefined;
    choose_privacy: (privacy: ChannelPrivacy) => void;
    // What the user chose for a private channel.
    history_public: Accessor<boolean>;
    set_history_public: (is_public: boolean) => void;
    is_history_public: () => boolean;
    // Where the server announces new channels, if the user can see it.
    known_announcements: () => ChannelInfo | undefined;
    announce: () => boolean;
    set_announce_chosen: (announce: boolean) => void;
    is_default: () => boolean;
    set_default_chosen: (is_default: boolean) => void;
    folder_id: Accessor<number | null>;
    set_folder_id: (folder_id: number | null) => void;
    default_push: Accessor<boolean>;
    set_default_push: (default_push: boolean) => void;
    code_language: Accessor<string>;
    set_code_language: (language: string) => void;
    permissions: Accessor<NewChannelPermissions>;
    change_permissions: (changes: Partial<NewChannelPermissions>) => void;
    // The channel to ask the server for. Undefined where the user may
    // create none.
    request: () => Omit<NewChannel, "principals"> | undefined;
};

export function create_new_channel_settings(options: {
    name: string;
    folder_id: () => number | undefined;
}): NewChannelSettings {
    const {state} = use_app();
    const privacies = createMemo(() => creatable_channel_privacies(state));
    const [name, set_name] = createSignal(options.name);
    const [description, set_description] = createSignal("");
    const [chosen_privacy, set_chosen_privacy] = createSignal<ChannelPrivacy>();
    // Public by default, as in the web app, if the user may create it.
    const privacy = (): ChannelPrivacy | undefined => {
        const chosen = chosen_privacy();
        if (chosen !== undefined && privacies().includes(chosen)) {
            return chosen;
        }
        return privacies().includes("public") ? "public" : privacies()[0];
    };
    const purposes = createMemo(() => available_purposes(privacies()));
    const [chosen_purpose, set_chosen_purpose] = createSignal<ChannelPurpose>();
    const purpose = (): ChannelPurpose => purpose_with_privacy(chosen_purpose(), privacy());
    // As in the web app, only a private channel may hide its history
    // from new subscribers.
    const [history_public, set_history_public] = createSignal(true);
    const is_history_public = (): boolean => privacy() !== "private" || history_public();
    // Checked at first, as in the web app; a private channel is
    // never announced.
    const [announce_chosen, set_announce_chosen] = createSignal(true);
    const announcements = createMemo(() => announcements_channel(state));
    const known_announcements = (): ChannelInfo | undefined => {
        const channel = announcements();
        return typeof channel === "string" ? undefined : channel;
    };
    const announce = (): boolean => {
        const channel = announcements();
        if (channel === "none" || privacy() === "private") {
            return false;
        }
        // As the web app, a channel the user cannot see to choose
        // is announced in anyway.
        return channel === "unknown" || announce_chosen();
    };
    // As in the web app, administrators may make it one of the channels
    // that new users start in, unless it is private.
    const [default_chosen, set_default_chosen] = createSignal(false);
    const is_default = (): boolean => privacy() !== "private" && default_chosen();
    const [folder_id, set_folder_id] = create_form_value<number | null>(() => {
        const requested = options.folder_id();
        return requested !== undefined && state.channel_folders[requested]?.is_archived === false
            ? requested
            : null;
    });
    const [default_push, set_default_push] = createSignal(false);
    const [code_language, set_code_language] = createSignal("");
    const [permissions, set_permissions] = create_form_value(() =>
        default_channel_permissions(state),
    );

    function choose_privacy(value: ChannelPrivacy): void {
        set_chosen_privacy(value);
        if (value !== "private") {
            set_history_public(true);
        }
    }

    // Also sets what the purpose is about, but no other permission.
    function choose_purpose(value: ChannelPurpose): void {
        set_chosen_purpose(value);
        choose_privacy(purpose_privacy(value));
        change_permissions({
            group_settings: {
                ...permissions().group_settings,
                ...purpose_group_settings(
                    value,
                    default_channel_permissions(state).group_settings,
                    state,
                ),
            },
        });
    }

    function change_permissions(changes: Partial<NewChannelPermissions>): void {
        set_permissions({...permissions(), ...changes});
    }

    const request = (): Omit<NewChannel, "principals"> | undefined => {
        const chosen = privacy();
        const folder = folder_id();
        const {group_settings, topics_policy, retention_choice, retention_days} = permissions();
        const retention = retention_request_value(retention_choice, retention_days);
        if (chosen === undefined) {
            return undefined;
        }
        return {
            name: name().trim(),
            description: description().trim(),
            invite_only: chosen === "private",
            is_web_public: chosen === "web_public",
            history_public_to_subscribers: is_history_public(),
            announce: announce(),
            is_default_stream: is_default(),
            ...(folder !== null && {folder_id: folder}),
            ...(code_language() !== "" && {default_code_block_language: code_language()}),
            ...(default_push() && {default_push_notifications: true}),
            ...(topics_policy !== "inherit" && {topics_policy}),
            ...(retention !== undefined &&
                retention !== "realm_default" && {message_retention_days: retention}),
            group_settings,
        };
    };
    return {
        name,
        set_name,
        description,
        set_description,
        purposes,
        purpose,
        choose_purpose,
        privacies,
        privacy,
        choose_privacy,
        history_public,
        set_history_public,
        is_history_public,
        known_announcements,
        announce,
        set_announce_chosen,
        is_default,
        set_default_chosen,
        folder_id,
        set_folder_id,
        default_push,
        set_default_push,
        code_language,
        set_code_language,
        permissions,
        change_permissions,
        request,
    };
}
