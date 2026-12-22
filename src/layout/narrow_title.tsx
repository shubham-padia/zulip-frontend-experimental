import "./narrow_title.css";

import type {JSX} from "@solidjs/web";
import {dynamic} from "@solidjs/web";
import type {Component} from "solid-js";
import {Match, Show, Switch, createMemo} from "solid-js";

import {vivid_channel_color} from "../channel_color.ts";
import {channel_settings_hash} from "../channels/channels_route.ts";
import {$t, intl} from "../i18n.ts";
import {
    AllMessagesIcon,
    AtSignIcon,
    ChannelIcon,
    CheckIcon,
    ChevronRightIcon,
    DirectMessageIcon,
    FollowIcon,
    HashtagIcon,
    SearchIcon,
    SmileIcon,
    StarIcon,
} from "../icons.tsx";
import type {NarrowCanonicalTerm} from "../narrow_terms.ts";
import {sorted_term_types} from "../narrow_terms.ts";
import type {Narrow} from "../narrow_url.ts";
import {get_recipient_names, is_conversation_with_self} from "../people.ts";
import {is_popover_open_from, toggle_popover} from "../popovers/popover_state.ts";
import {postprocess_content} from "../rendered_markdown/postprocess_content.ts";
import {
    content_show_guest_indicator,
    content_user_group,
} from "../rendered_markdown/rendered_content.tsx";
import {image_preview_settings} from "../rendered_markdown/thumbnail.ts";
import {filter_title, search_query} from "../search/filter_narrow_text.ts";
import {use_app} from "../state/app_context.ts";
import {find_channel, subscription_color} from "../state/channel_info.ts";
import {is_organization_admin} from "../state/permissions.ts";
import type {AppState, ChannelInfo} from "../state/types.ts";
import {tab_title_unread_prefix} from "../state/unread_counts.ts";
import {topic_display_name} from "../topics.ts";

import {TitleDescription} from "./title_parts.tsx";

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
export function narrow_document_title(
    narrow: Narrow | undefined,
    state: AppState,
    prefix = tab_title_unread_prefix(state),
): string {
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
            const channel = find_channel(state, narrow.channel_id);
            if (channel === undefined) {
                return $t({defaultMessage: "Unknown channel"});
            }
            if (narrow.kind === "channel") {
                return `#${channel.name}`;
            }
            const topic = topic_display_name(narrow.topic, state.realm);
            return `#${channel.name} > ${topic}`;
        }
        case "filter":
            return filter_title(narrow.terms, state) ?? $t({defaultMessage: "Search results"});
    }
    // Unlike the navbar, the web app's tab title names the current
    // user in a conversation with themselves.
    return intl.formatList(get_recipient_names(narrow.user_ids, state));
}

// The channel's name, which opens the channel's menu, as the web
// app's message_view_header.hbs.
function ChannelMenuButton(props: {channel: ChannelInfo}): JSX.Element {
    let button: HTMLButtonElement | undefined;
    return (
        <button
            ref={(element) => {
                button = element;
            }}
            type="button"
            dir="auto"
            class="narrow-title-channel-name narrow-title-channel-button"
            data-tooltip={$t({defaultMessage: "Channel actions"})}
            aria-haspopup="menu"
            aria-expanded={is_popover_open_from(button) ? "true" : "false"}
            onClick={(event) => {
                toggle_popover({
                    kind: "channel",
                    channel_id: props.channel.stream_id,
                    context: "navbar",
                    anchor: event.currentTarget,
                    placement: "bottom-start",
                });
            }}
        >
            {props.channel.name}
        </button>
    );
}

