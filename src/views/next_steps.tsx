// The steps that an empty view offers: rows with an icon, each a link
// or a button.

import "./next_steps.css";

import type {JSX} from "@solidjs/web";
import {Show, createContext, useContext} from "solid-js";

import {channels_settings_section_url} from "../channels/channels_route.ts";
import type {ComposeTrigger} from "../compose/compose_state.ts";
import {compose_controller} from "../compose/compose_state.ts";
import {ButtonLink} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import type {IconComponent} from "../icons.tsx";
import {
    ChevronRightIcon,
    CloseIcon,
    HelpIcon,
    PlusIcon,
    SearchIcon,
    navigation_icons,
} from "../icons.tsx";
import {narrow_to_hash} from "../narrow_url.ts";
import {use_server_page_url} from "../routing/server_page_url.ts";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import {is_current_user_guest} from "../state/permissions.ts";

// How the links among the steps look: as rows, or below a CenteredPage
// as buttons, of which those that lead to a prominent step have an edge.
export const StepLookContext = createContext<"row" | "button">("row");

function StepContent(props: {icon: IconComponent; children: JSX.Element}): JSX.Element {
    return (
        <>
            <span class="next-step-tile">
                <props.icon class="next-step-icon" />
            </span>
            <span class="next-step-text">{props.children}</span>
            <ChevronRightIcon class="next-step-arrow" />
        </>
    );
}

export function NextStepLink(props: {
    icon: IconComponent;
    href: string;
    // For a page of the server, which opens in a new tab.
    external?: boolean;
    prominent?: boolean;
    children: JSX.Element;
}): JSX.Element {
    const look = useContext(StepLookContext);
    const target = (): JSX.AnchorHTMLAttributes<HTMLAnchorElement> =>
        props.external === true ? {target: "_blank", rel: "noopener noreferrer"} : {};
    return (
        <Show
            when={look === "row"}
            fallback={
                <ButtonLink
                    variant={props.prominent === true ? "secondary" : "quiet"}
                    href={props.href}
                    {...target()}
                >
                    <span dir="auto">{props.children}</span>
                </ButtonLink>
            }
        >
            <a class="next-step" href={props.href} {...target()}>
                <StepContent icon={props.icon}>{props.children}</StepContent>
            </a>
        </Show>
    );
}

export function NextStepButton(props: {
    icon: IconComponent;
    on_click: () => void;
    children: JSX.Element;
}): JSX.Element {
    return (
        <button
            type="button"
            class="next-step"
            onClick={() => {
                props.on_click();
            }}
        >
            <StepContent icon={props.icon}>{props.children}</StepContent>
        </button>
    );
}

export function RecentConversationsStep(): JSX.Element {
    return (
        <NextStepLink icon={navigation_icons.recent} href="#recent">
            {$t({defaultMessage: "Recent conversations"})}
        </NextStepLink>
    );
}

export function CombinedFeedStep(): JSX.Element {
    return (
        <NextStepLink icon={navigation_icons.combined_feed} href="#feed">
            {$t({defaultMessage: "Combined feed"})}
        </NextStepLink>
    );
}

// As in the left sidebar, guests and visitors have no such link.
export function BrowseChannelsStep(): JSX.Element {
    const {state} = use_app();
    return (
        <Show when={!state.is_spectator && !is_current_user_guest(state)}>
            <NextStepLink
                icon={navigation_icons.channel}
                href={channels_settings_section_url("available")}
            >
                {$t({defaultMessage: "Browse channels"})}
            </NextStepLink>
        </Show>
    );
}

export function StartConversationStep(props: {
    message_type: "channel" | "dm";
    trigger: ComposeTrigger;
    // Leaves the recipient to the user, where the view has none.
    keep_composebox_empty?: boolean;
}): JSX.Element {
    const {state} = use_app();
    return (
        <Show when={!state.is_spectator}>
            <NextStepButton
                icon={PlusIcon}
                on_click={() => {
                    compose_controller(state).request({
                        kind: "start",
                        options: {
                            message_type: props.message_type,
                            trigger: props.trigger,
                            ...(props.keep_composebox_empty === true && {
                                keep_composebox_empty: true,
                            }),
                        },
                    });
                }}
            >
                {$t({defaultMessage: "Start new conversation"})}
            </NextStepButton>
        </Show>
    );
}

// Looks for the text of a list's filter in messages.
export function SearchMessagesStep(props: {query: string}): JSX.Element {
    const {state} = use_app();
    return (
        <NextStepLink
            icon={SearchIcon}
            href={narrow_to_hash(
                {
                    kind: "filter",
                    terms: [{operator: "search", operand: props.query.trim(), negated: false}],
                },
                make_narrow_url_context(state),
            )}
        >
            {$t({defaultMessage: "Search all messages for “{query}”"}, {query: props.query.trim()})}
        </NextStepLink>
    );
}

export function ClearFilterStep(props: {on_click: () => void}): JSX.Element {
    return (
        <NextStepButton
            icon={CloseIcon}
            on_click={() => {
                props.on_click();
            }}
        >
            {$t({defaultMessage: "Clear filter"})}
        </NextStepButton>
    );
}

export function LearnMoreStep(props: {path: string}): JSX.Element {
    const server_page_url = use_server_page_url();
    return (
        <NextStepLink icon={HelpIcon} href={server_page_url(props.path)} external>
            {$t({defaultMessage: "Learn more"})}
        </NextStepLink>
    );
}
