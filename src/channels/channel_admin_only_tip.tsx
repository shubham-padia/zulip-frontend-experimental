// Says why the settings of a channel are disabled, as zulip/zulip's
// stream_settings_tip.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../i18n.ts";
import {SettingsBanner} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import type {ChannelInfo} from "../state/types.ts";

import {can_change_permissions_requiring_metadata_access} from "./channel_permissions.ts";

export function ChannelAdminOnlyTip(props: {channel: ChannelInfo}): JSX.Element {
    const {state} = use_app();
    return (
        <Show when={!can_change_permissions_requiring_metadata_access(state, props.channel)}>
            <SettingsBanner variant="neutral">
                {$t({
                    defaultMessage: "Only channel administrators can edit these settings.",
                })}
            </SettingsBanner>
        </Show>
    );
}