function ChannelTitle(props: {channel_id: number; topic: string | undefined}): JSX.Element {
    const {state} = use_app();
    // Archived channels too, which Zulip marks as archived.
    const channel = createMemo(() => find_channel(state, props.channel_id));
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
                        class="narrow-title-icon narrow-title-channel-icon"
                        style={{
                            color: vivid_channel_color(subscription_color(state, props.channel_id)),
                        }}
                    >
                        <ChannelIcon class="app-icon" channel={channel()} />
                    </span>
                    <Show
                        when={props.topic !== undefined}
                        fallback={
                            <h1 class="narrow-title-name narrow-title-channel">
                                <ChannelMenuButton channel={channel()} />
                            </h1>
                        }
                    >
                        <h1 class="narrow-title-name narrow-title-conversation">
                            <ChannelMenuButton channel={channel()} />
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
                    {/* As Zulip's template, with Zulip's translated word
                        in parentheses. */}
                    <Show when={channel().is_archived}>
                        <i class="narrow-title-archived">({$t({defaultMessage: "archived"})})</i>
                    </Show>
                    <Show
                        when={channel().rendered_description !== ""}
                        fallback={
                            <Show when={is_organization_admin(state)}>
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
            channel_name: (channel_id) => find_channel(state, channel_id)?.name,
            channel_color: (channel_id) =>
                vivid_channel_color(subscription_color(state, channel_id)),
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

type NamedView = {
    icon: Component<{class: string}>;
    title: string;
    description: string;
    help_path: string;
};

// The views that have a description, as the web app's
// Filter.get_title, add_icon_data and get_description.
function named_view(narrow: Narrow, state: AppState): NamedView | undefined {
    switch (narrow.kind) {
        case "combined_feed":
            return {
                icon: AllMessagesIcon,
                title: $t({defaultMessage: "Combined feed"}),
                // A spectator mutes nothing.
                description: state.is_spectator
                    ? $t({defaultMessage: "All your messages."})
                    : $t({
                          defaultMessage:
                              "All your messages except those in muted channels and topics.",
                      }),
                help_path: "/help/combined-feed",
            };
        case "mentions":
            return {
                icon: AtSignIcon,
                title: $t({defaultMessage: "Mentions"}),
                description: $t({defaultMessage: "Messages where you are mentioned."}),
                help_path: "/help/view-your-mentions",
            };
        case "starred":
            return {
                icon: StarIcon,
                title: $t({defaultMessage: "Starred messages"}),
                description: $t({
                    defaultMessage: "Important messages, tasks, and other useful references.",
                }),
                help_path: "/help/star-a-message#view-your-starred-messages",
            };
        case "my_reactions":
            return {
                icon: SmileIcon,
                title: $t({defaultMessage: "Reactions"}),
                description: $t({defaultMessage: "Emoji reactions to your messages."}),
                help_path: "/help/emoji-reactions",
            };
        default:
            return undefined;
    }
}

function NamedViewTitle(props: {view: NamedView}): JSX.Element {
    const Icon = dynamic(() => props.view.icon);
    return (
        <>
            <span class="narrow-title-icon">
                <Icon class="app-icon" />
            </span>
            <h1 class="narrow-title-name">{props.view.title}</h1>
            <TitleDescription
                description={props.view.description}
                help_path={props.view.help_path}
            />
        </>
    );
}

// The icon of a filter that is a view of its own, by its first term.
function filter_icon(terms: readonly NarrowCanonicalTerm[]): Component<{class: string}> {
    switch (sorted_term_types(terms)[0]) {
        case "in-all":
            return AllMessagesIcon;
        case "is-dm":
            return DirectMessageIcon;
        case "not-is-dm":
            return HashtagIcon;
        case "is-starred":
            return StarIcon;
        case "is-mentioned":
            return AtSignIcon;
        case "is-resolved":
            return CheckIcon;
        case "is-followed":
            return FollowIcon;
        default:
            return SearchIcon;
    }
}

function FilterTitle(props: {narrow: Extract<Narrow, {kind: "filter"}>}): JSX.Element {
    const {state} = use_app();
    const title = (): string | undefined => filter_title(props.narrow.terms, state);
    const is_followed_topics = (): boolean => {
        const types = sorted_term_types(props.narrow.terms);
        return types.length === 1 && types[0] === "is-followed";
    };
    const query = (): string | undefined =>
        title() === undefined ? search_query(props.narrow.terms) : undefined;
    const Icon = dynamic(() =>
        title() === undefined ? SearchIcon : filter_icon(props.narrow.terms),
    );
    return (
        <>
            <span class="narrow-title-icon">
                <Icon class="app-icon" />
            </span>
            <h1 class="narrow-title-name">{title() ?? $t({defaultMessage: "Search results"})}</h1>
            <Show when={is_followed_topics()}>
                <TitleDescription
                    description={$t({defaultMessage: "Messages in topics you follow."})}
                    help_path="/help/follow-a-topic"
                />
            </Show>
            <Show when={query()}>
                {(query) => (
                    <TitleDescription
                        description={$t({defaultMessage: "for “{query}”"}, {query: query()})}
                    />
                )}
            </Show>
        </>
    );
}

// The navbar's title for a narrow: what the message feed shows.
export function NarrowTitle(props: {narrow: Narrow}): JSX.Element {
    const {state} = use_app();
    return (
        <div class="narrow-title">
            <Switch>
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
                            <h1 dir="auto" class="narrow-title-name">
                                {direct_message_title(narrow().user_ids, state)}
                            </h1>
                        </>
                    )}
                </Match>
                <Match when={props.narrow.kind === "filter" && props.narrow}>
                    {(narrow) => <FilterTitle narrow={narrow()} />}
                </Match>
                <Match when={named_view(props.narrow, state)}>
                    {(view) => <NamedViewTitle view={view()} />}
                </Match>
            </Switch>
        </div>
    );
}
