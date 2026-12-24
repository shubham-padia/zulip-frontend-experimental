// Who can access a new channel.

import type {JSX} from "@solidjs/web";
import {For} from "solid-js";

import {$t} from "../i18n.ts";

import type {ChannelPrivacy} from "./channel_permissions.ts";
import {privacy_description, privacy_label} from "./channel_privacy_names.ts";

export function ChannelPrivacyField(props: {
    // Those that the user may create.
    privacies: ChannelPrivacy[];
    value: ChannelPrivacy | undefined;
    on_change: (privacy: ChannelPrivacy) => void;
}): JSX.Element {
    return (
        <fieldset class="create-channel-privacy">
            <legend class="create-channel-label">
                {$t({defaultMessage: "Who can access this channel"})}
            </legend>
            <For each={props.privacies}>
                {(option) => (
                    <label class="create-channel-privacy-option">
                        <input
                            type="radio"
                            class="settings-radio-input"
                            name="privacy"
                            value={option}
                            checked={option === props.value}
                            onChange={() => {
                                props.on_change(option);
                            }}
                        />
                        <span class="create-channel-privacy-text">
                            <span class="create-channel-privacy-name">{privacy_label(option)}</span>
                            <span class="create-channel-privacy-description">
                                {privacy_description(option)}
                            </span>
                        </span>
                    </label>
                )}
            </For>
        </fieldset>
    );
}
