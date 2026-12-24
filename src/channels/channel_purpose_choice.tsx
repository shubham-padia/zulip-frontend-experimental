// "What is it for?": a card for each purpose of a new channel, which
// says what its settings will be.

import type {JSX} from "@solidjs/web";
import {For, createUniqueId} from "solid-js";

import {$t} from "../i18n.ts";
import type {IconComponent} from "../icons.tsx";
import {BellLineIcon, GlobeIcon, LifeBuoyIcon, LockIcon, UsersIcon} from "../icons.tsx";

import type {ChannelPurpose} from "./channel_purposes.ts";

function purpose_card(purpose: ChannelPurpose): {
    icon: IconComponent;
    name: string;
    description: string;
} {
    switch (purpose) {
        case "team":
            break;
        case "announcements":
            return {
                icon: BellLineIcon,
                name: $t({defaultMessage: "Announcements"}),
                description: $t({defaultMessage: "Everyone reads, moderators post."}),
            };
        case "questions":
            return {
                icon: LifeBuoyIcon,
                name: $t({defaultMessage: "Questions and help"}),
                description: $t({
                    defaultMessage: "Everyone can resolve topics once they are answered.",
                }),
            };
        case "private_channel":
            return {
                icon: LockIcon,
                name: $t({defaultMessage: "Private channel"}),
                description: $t({defaultMessage: "Only the people you add can see it."}),
            };
        case "web_public_channel":
            return {
                icon: GlobeIcon,
                name: $t({defaultMessage: "Web-public channel"}),
                description: $t({defaultMessage: "Anyone on the internet can read along."}),
            };
    }
    return {
        icon: UsersIcon,
        name: $t({defaultMessage: "Team or project"}),
        description: $t({
            defaultMessage: "Everyone except guests can join, everyone can post.",
        }),
    };
}

export function ChannelPurposeChoice(props: {
    // Those that the user may choose.
    purposes: readonly ChannelPurpose[];
    value: ChannelPurpose;
    on_change: (purpose: ChannelPurpose) => void;
}): JSX.Element {
    const name = createUniqueId();
    return (
        <fieldset class="create-channel-purposes">
            <legend class="create-channel-label">{$t({defaultMessage: "What is it for?"})}</legend>
            <div class="create-channel-purpose-cards">
                <For each={props.purposes}>
                    {(purpose) => {
                        const card = purpose_card(purpose);
                        return (
                            <label class="create-channel-purpose">
                                <input
                                    type="radio"
                                    class="visually-hidden"
                                    name={name}
                                    value={purpose}
                                    checked={purpose === props.value}
                                    onChange={() => {
                                        props.on_change(purpose);
                                    }}
                                />
                                {card.icon({class: "create-channel-purpose-icon"})}
                                <span class="create-channel-purpose-name">{card.name}</span>
                                <span class="create-channel-purpose-description">
                                    {card.description}
                                </span>
                            </label>
                        );
                    }}
                </For>
            </div>
        </fieldset>
    );
}
