// The channels part of the user profile, as zulip/zulip's
// user_profile.ts and channel_list_item.hbs (Apache-2.0): the user's
// channels, with a filter of a long list, and the controls to change them that the
// current user may use.

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createEffect, createMemo, untrack} from "solid-js";

import {error_text} from "../api/error_text.ts";
import {vivid_channel_color} from "../channel_color.ts";
import {channels_settings_edit_url} from "../channels/channels_route.ts";
import {LoadingIndicator} from "../controls/load_status.tsx";
import {$t} from "../i18n.ts";
import {ChannelIcon} from "../icons.tsx";
import {create_pending_ids} from "../pending_ids.ts";
import {CardButton} from "../popovers/card_button.tsx";
import {RenderedText} from "../rendered_markdown/rendered_text.tsx";
import {use_app} from "../state/app_context.ts";
import type {ChannelInfo, User} from "../state/types.ts";

import {
    AddControl,
    ListHeader,
    NoticeView,
    RemoveButton,
    ShowAllButton,
    create_notice,
    create_shown_rows,
} from "./profile_list_parts.tsx";
import {can_unsubscribe_user, channels_to_subscribe, user_channels} from "./user_profile_data.ts";

export function UserChannelsSection(props: {user: User; on_close: () => void}): JSX.Element {
    const {state, actions} = use_app();
    const user = (): User => props.user;
    const {notice, show} = create_notice();
    const removals = create_pending_ids();
    const is_me = (): boolean => user().user_id === state.current_user_id;

    // The channels of other users are fetched when the profile opens, and
    // again after a new register replaced them.
    createEffect(
        () =>
            !is_me() && state.user_subscriptions[user().user_id] === undefined
                ? user().user_id
                : undefined,
        (user_id) => {
            if (user_id !== undefined) {
                void (async () => {
                    try {
                        // The request takes the state as it is when it starts.
                        await untrack(async () => actions.load_user_subscriptions(user_id));
                    } catch {
                        // The list shows the failure from the store.
                    }
                })();
            }
        },
    );

    const channels = createMemo(() => user_channels(state, user().user_id));
    const loaded = createMemo((): ChannelInfo[] => {
        const current = channels();
        return current.status === "loaded" ? current.channels : [];
    });
    const {filter, set_filter, has_filter, shown, hidden_count, show_all} = create_shown_rows(
        loaded,
        (channel) => channel.name,
    );
    const to_subscribe = createMemo(() => channels_to_subscribe(state, user()));

    // As the web app, a removal that may leave the user, or everyone,
    // without a private channel is for the channel's settings, which
    // ask first.
    function settings_only_reason(channel: ChannelInfo): string | undefined {
        if (!channel.invite_only) {
            return undefined;
        }
        if (is_me()) {
            return $t({
                defaultMessage: "Use channel settings to unsubscribe from private channels.",
            });
        }
        return channel.subscriber_count === 1
            ? $t({
                  defaultMessage:
                      "Use channel settings to unsubscribe the last user from a private channel.",
              })
            : undefined;
    }

    async function unsubscribe(channel: ChannelInfo): Promise<void> {
        if (settings_only_reason(channel) !== undefined) {
            props.on_close();
            window.location.hash = channels_settings_edit_url(channel, "general");
            return;
        }
        show(undefined);
        await removals.run(channel.stream_id, async () => {
            try {
                await (is_me()
                    ? actions.unsubscribe_from_channel(channel.stream_id)
                    : actions.unsubscribe_user(channel.stream_id, user().user_id));
            } catch (error) {
                show({kind: "error", text: error_text(error)});
            }
        });
    }

    async function subscribe(channel_id: number): Promise<boolean> {
        show(undefined);
        try {
            await (is_me()
                ? actions.subscribe_to_channel(channel_id)
                : actions.subscribe_user(channel_id, user().user_id));
            show({kind: "success", text: $t({defaultMessage: "Subscribed successfully!"})});
            return true;
        } catch (error) {
            show({kind: "error", text: error_text(error)});
            return false;
        }
    }

    return (
        <section class="user-profile-section user-profile-channels">
            <ListHeader
                title={$t({defaultMessage: "Channels"})}
                count={channels().status === "loaded" ? loaded().length : undefined}
                filter={has_filter() ? filter() : undefined}
                on_filter={set_filter}
            />
            <NoticeView notice={notice()} />
            <div class="user-profile-card">
                <Switch>
                    <Match when={channels().status === "loading"}>
                        <LoadingIndicator />
                    </Match>
                    <Match when={channels().status === "failed"}>
                        <p class="user-profile-list-empty user-profile-list-error" role="alert">
                            {$t({defaultMessage: "Failed to load subscribed channels."})}
                        </p>
                    </Match>
                    <Match when={shown().length === 0}>
                        <p class="user-profile-list-empty">
                            {filter().trim() === ""
                                ? $t({defaultMessage: "No channel subscriptions."})
                                : $t({defaultMessage: "No matching channels."})}
                        </p>
                    </Match>
                    <Match when={shown().length > 0}>
                        <ul
                            class="user-profile-list"
                            aria-label={$t({defaultMessage: "Subscribed channels"})}
                        >
                            {/* A new object takes a channel's place when the current
                                user joins it, maybe from its card. */}
                            <For each={shown()} keyed={(channel) => channel.stream_id}>
                                {(channel) => (
                                    <li
                                        class="user-profile-row"
                                        data-stream-id={channel().stream_id}
                                    >
                                        <CardButton
                                            class="user-profile-row-link"
                                            card={{
                                                kind: "channel_card",
                                                channel_id: channel().stream_id,
                                            }}
                                        >
                                            <span
                                                class="user-profile-row-icon"
                                                style={{
                                                    "--color-channel": vivid_channel_color(
                                                        state.channels[channel().stream_id]?.color,
                                                    ),
                                                }}
                                            >
                                                <ChannelIcon
                                                    class="channel-sign"
                                                    channel={channel()}
                                                />
                                            </span>
                                            <span class="user-profile-row-text">
                                                <span dir="auto" class="user-profile-row-name">
                                                    {channel().name}
                                                </span>
                                                <Show when={channel().rendered_description !== ""}>
                                                    <RenderedText
                                                        class="user-profile-row-description"
                                                        html={channel().rendered_description}
                                                    />
                                                </Show>
                                            </span>
                                        </CardButton>
                                        <Show when={can_unsubscribe_user(state, user(), channel())}>
                                            <RemoveButton
                                                label={$t({defaultMessage: "Unsubscribe"})}
                                                title={settings_only_reason(channel())}
                                                pending={removals.is_pending(channel().stream_id)}
                                                on_click={() => {
                                                    void unsubscribe(channel());
                                                }}
                                            />
                                        </Show>
                                    </li>
                                )}
                            </For>
                        </ul>
                    </Match>
                </Switch>
                <Show when={hidden_count() > 0}>
                    <ShowAllButton count={hidden_count()} on_click={show_all} />
                </Show>
            </div>
            <Show when={to_subscribe().length > 0}>
                <AddControl
                    heading={$t(
                        {defaultMessage: "Subscribe {full_name} to channels"},
                        {full_name: user().full_name},
                    )}
                    placeholder={$t({defaultMessage: "Select a channel"})}
                    button_label={$t({defaultMessage: "Subscribe"})}
                    options={to_subscribe().map((channel) => ({
                        id: channel.stream_id,
                        name: channel.name,
                    }))}
                    on_add={subscribe}
                />
            </Show>
        </section>
    );
}
