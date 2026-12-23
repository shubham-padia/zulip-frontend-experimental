// The text an empty narrow shows, as zulip/zulip's
// web/templates/empty_feed_notice.hbs (Apache-2.0), with links to the
// help center of the user's server.

import "./empty_narrow.css";
import "../controls/text_link.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch} from "solid-js";

import {compose_controller} from "../compose/compose_state.ts";
import {ConversationPictures} from "../conversation_pictures.tsx";
import {$t} from "../i18n.ts";
import {MessageSquareIcon, SearchIcon, StarIcon, navigation_icons} from "../icons.tsx";
import type {Narrow} from "../narrow_url.ts";
import {use_server_page_url} from "../routing/server_page_url.ts";
import {use_app} from "../state/app_context.ts";
import {EmptyState} from "../views/empty_state.tsx";

import type {BannerPart, EmptyNarrowBanner} from "./empty_narrow.ts";
import {empty_narrow_banner} from "./empty_narrow.ts";

function HelpLink(props: {path: string; children: JSX.Element}): JSX.Element {
    const server_page_url = use_server_page_url();
    return (
        <a
            class="text-link text-link-strong"
            href={server_page_url(props.path)}
            target="_blank"
            rel="noopener noreferrer"
        >
            {props.children}
        </a>
    );
}

function ComposeLink(props: {message_type: "channel" | "dm"; children: JSX.Element}): JSX.Element {
    const {state} = use_app();
    return (
        <button
            type="button"
            class="text-link text-link-strong message-feed-empty-compose-link"
            onClick={() => {
                compose_controller(state).request({
                    kind: "start",
                    options: {message_type: props.message_type, trigger: "empty_feed_message"},
                });
            }}
        >
            {props.children}
        </button>
    );
}

// The banner is recomputed as a whole when the state changes, so a
// part renders once.
function render_part(part: BannerPart): JSX.Element {
    if (typeof part === "string") {
        return part;
    }
    switch (part.kind) {
        case "help_link":
            return <HelpLink path={part.path}>{part.text}</HelpLink>;
        case "narrow_link":
            return (
                <a class="text-link text-link-strong" href={part.hash}>
                    {part.text}
                </a>
            );
        case "compose_link":
            return <ComposeLink message_type={part.message_type}>{part.text}</ComposeLink>;
        case "bold":
            return <b>{part.text}</b>;
        default:
            // "star_icon"
            return <StarIcon class="message-feed-empty-inline-icon" />;
    }
}

export function BannerParts(props: {parts: BannerPart[]}): JSX.Element {
    return <For each={props.parts}>{(part) => render_part(part)}</For>;
}

// The icon above an empty view's text: the view's own, or a speech
// bubble for a conversation.
function EmptyNarrowIcon(props: {icon: EmptyNarrowBanner["icon"]}): JSX.Element {
    return (
        <Switch fallback={<MessageSquareIcon class="app-icon" />}>
            <Match when={props.icon === "starred"}>
                <navigation_icons.starred class="app-icon" />
            </Match>
            <Match when={props.icon === "mentioned"}>
                <navigation_icons.mentions class="app-icon" />
            </Match>
            <Match when={props.icon === "search"}>
                <SearchIcon class="app-icon" />
            </Match>
            <Match when={props.icon === "direct_message"}>
                <navigation_icons.direct_message class="app-icon" />
            </Match>
        </Switch>
    );
}

function EmptyNarrowDescription(props: {banner: EmptyNarrowBanner}): JSX.Element {
    return (
        <Show
            when={props.banner.search_words}
            fallback={<BannerParts parts={props.banner.description ?? []} />}
        >
            {(search_words) => (
                <>
                    {$t({defaultMessage: "Common words were excluded from your search:"})}
                    <br />
                    <For each={search_words()}>
                        {(word, index) => (
                            <>
                                {index() > 0 ? " " : ""}
                                {word.is_stop_word ? (
                                    <del class="message-feed-empty-stop-word">{word.word}</del>
                                ) : (
                                    <span class="message-feed-empty-search-word">{word.word}</span>
                                )}
                            </>
                        )}
                    </For>
                </>
            )}
        </Show>
    );
}

export function EmptyNarrowNotice(props: {narrow: Narrow}): JSX.Element {
    const {state} = use_app();
    const banner = (): EmptyNarrowBanner => empty_narrow_banner(props.narrow, state);
    return (
        <EmptyState
            icon={
                <Show
                    when={props.narrow.kind === "dm" && props.narrow.user_ids}
                    fallback={<EmptyNarrowIcon icon={banner().icon} />}
                >
                    {(user_ids) => (
                        <ConversationPictures
                            user_ids={user_ids()}
                            class="message-feed-empty-pictures"
                        />
                    )}
                </Show>
            }
            title={<BannerParts parts={banner().title} />}
            description={
                (banner().search_words ?? banner().description) === undefined ? undefined : (
                    <EmptyNarrowDescription banner={banner()} />
                )
            }
        >
            <Show when={banner().public_search_hash}>
                {(hash) => (
                    <a class="message-feed-empty-action" href={hash()}>
                        {$t({defaultMessage: "Search all public channels"})}
                    </a>
                )}
            </Show>
        </EmptyState>
    );
}
