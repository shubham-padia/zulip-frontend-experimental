// Asks before unsubscribing from a private channel, when it could not
// be undone, as zulip/zulip's web/src/stream_settings_components.ts
// with confirm_unsubscribe_private_stream.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../i18n.ts";
import {SettingsDialog} from "../settings/controls/settings_dialog.tsx";
import {use_app} from "../state/app_context.ts";
import type {ChannelInfo, User} from "../state/types.ts";

import {organization_would_lose_access} from "./channel_permissions.ts";

export function UnsubscribeDialog(props: {
    channel: ChannelInfo;
    // Who to unsubscribe, unless it is the current user.
    other_user?: User | undefined;
    on_submit: () => Promise<unknown>;
    on_close: () => void;
}): JSX.Element {
    const {state} = use_app();
    return (
        <SettingsDialog
            title={
                props.other_user === undefined
                    ? $t(
                          {defaultMessage: "Unsubscribe from #{channel_name}?"},
                          {channel_name: props.channel.name},
                      )
                    : $t(
                          {defaultMessage: "Unsubscribe {full_name} from #{channel_name}?"},
                          {
                              full_name: props.other_user.full_name,
                              channel_name: props.channel.name,
                          },
                      )
            }
            submit_label={$t({defaultMessage: "Unsubscribe"})}
            submit_variant="danger"
            on_submit={props.on_submit}
            on_close={props.on_close}
        >
            <Show when={props.other_user === undefined}>
                <p>
                    {$t({
                        defaultMessage:
                            "Once you leave this channel, you will not be able to rejoin.",
                    })}
                </p>
            </Show>
            <Show when={organization_would_lose_access(state, props.channel)}>
                <p>
                    {$t({
                        defaultMessage:
                            "Your organization will lose access to content in this channel, and nobody will be able to subscribe to it in the future.",
                    })}
                </p>
            </Show>
        </SettingsDialog>
    );
}
