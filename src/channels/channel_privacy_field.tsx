// Who can access a new channel.

import type {JSX} from "@solidjs/web";
import {For} from "solid-js";

import {$t} from "../i18n.ts";

import type {ChannelPrivacy} from "./channel_permissions.ts";

// The web app's names and descriptions for each kind of channel.
function privacy_text(privacy: ChannelPrivacy): {label: string; description: string} {
    if (privacy === "web_public") {
        return {
            label: $t({defaultMessage: "Web-public"}),
            description: $t({defaultMessage: "Anyone on the internet can view"}),
        };
    }
    if (privacy === "private") {
        return {
            label: $t({defaultMessage: "Private"}),
            description: $t({defaultMessage: "Requires permission to view and join"}),
        };
    }
    return {
        label: $t({defaultMessage: "Public"}),
        description: $t({defaultMessage: "Everyone except guests can view and join"}),
    };
}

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
                            <span class="create-channel-privacy-name">
                                {privacy_text(option).label}
                            </span>
                            <span class="create-channel-privacy-description">
                                {privacy_text(option).description}
                            </span>
                        </span>
                    </label>
                )}
            </For>
        </fieldset>
    );
}
