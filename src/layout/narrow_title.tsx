import "./narrow_title.css";

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch, createMemo} from "solid-js";

import {vivid_channel_color} from "../channel_color.ts";
import {is_realm_admin} from "../channels/channel_settings_data.ts";
import {channel_settings_hash} from "../channels/channels_route.ts";
import {$t, intl} from "../i18n.ts";
import {
    AllMessagesIcon,
    AtSignIcon,
    ChannelIcon,
    ChevronRightIcon,
    DirectMessageIcon,
    HashtagIcon,
    SearchIcon,
    SmileIcon,
    StarIcon,
} from "../icons.tsx";
import type {Narrow} from "../narrow_url.ts";
import {get_recipient_names, is_conversation_with_self} from "../people.ts";
import {postprocess_content} from "../rendered_markdown/postprocess_content.ts";
import {
    content_show_guest_indicator,
    content_user_group,
} from "../rendered_markdown/rendered_content.tsx";
import {image_preview_settings} from "../rendered_markdown/thumbnail.ts";
import {filter_title, search_query} from "../search/filter_narrow_text.ts";
import {use_app} from "../state/app_context.ts";
import {get_any_channel, subscribed_channel_color} from "../state/channel_info.ts";
import type {AppState, ChannelInfo} from "../state/types.ts";
import {tab_title_unread_prefix} from "../state/unread_counts.ts";

// The names of a direct message conversation's other participants,
// as in the Zulip web app's navbar.
export function direct_message_title(user_ids: number[], state: AppState): string {
    if (is_conversation_with_self(user_ids, state)) {
        return $t({defaultMessage: "Messages with yourself"});
    }
    return intl.formatList(get_recipient_names(user_ids, state));
}

// The browser tab's title, in the Zulip web app's format, such as
// "(3) #Verona > castle - Zulip Dev - Zulip". The web app builds it
// by concatenation too, so translations keep its shape. As in its
// narrow_title.redraw_title, the count follows the user's
// desktop_icon_count_display setting.
export function narrow_document_title(narrow: Narrow | undefined, state: AppState): string {
    const prefix = tab_title_unread_prefix(state);
    const suffix = `${state.realm.realm_name} - Zulip`;
    if (narrow === undefined) {
        return prefix + suffix;
    }
    return `${prefix}${narrow_tab_title(narrow, state)} - ${suffix}`;
}

function narrow_tab_title(narrow: Narrow, state: AppState): string {
    switch (narrow.kind) {
        case "combined_feed":
            return $t({defaultMessage: "Combined feed"});
        case "mentions":
            return $t({defaultMessage: "Mentions"});
        case "starred":
            return $t({defaultMessage: "Starred messages"});
        case "my_reactions":
            return $t({defaultMessage: "Reactions"});
        case "channel":
        case "topic": {
            const channel = get_any_channel(state, narrow.channel_id);
            if (channel === undefined) {
                return $t({defaultMessage: "Unknown channel"});
            }
            if (narrow.kind === "channel") {
                return `#${channel.name}`;
            }
            const topic =
                narrow.topic === "" ? state.realm.realm_empty_topic_display_name : narrow.topic;
            return `#${channel.name} > ${topic}`;
        }
        case "filter":
            return filter_title(narrow.terms, state) ?? $t({defaultMessage: "Search results"});
    }
    // Unlike the navbar, the web app's tab title names the current
    // user in a conversation with themselves.
    return intl.formatList(get_recipient_names(narrow.user_ids, state));
}

// As the web app's navbar's tooltip: where the channel's name goes,
// and how many subscribers the channel has.
function settings_link_title(channel: ChannelInfo): string {
    const go_to_settings = $t({defaultMessage: "Go to channel settings"});
    if (channel.subscriber_count === undefined) {
        return go_to_settings;
    }
    const count = $t(
        {
            defaultMessage:
                "This channel has {sub_count, plural, =0 {no subscribers} one {# subscriber} other {# subscribers}}.",
        },
        {sub_count: channel.subscriber_count},
    );
    return `${go_to_settings}\n${count}`;
}

// As the web app's navbar, an archived channel's name is followed
// by "(archived)".
function ArchivedTag(props: {channel: {is_archived: boolean}}): JSX.Element {
    return (
        <Show when={props.channel.is_archived}>
            <span class="narrow-title-archived">({$t({defaultMessage: "archived"})})</span>
        </Show>
    );
}

function ChannelTitle(props: {channel_id: number; topic: string | undefined}): JSX.Element {
    const {state} = use_app();
    const channel = createMemo(() => get_any_channel(state, props.channel_id));
    return (
        <Show
            when={channel()}
            fallback={
                <>
                    <span class="narrow-title-icon">
                        <HashtagIcon class="app-icon" />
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
                    <span
                        class="narrow-title-icon"
                        style={{
                            color: vivid_channel_color(
                                subscribed_channel_color(state, props.channel_id),
                            ),
                        }}
                    >
                        <ChannelIcon class="app-icon" channel={channel()} />
                    </span>
                    <Show
                        when={props.topic !== undefined}
                        fallback={
                            <h1 class="narrow-title-name narrow-title-channel-name">
                                {/* As the web app's navbar, the name
                                    goes to the channel's settings. */}
                                <a
                                    class="narrow-title-settings-link"
                                    href={channel_settings_hash(channel(), "general")}
                                    title={settings_link_title(channel())}
                                >
                                    {channel().name}
                                </a>
                            </h1>
                        }
                    >
                        <h1 class="narrow-title-name narrow-title-conversation">
                            <span class="narrow-title-channel-name">{channel().name}</span>
                            <span class="narrow-title-separator">
                                <ChevronRightIcon class="app-icon" />
                            </span>
                            <Show
                                when={props.topic !== ""}
                                fallback={
                                    <span class="narrow-title-empty-topic">
                                        {state.realm.realm_empty_topic_display_name}
                                    </span>
                                }
                            >
                                <span class="narrow-title-topic">{props.topic}</span>
                            </Show>
                        </h1>
                    </Show>
                    <ArchivedTag channel={channel()} />
                    <Show
                        when={channel().rendered_description !== ""}
                        fallback={
                            <Show when={is_realm_admin(state)}>
                                <p class="narrow-title-description">
                                    <a href={channel_settings_hash(channel(), "general")}>
                                        {$t({defaultMessage: "Add a description"})}
                                    </a>
                                </p>
                            </Show>
                        }
                    >
                        <ChannelDescription rendered_description={channel().rendered_description} />
                    </Show>
                </>
            )}
        </Show>
    );
}

