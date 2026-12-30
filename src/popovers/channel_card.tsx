// A channel's card, as zulip/zulip's stream_card_popover.ts and
// stream_card_popover.hbs (Apache-2.0): what the channel is about, who
// is in it, and a button to open or join it. It opens from the
// channel's name in a pill or a list.

import "../controls/person_label.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, createSignal, onCleanup, onSettled} from "solid-js";

import {vivid_channel_color} from "../channel_color.ts";
import {can_preview_channel, can_toggle_subscription} from "../channels/channel_permissions.ts";
import {channel_url_by_user_setting} from "../channels/channel_url.ts";
import {Button, ButtonLink} from "../controls/button.tsx";
import {create_request} from "../create_request.ts";
import {report_failure} from "../hotkeys/report_failure.ts";
import {$t} from "../i18n.ts";
import {ChannelIcon} from "../icons.tsx";
import {RenderedText} from "../rendered_markdown/rendered_text.tsx";
import {use_app} from "../state/app_context.ts";
import {find_channel, is_subscribed, subscription_color} from "../state/channel_info.ts";
import {can_administer_channel, is_current_user_guest} from "../state/permissions.ts";
import type {ChannelInfo} from "../state/types.ts";
import {use_channel_subscribers} from "../state/use_channel_subscribers.ts";
import {UserPicture} from "../user_picture/user_picture.tsx";

import {can_see_channel_people, channel_card_people} from "./channel_card_people.ts";
import {channel_popover_settings_url} from "./channel_popover_data.ts";
import {follow_size} from "./follow_size.ts";
import type {PopoverFrame} from "./popover.tsx";
import {Popover} from "./popover.tsx";
import {ShownChannel} from "./shown_channel.tsx";
import "./channel_card.css";

function ChannelCardPeople(props: {channel: ChannelInfo}): JSX.Element {
    const {state} = use_app();
    use_channel_subscribers(() => [props.channel.stream_id]);
    const people = createMemo(() => channel_card_people(state, props.channel));
    // Not when a list that failed is asked for again.
    const is_first_load = createMemo(
        (previous: boolean | undefined): boolean =>
            previous !== false &&
            (state.channel_subscribers[props.channel.stream_id]?.status ?? "loading") === "loading",
    );
    return (
        <div
            class={["channel-card-people", {"is-loading": is_first_load()}]}
            role="group"
            aria-label={$t({defaultMessage: "Subscribers"})}
        >
            <Show when={people().user_ids.length > 0}>
                <span class="channel-card-pictures">
                    <For each={people().user_ids}>
                        {(user_id) => (
                            <UserPicture class="channel-card-picture" user_id={user_id} />
                        )}
                    </For>
                </span>
            </Show>
            <span class="channel-card-people-text">{people().text}</span>
        </div>
    );
}

// Fades at its end where it is too long to show whole, and scrolls.
function ChannelCardDescription(props: {channel: ChannelInfo}): JSX.Element {
    let description: HTMLDivElement | undefined;
    const [is_cut, set_is_cut] = createSignal(false);
    onSettled(() => {
        const element = description;
        return element === undefined
            ? undefined
            : follow_size(element, () => {
                  set_is_cut(element.scrollHeight > element.clientHeight);
              });
    });
    return (
        <div
            ref={(element) => {
                description = element;
            }}
            dir="auto"
            // The keyboard scrolls what has the focus.
            tabindex={is_cut() ? "0" : undefined}
            class={["channel-card-description", {"is-cut": is_cut()}]}
        >
            <Show
                when={props.channel.rendered_description !== ""}
                fallback={$t({defaultMessage: "No description."})}
            >
                <RenderedText
                    class="channel-card-description-text"
                    html={props.channel.rendered_description}
                />
            </Show>
        </div>
    );
}

