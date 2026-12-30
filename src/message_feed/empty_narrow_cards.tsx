// What an empty view is about, as a card in the middle: the person one
// writes to, the new channel, or what was searched for.

import "./empty_narrow.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo} from "solid-js";

import {ChannelColorIcon} from "../channels/channel_color_icon.tsx";
import {subscriber_count_text} from "../channels/subscriber_count.tsx";
import {create_clock} from "../clock.ts";
import {Button} from "../controls/button.tsx";
import {PresenceDot} from "../controls/presence_dot.tsx";
import {ConversationPictures} from "../conversation_pictures.tsx";
import {$t, intl} from "../i18n.ts";
import {SearchIcon} from "../icons.tsx";
import type {NarrowCanonicalTerm} from "../narrow_terms.ts";
import {get_recipient_names} from "../people.ts";
import {
    get_user_time,
    user_card_role_text,
    user_last_seen_time_status,
} from "../popovers/user_card_data.ts";
import {RenderedText} from "../rendered_markdown/rendered_text.tsx";
import {SearchPillContent} from "../search/search_pill.tsx";
import {use_app} from "../state/app_context.ts";
import {find_channel} from "../state/channel_info.ts";
import {presence_status} from "../state/presence.ts";
import type {User} from "../state/types.ts";
import {show_user_profile} from "../user_profile/user_profile_request.ts";
import {CenteredPage, CenteredPageButtons} from "../views/centered_page.tsx";
import {EmptyStateIcon} from "../views/empty_state.tsx";
import {StepLookContext} from "../views/next_steps.tsx";

import type {EmptyNarrowCard, SearchWord} from "./empty_narrow.ts";

// How often the local time and "Active ... ago" refresh.
const CLOCK_INTERVAL_MS = 30_000;

type CardProps = {
    // Why there are no messages.
    title: JSX.Element;
    description: JSX.Element;
    // What to do next, from next_steps.tsx.
    children: JSX.Element;
};

// The steps as buttons below a card.
function CardButtons(props: {children: JSX.Element}): JSX.Element {
    return (
        <StepLookContext value="button">
            <CenteredPageButtons stacked>{props.children}</CenteredPageButtons>
        </StepLookContext>
    );
}

// Whether the person is there, and what time it is for them.
function PersonPresence(props: {user: User}): JSX.Element {
    const {state} = use_app();
    const {now} = create_clock(CLOCK_INTERVAL_MS);
    const status = createMemo(() => presence_status(state, props.user.user_id));
    const local_time = createMemo(() =>
        get_user_time(props.user, now(), state.user_settings.twenty_four_hour_time),
    );
    return (
        <p
            class={[
                "empty-narrow-presence",
                {"empty-narrow-presence-active": status() === "active"},
            ]}
        >
            <span class="empty-narrow-presence-status">
                <PresenceDot status={status()} />
                {user_last_seen_time_status(state, props.user.user_id, now())}
            </span>
            <Show when={local_time()}>
                {(time) => (
                    <span>
                        {$t({defaultMessage: "{user_time} local time"}, {user_time: time()})}
                    </span>
                )}
            </Show>
        </p>
    );
}

function PeopleCard(props: CardProps & {user_ids: readonly number[]}): JSX.Element {
    const {state} = use_app();
    const person = (): User | undefined =>
        props.user_ids.length === 1 ? state.users[props.user_ids[0]!] : undefined;
    const shows_presence = (user: User): boolean =>
        user.is_active && !user.is_bot && user.user_id !== state.current_user_id;
    return (
        <CenteredPage
            picture={
                <ConversationPictures user_ids={props.user_ids} class="empty-narrow-pictures" />
            }
            title={
                <span dir="auto">
                    {intl.formatList(get_recipient_names(props.user_ids, state))}
                </span>
            }
            details={
                <Show when={person()}>
                    {(user) => (
                        <>
                            <p class="empty-narrow-fact">{user_card_role_text(user())}</p>
                            <Show when={shows_presence(user())}>
                                <PersonPresence user={user()} />
                            </Show>
                        </>
                    )}
                </Show>
            }
            description={
                <>
                    {props.title}
                    <br />
                    {props.description}
                </>
            }
        >
            <CardButtons>
                <Show when={person()}>
                    {(user) => (
                        <Button
                            variant="secondary"
                            onClick={() => {
                                show_user_profile(user().user_id);
                            }}
                        >
                            {$t({defaultMessage: "View profile"})}
                        </Button>
                    )}
                </Show>
                {props.children}
            </CardButtons>
        </CenteredPage>
    );
}