// The channel's server-rendered description, on one line, as the
// web app's navbar shows it beside the channel's name. It goes
// through the same post-processing as message content, so links
// outside the app open in a new tab without access to this window.
function ChannelDescription(props: {rendered_description: string}): JSX.Element {
    const {state} = use_app();
    const element = createMemo(() => {
        const {fragment} = postprocess_content(props.rendered_description, {
            current_user_id: state.current_user_id,
            is_stream_wildcard_mentioned: false,
            is_topic_wildcard_mentioned: false,
            user_full_name: (user_id) => state.users[user_id]?.full_name,
            show_guest_indicator: (user_id) => content_show_guest_indicator(user_id, state),
            user_group: (group_id) => content_user_group(group_id, state),
            channel_name: (channel_id) => get_any_channel(state, channel_id)?.name,
            channel_color: (channel_id) =>
                vivid_channel_color(subscribed_channel_color(state, channel_id)),
            empty_topic_display_name: state.realm.realm_empty_topic_display_name,
            twenty_four_hour_time: state.user_settings.twenty_four_hour_time,
            image_previews: image_preview_settings(state.settings_data),
            emojiset: state.user_settings.emojiset,
        });
        const description = document.createElement("p");
        description.className = "narrow-title-description";
        // Paragraphs run together on the one line.
        for (const [index, node] of [...fragment.childNodes].entries()) {
            if (index > 0 && node instanceof HTMLParagraphElement) {
                description.append(" ");
            }
            if (node instanceof HTMLParagraphElement) {
                description.append(...node.childNodes);
            } else {
                description.append(node);
            }
        }
        return description;
    });
    return <>{element()}</>;
}

// The navbar's title for a narrow: what the message feed shows.
export function NarrowTitle(props: {narrow: Narrow}): JSX.Element {
    const {state} = use_app();
    return (
        <div class="narrow-title">
            <Switch>
                <Match when={props.narrow.kind === "combined_feed"}>
                    <span class="narrow-title-icon">
                        <AllMessagesIcon class="app-icon" />
                    </span>
                    <h1 class="narrow-title-name">{$t({defaultMessage: "Combined feed"})}</h1>
                    <p class="narrow-title-description">
                        {$t({
                            defaultMessage:
                                "All your messages except those in muted channels and topics.",
                        })}
                    </p>
                </Match>
                <Match when={props.narrow.kind === "mentions"}>
                    <span class="narrow-title-icon">
                        <AtSignIcon class="app-icon" />
                    </span>
                    <h1 class="narrow-title-name">{$t({defaultMessage: "Mentions"})}</h1>
                    <p class="narrow-title-description">
                        {$t({defaultMessage: "Messages where you are mentioned."})}
                    </p>
                </Match>
                <Match when={props.narrow.kind === "starred"}>
                    <span class="narrow-title-icon">
                        <StarIcon class="app-icon" />
                    </span>
                    <h1 class="narrow-title-name">{$t({defaultMessage: "Starred messages"})}</h1>
                    <p class="narrow-title-description">
                        {$t({
                            defaultMessage:
                                "Important messages, tasks, and other useful references.",
                        })}
                    </p>
                </Match>
                <Match when={props.narrow.kind === "my_reactions"}>
                    <span class="narrow-title-icon">
                        <SmileIcon class="app-icon" />
                    </span>
                    <h1 class="narrow-title-name">{$t({defaultMessage: "Reactions"})}</h1>
                    <p class="narrow-title-description">
                        {$t({defaultMessage: "Emoji reactions to your messages."})}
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
                                <DirectMessageIcon class="app-icon" />
                            </span>
                            <h1 class="narrow-title-name">
                                {direct_message_title(narrow().user_ids, state)}
                            </h1>
                        </>
                    )}
                </Match>
                <Match when={props.narrow.kind === "filter" && props.narrow}>
                    {(narrow) => (
                        <>
                            <span class="narrow-title-icon">
                                <SearchIcon class="app-icon" />
                            </span>
                            <h1 class="narrow-title-name">
                                {filter_title(narrow().terms, state) ??
                                    $t({defaultMessage: "Search results"})}
                            </h1>
                            <Show
                                when={
                                    filter_title(narrow().terms, state) === undefined &&
                                    search_query(narrow().terms)
                                }
                            >
                                {(query) => (
                                    <p class="narrow-title-description">
                                        {$t({defaultMessage: "for “{query}”"}, {query: query()})}
                                    </p>
                                )}
                            </Show>
                        </>
                    )}
                </Match>
            </Switch>
        </div>
    );
}