function ChannelCardActions(props: {channel: ChannelInfo}): JSX.Element {
    const {state, actions} = use_app();
    const request = create_request();
    const subscribed = (): boolean => is_subscribed(state, props.channel.stream_id);
    const can_open = (): boolean => subscribed() || can_preview_channel(state, props.channel);
    // Guests can read a web-public channel, but the server lets them
    // join none.
    const can_join = (): boolean =>
        !state.is_spectator &&
        !is_current_user_guest(state) &&
        !subscribed() &&
        !props.channel.is_archived &&
        can_toggle_subscription(state, props.channel);

    let is_closed = false;
    onCleanup(() => {
        is_closed = true;
    });

    async function join(): Promise<void> {
        if (request.pending()) {
            return;
        }
        const joining = actions.subscribe_to_channel(props.channel.stream_id);
        const has_joined = await request.run(async () => joining);
        if (!has_joined && is_closed) {
            await report_failure(state, joining);
        }
    }

    return (
        <Switch>
            <Match when={can_open() || can_join()}>
                <div class="channel-card-actions">
                    <Show
                        when={can_join()}
                        fallback={
                            <ButtonLink
                                variant={props.channel.is_archived ? "secondary" : "primary"}
                                class="popover-button channel-card-action"
                                href={channel_url_by_user_setting(state, props.channel.stream_id)}
                            >
                                {$t({defaultMessage: "Open channel"})}
                            </ButtonLink>
                        }
                    >
                        <Show when={can_open()}>
                            <ButtonLink
                                variant="secondary"
                                class="popover-button channel-card-action"
                                href={channel_url_by_user_setting(state, props.channel.stream_id)}
                            >
                                {$t({defaultMessage: "Look inside"})}
                            </ButtonLink>
                        </Show>
                        {/* Not disabled while it joins, which would take
                            its focus. */}
                        <Button
                            variant="primary"
                            class="popover-button channel-card-action"
                            data-keep-open=""
                            aria-busy={request.pending() ? "true" : undefined}
                            onClick={() => {
                                void join();
                            }}
                        >
                            {$t({defaultMessage: "Join channel"})}
                        </Button>
                    </Show>
                </div>
                <Show when={can_join() ? request.error() : undefined}>
                    {(error) => (
                        <p class="channel-card-error" role="alert">
                            {error()}
                        </p>
                    )}
                </Show>
            </Match>
            <Match when={!state.is_spectator && !props.channel.is_archived}>
                <p class="channel-card-no-access">
                    {$t({
                        defaultMessage: "You do not have permission to subscribe to this channel.",
                    })}
                </p>
                {/* An administrator may change that there. */}
                <Show when={can_administer_channel(state, props.channel)}>
                    <div class="channel-card-actions">
                        <ButtonLink
                            variant="secondary"
                            class="popover-button channel-card-action"
                            href={channel_popover_settings_url(state, props.channel)}
                        >
                            {$t({defaultMessage: "Channel settings"})}
                        </ButtonLink>
                    </div>
                </Show>
            </Match>
        </Switch>
    );
}

export function ChannelCard(
    props: PopoverFrame & {
        channel_id: number;
    },
): JSX.Element {
    const {state} = use_app();
    const channel = createMemo(() => find_channel(state, props.channel_id));
    return (
        <ShownChannel channel={channel()}>
            {(shown_channel) => (
                <Popover
                    anchor={props.anchor}
                    placement={props.placement}
                    label={shown_channel().name}
                    role="dialog"
                    class="channel-card"
                    on_close={props.on_close}
                >
                    <div class="channel-card-content">
                        <div
                            class="channel-card-title"
                            style={{
                                "--color-channel": vivid_channel_color(
                                    subscription_color(state, shown_channel().stream_id),
                                ),
                            }}
                        >
                            <ChannelIcon class="channel-sign" channel={shown_channel()} />
                            <span class="channel-card-name">
                                <span dir="auto">{shown_channel().name}</span>
                                <Show when={shown_channel().is_archived}>
                                    {" "}
                                    <span class="person-label">
                                        {$t({defaultMessage: "Archived"})}
                                    </span>
                                </Show>
                            </span>
                        </div>
                        <ChannelCardDescription channel={shown_channel()} />
                        <Show when={can_see_channel_people(state, shown_channel())}>
                            <ChannelCardPeople channel={shown_channel()} />
                        </Show>
                        <ChannelCardActions channel={shown_channel()} />
                    </div>
                </Popover>
            )}
        </ShownChannel>
    );
}
