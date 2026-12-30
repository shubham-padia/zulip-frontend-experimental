// The text an empty narrow shows, as zulip/zulip's
// web/templates/empty_feed_notice.hbs (Apache-2.0), with links to the
// help center of the user's server.

import "./empty_narrow.css";
import "../controls/text_link.css";

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import {channels_settings_edit_url} from "../channels/channels_route.ts";
import {compose_controller} from "../compose/compose_state.ts";
import {ConversationPictures} from "../conversation_pictures.tsx";
import {$t} from "../i18n.ts";
import type {IconComponent} from "../icons.tsx";
import {
    EditIcon,
    LinkOffIcon,
    LockIcon,
    MessageSquareIcon,
    SearchIcon,
    StarIcon,
    UserPlusIcon,
    navigation_icons,
} from "../icons.tsx";
import type {Narrow} from "../narrow_url.ts";
import {use_server_page_url} from "../routing/server_page_url.ts";
import {use_app} from "../state/app_context.ts";
import {find_channel} from "../state/channel_info.ts";
import {CenteredPageSteps} from "../views/centered_page.tsx";
import {EmptyState} from "../views/empty_state.tsx";
import {ErrorPage} from "../views/error_page.tsx";
import {
    BrowseChannelsStep,
    LearnMoreStep,
    NextStepLink,
    RecentConversationsStep,
    SearchMessagesStep,
    StartConversationStep,
} from "../views/next_steps.tsx";

import type {
    BannerPart,
    EmptyNarrowBanner,
    EmptyNarrowStep,
    ErrorPageKind,
} from "./empty_narrow.ts";
import {empty_narrow_banner, public_channels_hash} from "./empty_narrow.ts";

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

// A link, as in the web app, since a button would not wrap with the
// sentence around it.
function StartConversationLink(props: {children: JSX.Element}): JSX.Element {
    const {state} = use_app();
    return (
        <a
            href=""
            class="text-link text-link-strong"
            onClick={(event) => {
                event.preventDefault();
                compose_controller(state).request({
                    kind: "start",
                    options: {message_type: "channel", trigger: "empty_feed_message"},
                });
            }}
        >
            {props.children}
        </a>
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
        case "start_conversation":
            return <StartConversationLink>{part.text}</StartConversationLink>;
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

function EditChannelStep(props: {channel_id: number; tab: "general" | "subscribers"}): JSX.Element {
    const {state} = use_app();
    return (
        <Show when={find_channel(state, props.channel_id)}>
            {(channel) => (
                <NextStepLink
                    icon={props.tab === "subscribers" ? UserPlusIcon : EditIcon}
                    href={channels_settings_edit_url(channel(), props.tab)}
                >
                    {props.tab === "subscribers"
                        ? $t({defaultMessage: "Add subscribers"})
                        : $t({defaultMessage: "Edit channel name and description"})}
                </NextStepLink>
            )}
        </Show>
    );
}

function render_step(step: EmptyNarrowStep): JSX.Element {
    switch (step.kind) {
        case "start_conversation":
            return (
                <StartConversationStep
                    message_type={step.message_type}
                    trigger="empty_feed_message"
                />
            );
        case "add_subscribers":
            return <EditChannelStep channel_id={step.channel_id} tab="subscribers" />;
        case "describe_channel":
            return <EditChannelStep channel_id={step.channel_id} tab="general" />;
        case "search_public_channels":
            return (
                <NextStepLink icon={SearchIcon} href={step.hash}>
                    {$t({defaultMessage: "Search all public channels"})}
                </NextStepLink>
            );
        case "search_messages":
            return <SearchMessagesStep query={step.query} />;
        case "view_public_channels":
            return (
                <NextStepLink icon={navigation_icons.combined_feed} href={public_channels_hash}>
                    {$t({defaultMessage: "Messages in all public channels"})}
                </NextStepLink>
            );
        case "browse_channels":
            return <BrowseChannelsStep />;
        case "recent_conversations":
            return <RecentConversationsStep />;
        default:
            // "learn_more"
            return <LearnMoreStep path={step.path} />;
    }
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

const error_page_icons: Record<ErrorPageKind, IconComponent> = {
    no_messages: MessageSquareIcon,
    not_found: LinkOffIcon,
    not_allowed: LockIcon,
};

function ErrorPageNotice(props: {
    error_page: ErrorPageKind;
    banner: EmptyNarrowBanner;
}): JSX.Element {
    return (
        <ErrorPage
            icon={error_page_icons[props.error_page]}
            title={<BannerParts parts={props.banner.title} />}
            description={
                props.banner.description === undefined ? undefined : (
                    <BannerParts parts={props.banner.description} />
                )
            }
        >
            <Show when={props.banner.steps.length > 0}>
                <CenteredPageSteps>
                    <For each={props.banner.steps}>{(step) => render_step(step)}</For>
                </CenteredPageSteps>
            </Show>
        </ErrorPage>
    );
}

export function EmptyNarrowNotice(props: {narrow: Narrow}): JSX.Element {
    const {state} = use_app();
    const banner = (): EmptyNarrowBanner => empty_narrow_banner(props.narrow, state);
    return (
        <Show
            when={banner().error_page}
            fallback={
                <EmptyState
                    picture={
                        <Show when={props.narrow.kind === "dm" && props.narrow.user_ids}>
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
                        (banner().search_words ?? banner().description) ===
                        undefined ? undefined : (
                            <EmptyNarrowDescription banner={banner()} />
                        )
                    }
                >
                    <For each={banner().steps}>{(step) => render_step(step)}</For>
                </EmptyState>
            }
        >
            {(error_page) => <ErrorPageNotice error_page={error_page()} banner={banner()} />}
        </Show>
    );
}
