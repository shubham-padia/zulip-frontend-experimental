// The help that empty Starred messages and Mentions views give, as
// zulip/zulip's narrow_banner.ts (Apache-2.0), with a link to the
// help center of the user's server.

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import {$t_parts} from "../i18n.ts";
import {AtSignIcon, DirectMessageIcon, StarIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";

import type {EmptyNarrowBanner} from "./empty_narrow.ts";

function HelpLink(props: {path: string; children: JSX.Element}): JSX.Element {
    const {state} = use_app();
    return (
        <a
            class="message-feed-empty-link"
            href={new URL(props.path, state.realm.realm_url).href}
            target="_blank"
            rel="noopener noreferrer"
        >
            {props.children}
        </a>
    );
}

function help_parts(help: NonNullable<EmptyNarrowBanner["help"]>): (string | JSX.Element)[] {
    if (help === "starred") {
        return $t_parts<JSX.Element>(
            {
                defaultMessage:
                    "Starring messages is a good way to keep track of important messages, such as tasks you need to go back to, or useful references. To star a message, hover over a message and click the <star-icon></star-icon>. <z-link>Learn more</z-link>",
            },
            {
                "star-icon": () => <StarIcon class="message-feed-empty-inline-icon" />,
                "z-link": (parts) => <HelpLink path="/help/star-a-message">{parts}</HelpLink>,
            },
        );
    }
    return $t_parts<JSX.Element>(
        {
            defaultMessage:
                "To call attention to a message, you can mention a user, a group, topic participants, or all subscribers to a channel. Type @ in the compose box, and choose who you'd like to mention from the list of suggestions. <z-link>Learn more</z-link>",
        },
        {
            "z-link": (parts) => <HelpLink path="/help/mention-a-user-or-group">{parts}</HelpLink>,
        },
    );
}

// The icon above an empty view's text: the view's own, or a speech
// bubble for a conversation.
export function EmptyNarrowIcon(props: {help: EmptyNarrowBanner["help"]}): JSX.Element {
    return (
        <Show
            when={props.help === "starred"}
            fallback={
                <Show
                    when={props.help === "mentioned"}
                    fallback={<DirectMessageIcon class="message-feed-empty-icon" />}
                >
                    <AtSignIcon class="message-feed-empty-icon" />
                </Show>
            }
        >
            <StarIcon class="message-feed-empty-icon" />
        </Show>
    );
}

export function EmptyNarrowHelp(props: {
    help: NonNullable<EmptyNarrowBanner["help"]>;
}): JSX.Element {
    return (
        <p class="message-feed-empty-description">
            <For each={help_parts(props.help)}>{(part) => part}</For>
        </p>
    );
}
