import "./narrow_title.css";

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch, createMemo} from "solid-js";

import {$t, intl} from "../i18n.ts";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import type {AppState} from "../state/types.ts";

import {
    ChannelIcon,
    ChevronRightIcon,
    CombinedFeedIcon,
    DirectMessageIcon,
    PrivateChannelIcon,
} from "./icons.tsx";

// The names of a direct message conversation's other participants,
// as in the Zulip web app's navbar.
export function direct_message_title(user_ids: number[], state: AppState): string {
    if (user_ids.length === 1 && user_ids[0] === state.current_user_id) {
        return $t({defaultMessage: "Messages with yourself"});
    }
    const names = user_ids
        .map(
            (user_id) =>
                state.users[user_id]?.full_name ??
                $t({defaultMessage: "Unknown user ({user_id})"}, {user_id}),
        )
        .toSorted(new Intl.Collator(intl.locale).compare);
    return intl.formatList(names, {style: "long", type: "conjunction"});
}

// The browser tab's title, in the Zulip web app's format, such as
// "#Verona > castle - Zulip Dev - Zulip". The web app builds it by
// concatenation too, so translations keep its shape.
export function narrow_document_title(narrow: Narrow | undefined, state: AppState): string {
    const suffix = `${state.realm.realm_name} - Zulip`;
    if (narrow === undefined) {
        return suffix;
    }
    return `${narrow_tab_title(narrow, state)} - ${suffix}`;
}

function narrow_tab_title(narrow: Narrow, state: AppState): string {
    switch (narrow.kind) {
        case "combined_feed":
            return $t({defaultMessage: "Combined feed"});
        case "channel":
        case "topic": {
            const channel = state.channels[narrow.channel_id];
            if (channel === undefined) {
                return $t({defaultMessage: "Unknown channel"});
            }
            if (narrow.kind === "channel") {
                return `#${channel.name}`;
            }
            const topic = narrow.topic === "" ? $t({defaultMessage: "general chat"}) : narrow.topic;
            return `#${channel.name} > ${topic}`;
        }
    }
    // Unlike the navbar, the web app's tab title names the current
    // user in a conversation with themselves.
    const names = narrow.user_ids.map(
        (user_id) =>
            state.users[user_id]?.full_name ??
            $t({defaultMessage: "Unknown user ({user_id})"}, {user_id}),
    );
    return intl.formatList(names, {style: "long", type: "conjunction"});
}

function ChannelTitle(props: {channel_id: number; topic: string | undefined}): JSX.Element {
    const {state} = use_app();
    const channel = createMemo(() => state.channels[props.channel_id]);
    return (
        <Show
            when={channel()}
            fallback={
                <>
                    <span class="narrow-title-icon">
                        <ChannelIcon />
                    </span>
                    <h1 class="narrow-title-name">{$t({defaultMessage: "Unknown channel"})}</h1>
                    <Show when={props.topic === undefined}>
                        <p class="narrow-title-description">
                            {$t({defaultMessage: "This channel does not exist or is private."})}
                        </p>
                    </Show>
                </>
            }
        >
            {(channel) => (
                <>
                    <span class="narrow-title-icon" style={{color: channel().color}}>
                        <Show when={channel().invite_only} fallback={<ChannelIcon />}>
                            <PrivateChannelIcon />
                        </Show>
                    </span>
                    <Show
                        when={props.topic !== undefined}
                        fallback={
                            <>
                                <h1
                                    class="narrow-title-name narrow-title-channel-name"
                                    style={{"--color-channel": channel().color}}
                                >
                                    {channel().name}
                                </h1>
                                {/* The web app follows the name with the
                                    channel's rendered_description, which
                                    the app state does not carry yet. The
                                    raw Markdown description is not shown
                                    in its place. */}
                            </>
                        }
                    >
                        <h1 class="narrow-title-name">
                            <span
                                class="narrow-title-channel-name"
                                style={{"--color-channel": channel().color}}
                            >
                                {channel().name}
                            </span>
                            <span class="narrow-title-separator">
                                <ChevronRightIcon />
                            </span>
                            <Show
                                when={props.topic !== ""}
                                fallback={
                                    <span class="narrow-title-empty-topic">
                                        {$t({defaultMessage: "general chat"})}
                                    </span>
                                }
                            >
                                <span class="narrow-title-topic">{props.topic}</span>
                            </Show>
                        </h1>
                    </Show>
                </>
            )}
        </Show>
    );
}

// The navbar's title for a narrow: what the message feed shows.
export function NarrowTitle(props: {narrow: Narrow}): JSX.Element {
    const {state} = use_app();
    return (
        <div class="narrow-title">
            <Switch>
                <Match when={props.narrow.kind === "combined_feed"}>
                    <span class="narrow-title-icon">
                        <CombinedFeedIcon />
                    </span>
                    <h1 class="narrow-title-name">{$t({defaultMessage: "Combined feed"})}</h1>
                    <p class="narrow-title-description">
                        {$t({
                            defaultMessage:
                                "All your messages except those in muted channels and topics.",
                        })}
                    </p>
                </Match>
                <Match when={props.narrow.kind === "channel" && props.narrow}>
                    {(narrow) => (
                        <ChannelTitle channel_id={narrow().channel_id} topic={undefined} />
                    )}
                </Match>
                <Match when={props.narrow.kind === "topic" && props.narrow}>
                    {(narrow) => (
                        <ChannelTitle channel_id={narrow().channel_id} topic={narrow().topic} />
                    )}
                </Match>
                <Match when={props.narrow.kind === "dm" && props.narrow}>
                    {(narrow) => (
                        <>
                            <span class="narrow-title-icon">
                                <DirectMessageIcon />
                            </span>
                            <h1 class="narrow-title-name">
                                {direct_message_title(narrow().user_ids, state)}
                            </h1>
                        </>
                    )}
                </Match>
            </Switch>
        </div>
    );
}
