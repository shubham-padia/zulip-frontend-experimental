// The text an empty narrow shows, as zulip/zulip's
// web/templates/empty_feed_notice.hbs (Apache-2.0), with links to the
// help center of the user's server.

import "./empty_narrow.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch} from "solid-js";

import {compose_controller} from "../compose/compose_state.ts";
import {$t} from "../i18n.ts";
import {AtSignIcon, DirectMessageIcon, StarIcon} from "../icons.tsx";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";

import type {BannerPart, EmptyNarrowBanner} from "./empty_narrow.ts";
import {empty_narrow_banner} from "./empty_narrow.ts";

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

function ComposeLink(props: {message_type: "channel" | "dm"; children: JSX.Element}): JSX.Element {
    const {state} = use_app();
    return (
        <button
            type="button"
            class="message-feed-empty-link message-feed-empty-compose-link"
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
                <a class="message-feed-empty-link" href={part.hash}>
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
        <Switch fallback={<DirectMessageIcon class="message-feed-empty-icon" />}>
            <Match when={props.icon === "starred"}>
                <StarIcon class="message-feed-empty-icon" />
            </Match>
            <Match when={props.icon === "mentioned"}>
                <AtSignIcon class="message-feed-empty-icon" />
            </Match>
        </Switch>
    );
}

export function EmptyNarrowNotice(props: {narrow: Narrow}): JSX.Element {
    const {state} = use_app();
    const banner = (): EmptyNarrowBanner => empty_narrow_banner(props.narrow, state);
    return (
        <div class="message-feed-status message-feed-empty">
            <span class="message-feed-empty-icon-tile">
                <EmptyNarrowIcon icon={banner().icon} />
            </span>
            <p class="message-feed-empty-title">
                <BannerParts parts={banner().title} />
            </p>
            <Show
                when={banner().search_words}
                fallback={
                    <Show when={banner().description}>
                        {(description) => (
                            <p class="message-feed-empty-description">
                                <BannerParts parts={description()} />
                            </p>
                        )}
                    </Show>
                }
            >
                {(search_words) => (
                    <p class="message-feed-empty-description">
                        {$t({defaultMessage: "Common words were excluded from your search:"})}
                        <br />
                        <For each={search_words()}>
                            {(word, index) => (
                                <>
                                    {index() > 0 ? " " : ""}
                                    {word.is_stop_word ? (
                                        <del class="message-feed-empty-stop-word">{word.word}</del>
                                    ) : (
                                        <span class="message-feed-empty-search-word">
                                            {word.word}
                                        </span>
                                    )}
                                </>
                            )}
                        </For>
                    </p>
                )}
            </Show>
            <Show when={banner().public_search_hash}>
                {(hash) => (
                    <a class="message-feed-empty-action" href={hash()}>
                        {$t({defaultMessage: "Search all public channels"})}
                    </a>
                )}
            </Show>
        </div>
    );
}