function ChannelCard(props: CardProps & {channel_id: number}): JSX.Element {
    const {state} = use_app();
    return (
        <Show when={find_channel(state, props.channel_id)}>
            {(channel) => (
                <CenteredPage
                    picture={
                        <EmptyStateIcon
                            icon={
                                <ChannelColorIcon
                                    class="empty-narrow-channel-sign"
                                    channel={channel()}
                                    icon_class="app-icon"
                                />
                            }
                            quiet
                        />
                    }
                    title={<span dir="auto">{channel().name}</span>}
                    details={
                        <>
                            <Show when={channel().rendered_description !== ""}>
                                <RenderedText
                                    class="empty-narrow-fact"
                                    html={channel().rendered_description}
                                />
                            </Show>
                            <Show when={channel().subscriber_count}>
                                {(count) => (
                                    <p class="empty-narrow-fact">
                                        {subscriber_count_text(count())}
                                    </p>
                                )}
                            </Show>
                        </>
                    }
                    description={
                        <>
                            {props.title}
                            <br />
                            {props.description}
                        </>
                    }
                >
                    <CardButtons>{props.children}</CardButtons>
                </CenteredPage>
            )}
        </Show>
    );
}

function SearchCard(
    props: CardProps & {
        terms: readonly NarrowCanonicalTerm[];
        search_words: SearchWord[] | undefined;
    },
): JSX.Element {
    return (
        <CenteredPage
            picture={<EmptyStateIcon icon={<SearchIcon class="app-icon" />} quiet />}
            title={props.title}
            details={
                <>
                    <p class="empty-narrow-fact" id="empty-narrow-terms-label">
                        {$t({defaultMessage: "You searched for"})}
                    </p>
                    <ul class="empty-narrow-terms" aria-labelledby="empty-narrow-terms-label">
                        <For each={props.terms}>
                            {(term) => (
                                <li class="empty-narrow-term">
                                    {term.operator === "search" ? (
                                        <span dir="auto" class="empty-narrow-term-text">
                                            {term.operand}
                                        </span>
                                    ) : (
                                        <SearchPillContent term={term} />
                                    )}
                                </li>
                            )}
                        </For>
                    </ul>
                </>
            }
            description={
                <Show when={props.search_words} fallback={props.description}>
                    {(search_words) => (
                        <>
                            {$t({defaultMessage: "Common words were excluded from your search:"})}
                            <br />
                            <For each={search_words()}>
                                {(word, index) => (
                                    <>
                                        {index() > 0 ? " " : ""}
                                        {word.is_stop_word ? (
                                            <del>{word.word}</del>
                                        ) : (
                                            <span>{word.word}</span>
                                        )}
                                    </>
                                )}
                            </For>
                        </>
                    )}
                </Show>
            }
        >
            <CardButtons>{props.children}</CardButtons>
        </CenteredPage>
    );
}

export function EmptyNarrowCardView(
    props: CardProps & {card: EmptyNarrowCard; search_words: SearchWord[] | undefined},
): JSX.Element {
    return (
        <Switch>
            <Match when={props.card.kind === "people" && props.card}>
                {(card) => (
                    <PeopleCard
                        user_ids={card().user_ids}
                        title={props.title}
                        description={props.description}
                    >
                        {props.children}
                    </PeopleCard>
                )}
            </Match>
            <Match when={props.card.kind === "channel" && props.card}>
                {(card) => (
                    <ChannelCard
                        channel_id={card().channel_id}
                        title={props.title}
                        description={props.description}
                    >
                        {props.children}
                    </ChannelCard>
                )}
            </Match>
            <Match when={props.card.kind === "search" && props.card}>
                {(card) => (
                    <SearchCard
                        terms={card().terms}
                        search_words={props.search_words}
                        title={props.title}
                        description={props.description}
                    >
                        {props.children}
                    </SearchCard>
                )}
            </Match>
        </Switch>
    );
}
