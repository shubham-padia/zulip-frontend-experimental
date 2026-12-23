// The channels that invited users join, in the invite dialog.

import type {JSX} from "@solidjs/web";
import type {Accessor} from "solid-js";
import {Show, createEffect, createSignal, createUniqueId} from "solid-js";

import {create_form_value} from "../forms/form_value.ts";
import {$t} from "../i18n.ts";
import {use_app} from "../state/app_context.ts";
import {ROLE_GUEST} from "../user_roles.ts";

import {InviteChannelPillInput} from "./invite_channel_pill_input.tsx";
import {InviteCheckbox} from "./invite_checkbox.tsx";
import {guest_visible_user_count, guests_can_access_all_users} from "./invite_form.ts";

type InviteChannels = {
    has_default_channels: () => boolean;
    use_default_channels: Accessor<boolean>;
    set_use_default_channels: (use: boolean) => void;
    // Whether new users join the default channels, not those chosen.
    includes_default_channels: () => boolean;
    channel_ids: Accessor<number[]>;
    change_channels: (ids: number[]) => void;
    reset_for_role: (role: number) => void;
    // How many users guests would see, where they may not see
    // everyone.
    guest_visible_users: () => number | undefined;
};

export function create_invite_channels(invite_as: Accessor<number>): InviteChannels {
    const {state, actions} = use_app();
    const has_default_channels = (): boolean => state.realm.realm_default_streams.length > 0;
    const [use_default_channels, set_use_default_channels] = createSignal(true);
    // As in the web app, the picker starts with the default channels,
    // and keeps the channels chosen for guests apart.
    const default_channel_ids = (): number[] => [...state.realm.realm_default_streams];
    const [channel_ids, set_channel_ids] = create_form_value<number[]>(default_channel_ids);
    const [guest_channel_ids, set_guest_channel_ids] = createSignal<number[]>([]);
    const includes_default_channels = (): boolean =>
        has_default_channels() && use_default_channels();

    // The channels guests would join, for how many users they would
    // see, where guests may not see every user.
    const guest_note_channel_ids = (): number[] | undefined =>
        invite_as() === ROLE_GUEST && !guests_can_access_all_users(state)
            ? includes_default_channels()
                ? default_channel_ids()
                : channel_ids()
            : undefined;
    const guest_visible_users = (): number | undefined => {
        const ids_to_join = guest_note_channel_ids();
        return ids_to_join === undefined ? undefined : guest_visible_user_count(state, ids_to_join);
    };
    createEffect(guest_note_channel_ids, (ids_to_join) => {
        const channel_ids = ids_to_join ?? [];
        for (const channel_id of channel_ids) {
            void (async () => {
                try {
                    await actions.load_channel_subscribers(channel_id);
                } catch {
                    // The note counts the subscribers known.
                }
            })();
        }
    });

    function reset_for_role(role: number): void {
        // As in the web app, guests join only the channels listed.
        const is_guest = role === ROLE_GUEST;
        set_use_default_channels(!is_guest);
        set_channel_ids(is_guest ? guest_channel_ids() : default_channel_ids());
    }

    function change_channels(ids: number[]): void {
        set_channel_ids(ids);
        if (invite_as() === ROLE_GUEST) {
            set_guest_channel_ids(ids);
        }
    }

    return {
        has_default_channels,
        use_default_channels,
        set_use_default_channels,
        includes_default_channels,
        channel_ids,
        change_channels,
        reset_for_role,
        guest_visible_users,
    };
}

export function InviteChannelsField(props: {channels: InviteChannels}): JSX.Element {
    const id = createUniqueId();
    return (
        <>
            <div class="create-channel-field invite-channels">
                <label
                    class="create-channel-label"
                    for={props.channels.includes_default_channels() ? undefined : id}
                >
                    {$t({defaultMessage: "Channels they should join"})}
                </label>
                <Show when={props.channels.has_default_channels()}>
                    <InviteCheckbox
                        class="invite-default-channels"
                        checked={props.channels.use_default_channels()}
                        on_change={props.channels.set_use_default_channels}
                    >
                        {$t({defaultMessage: "Default channels for this organization"})}
                    </InviteCheckbox>
                </Show>
                <Show when={!props.channels.includes_default_channels()}>
                    <InviteChannelPillInput
                        id={id}
                        channel_ids={props.channels.channel_ids()}
                        on_change={props.channels.change_channels}
                    />
                </Show>
            </div>
            <Show when={props.channels.guest_visible_users() !== undefined}>
                <p class="invite-hint invite-guest-visible-users">
                    {$t(
                        {
                            defaultMessage:
                                "Guests will be able to see {N} users in their channels when they join.",
                        },
                        {N: props.channels.guest_visible_users() ?? 0},
                    )}
                </p>
            </Show>
        </>
    );
}
