// A channel's card, as zulip/zulip's stream_card_popover.ts and
// stream_card_popover.hbs (Apache-2.0): what the channel is about, who
// is in it, and a button to open or join it. It opens from the
// channel's name in a pill or a list.

import "./channel_card.css";
import "../controls/person_label.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo} from "solid-js";

import {vivid_channel_color} from "../channel_color.ts";
import {can_preview_channel, can_toggle_subscription} from "../channels/channel_permissions.ts";
import {channel_url_by_user_setting} from "../channels/channel_url.ts";
import {Button, ButtonLink} from "../controls/button.tsx";
import {create_request} from "../create_request.ts";
import {$t} from "../i18n.ts";
import {ChannelIcon} from "../icons.tsx";
import {RenderedText} from "../rendered_markdown/rendered_text.tsx";
import {use_app} from "../state/app_context.ts";
import {find_channel, is_subscribed, subscription_color} from "../state/channel_info.ts";
import type {ChannelInfo} from "../state/types.ts";
import {use_channel_subscribers} from "../state/use_channel_subscribers.ts";
import {UserPicture} from "../user_picture/user_picture.tsx";

import {can_see_channel_people, channel_card_people} from "./channel_card_people.ts";
import type {PopoverFrame} from "./popover.tsx";
import {Popover} from "./popover.tsx";
import {ShownChannel} from "./shown_channel.tsx";

function ChannelCardPeople(props: {channel: ChannelInfo}): JSX.Element {
    const {state} = use_app();
    use_channel_subscribers(() => [props.channel.stream_id]);
    const people = createMemo(() => channel_card_people(state, props.channel));
    const is_loading = (): boolean =>
        (state.channel_subscribers[props.channel.stream_id]?.status ?? "loading") === "loading";
    return (
        <div class={["channel-card-people", {"is-loading": is_loading()}]}>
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

function ChannelCardActions(props: {channel: ChannelInfo}): JSX.Element {
    const {state, actions} = use_app();
    const request = create_request();
    const subscribed = (): boolean => is_subscribed(state, props.channel.stream_id);
    const can_open = (): boolean => subscribed() || can_preview_channel(state, props.channel);
    const can_join = (): boolean =>
        !state.is_spectator &&
        !subscribed() &&
        !props.channel.is_archived &&
        can_toggle_subscription(state, props.channel);

    function join(): void {
        if (!request.pending()) {
            void request.run(async () => actions.subscribe_to_channel(props.channel.stream_id));
        }
    }

    return (
        <Switch>
            <Match when={can_open() || can_join()}>
                <div class="channel-card-actions">
                    <Show when={can_open()}>
                        <ButtonLink
                            variant={
                                can_join() || props.channel.is_archived ? "secondary" : "primary"
                            }
                            class="popover-button channel-card-action"
                            href={channel_url_by_user_setting(state, props.channel.stream_id)}
                        >
                            {can_join()
                                ? $t({defaultMessage: "Look inside"})
                                : $t({defaultMessage: "Open channel"})}
                        </ButtonLink>
                    </Show>
                    <Show when={can_join()}>
                        {/* Not disabled while it joins, which would take
                            its focus. */}
                        <Button
                            variant="primary"
                            class="popover-button channel-card-action"
                            data-keep-open=""
                            aria-busy={request.pending() ? "true" : undefined}
                            onClick={join}
                        >
                            {$t({defaultMessage: "Join channel"})}
                        </Button>
                    </Show>
                </div>
                <Show when={request.error()}>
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
                            <span dir="auto" class="channel-card-name">
                                {shown_channel().name}
                            </span>
                            <Show when={shown_channel().is_archived}>
                                <span class="person-label">{$t({defaultMessage: "Archived"})}</span>
                            </Show>
                        </div>
                        <Show
                            when={shown_channel().rendered_description !== ""}
                            fallback={
                                <p class="channel-card-description">
                                    {$t({defaultMessage: "No description."})}
                                </p>
                            }
                        >
                            <RenderedText
                                class="channel-card-description"
                                html={shown_channel().rendered_description}
                            />
                        </Show>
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
