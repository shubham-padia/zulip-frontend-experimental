// The text an empty narrow shows, as zulip/zulip's
// web/templates/empty_feed_notice.hbs (Apache-2.0), with links to the
// help center of the user's server.

import "../controls/text_link.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo} from "solid-js";

import {channels_settings_edit_url} from "../channels/channels_route.ts";
import {compose_controller} from "../compose/compose_state.ts";
import {$t} from "../i18n.ts";
import type {IconComponent} from "../icons.tsx";
import {
    CloseIcon,
    EditIcon,
    LinkOffIcon,
    LockIcon,
    MessageSquareIcon,
    SearchIcon,
    StarIcon,
    UserPlusIcon,
    navigation_icons,
} from "../icons.tsx";
import type {NarrowCanonicalTerm} from "../narrow_terms.ts";
import type {Narrow} from "../narrow_url.ts";
import {use_server_page_url} from "../routing/server_page_url.ts";
import {search_term_text} from "../search/search_pill.tsx";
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
import {EmptyNarrowCardView} from "./empty_narrow_cards.tsx";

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
function StartConversationLink(props: {
    message_type: "channel" | "dm";
    children: JSX.Element;
}): JSX.Element {
    const {state} = use_app();
    return (
        <a
            href=""
            class="text-link text-link-strong"
            onClick={(event) => {
                event.preventDefault();
                compose_controller(state).request({
                    kind: "start",
                    options: {message_type: props.message_type, trigger: "empty_feed_message"},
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
            return (
                <StartConversationLink message_type={part.message_type}>
                    {part.text}
                </StartConversationLink>
            );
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
                    prominent={props.tab === "subscribers"}
                >
                    {props.tab === "subscribers"
                        ? $t({defaultMessage: "Add subscribers"})
                        : $t({defaultMessage: "Edit channel name and description"})}
                </NextStepLink>
            )}
        </Show>
    );
}

function RemoveTermStep(props: {term: NarrowCanonicalTerm; hash: string}): JSX.Element {
    const {state} = use_app();
    return (
        <NextStepLink icon={CloseIcon} href={props.hash} prominent>
            {$t(
                {defaultMessage: "Remove “{filter}”"},
                {filter: search_term_text(props.term, state)},
            )}
        </NextStepLink>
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
        case "remove_term":
            return <RemoveTermStep term={step.term} hash={step.hash} />;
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
    const banner = createMemo(() => empty_narrow_banner(props.narrow, state));
    return (
        <Switch
            fallback={
                <EmptyState
                    title={<BannerParts parts={banner().title} />}
                    description={
                        <Show when={banner().description}>
                            {(description) => <BannerParts parts={description()} />}
                        </Show>
                    }
                >
                    <For each={banner().steps}>{(step) => render_step(step)}</For>
                </EmptyState>
            }
        >
            <Match when={banner().error_page}>
                {(error_page) => <ErrorPageNotice error_page={error_page()} banner={banner()} />}
            </Match>
            <Match when={banner().card}>
                {(card) => (
                    <EmptyNarrowCardView
                        card={card()}
                        search_words={banner().search_words}
                        title={<BannerParts parts={banner().title} />}
                        description={
                            <Show when={banner().description}>
                                {(description) => <BannerParts parts={description()} />}
                            </Show>
                        }
                    >
                        <For each={banner().steps}>{(step) => render_step(step)}</For>
                    </EmptyNarrowCardView>
                )}
            </Match>
        </Switch>
    );
}
