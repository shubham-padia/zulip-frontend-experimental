// The Channels and User groups tabs of the user profile, as
// zulip/zulip's user_profile.ts, channel_list_item.hbs,
// user_group_list_item.hbs and user_profile_subscribe_widget.hbs
// (Apache-2.0): the user's channels and groups, with a filter, and
// the controls to change them that the current user may use.

import "../controls/field.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createEffect, createMemo, createSignal} from "solid-js";

import {error_text} from "../api/error_text.ts";
import {vivid_channel_color} from "../channel_color.ts";
import {channel_settings_hash} from "../channels/channels_route.ts";
import {Button} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {ChannelIcon, CloseIcon, SearchIcon} from "../icons.tsx";
import {CardButton} from "../popovers/card_button.tsx";
import {use_app} from "../state/app_context.ts";
import type {ChannelInfo, User} from "../state/types.ts";

import {
    can_unsubscribe_user,
    channels_to_subscribe,
    groups_to_join,
    user_channels,
    user_group_rows,
} from "./user_profile_data.ts";

// How long a success message shows, as the web app's banners.
const SUCCESS_MS = 1200;

type Notice = {kind: "success" | "error"; text: string};

// The tab's message after a change: a success that goes away, or an
// error that stays until the next change.
function create_notice(): {
    notice: () => Notice | undefined;
    show: (notice: Notice | undefined) => void;
} {
    const [notice, set_notice] = createSignal<Notice>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    return {
        notice,
        show(next) {
            clearTimeout(timer);
            set_notice(next);
            if (next?.kind === "success") {
                timer = setTimeout(() => {
                    set_notice(undefined);
                }, SUCCESS_MS);
            }
        },
    };
}

function NoticeView(props: {notice: Notice | undefined}): JSX.Element {
    return (
        <Show when={props.notice}>
            {(notice) => (
                <p
                    class={["user-profile-notice", `user-profile-notice-${notice().kind}`]}
                    role={notice().kind === "error" ? "alert" : "status"}
                >
                    {notice().text}
                </p>
            )}
        </Show>
    );
}

function ListFilter(props: {value: string; on_input: (value: string) => void}): JSX.Element {
    return (
        <div class="user-profile-filter">
            <SearchIcon class="user-profile-filter-icon" />
            <input
                type="text"
                class="field-input user-profile-filter-input"
                placeholder={$t({defaultMessage: "Filter"})}
                aria-label={$t({defaultMessage: "Filter"})}
                autocomplete="off"
                value={props.value}
                onInput={(event) => {
                    props.on_input(event.currentTarget.value);
                }}
            />
            <Show when={props.value !== ""}>
                <button
                    type="button"
                    class="user-profile-filter-clear"
                    aria-label={$t({defaultMessage: "Clear filter"})}
                    onClick={() => {
                        props.on_input("");
                    }}
                >
                    <CloseIcon class="user-profile-filter-clear-icon" />
                </button>
            </Show>
        </div>
    );
}

function matches(name: string, filter: string): boolean {
    return name.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase());
}

// A picker and a button, to add the user to one of the options.
function AddControl(props: {
    heading: string;
    placeholder: string;
    button_label: string;
    options: {id: number; name: string}[];
    // Resolves to whether the user was added.
    on_add: (id: number) => Promise<boolean>;
}): JSX.Element {
    const [chosen, set_chosen] = createSignal<number>();
    const [pending, set_pending] = createSignal(false);
    // A choice that is no longer offered, such as a channel the user
    // was subscribed to meanwhile, is dropped.
    createEffect(
        () => props.options.some((option) => option.id === chosen()),
        (offered) => {
            if (!offered) {
                set_chosen(undefined);
            }
        },
    );
    return (
        <section class="user-profile-add">
            <h3 class="user-profile-add-heading">{props.heading}</h3>
            <div class="user-profile-add-row">
                <select
                    class="field-input user-profile-add-select"
                    aria-label={props.placeholder}
                    value={chosen() === undefined ? "" : String(chosen())}
                    onChange={(event) => {
                        const value = event.currentTarget.value;
                        set_chosen(value === "" ? undefined : Number(value));
                    }}
                >
                    <option value="">{props.placeholder}</option>
                    <For each={props.options}>
                        {(option) => <option value={String(option.id)}>{option.name}</option>}
                    </For>
                </select>
                <Button
                    variant="primary"
                    disabled={chosen() === undefined || pending()}
                    aria-busy={pending() ? "true" : undefined}
                    onClick={() => {
                        const id = chosen();
                        if (id === undefined) {
                            return;
                        }
                        set_pending(true);
                        void (async () => {
                            try {
                                if (await props.on_add(id)) {
                                    set_chosen(undefined);
                                }
                            } finally {
                                set_pending(false);
                            }
                        })();
                    }}
                >
                    {props.button_label}
                </Button>
            </div>
        </section>
    );
}

function RemoveButton(props: {
    label: string;
    title?: string | undefined;
    disabled?: boolean;
    pending: boolean;
    on_click: () => void;
}): JSX.Element {
    return (
        <span class="user-profile-row-remove-wrapper" data-tooltip={props.title}>
            <button
                type="button"
                class="user-profile-row-remove"
                aria-label={props.label}
                data-tooltip={props.title === undefined ? props.label : undefined}
                disabled={props.disabled === true || props.pending}
                aria-busy={props.pending ? "true" : undefined}
                onClick={() => {
                    props.on_click();
                }}
            >
                <CloseIcon class="user-profile-row-remove-icon" />
            </button>
        </span>
    );
}

export function UserChannelsTab(props: {user: User; on_close: () => void}): JSX.Element {
    const {state, actions} = use_app();
    const user = (): User => props.user;
    const [filter, set_filter] = createSignal("");
    const {notice, show} = create_notice();
    const [pending, set_pending] = createSignal<ReadonlySet<number>>(new Set());
    const is_me = (): boolean => user().user_id === state.current_user_id;

    // The channels of other users are fetched when the tab opens, and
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
                        await actions.load_user_subscriptions(user_id);
                    } catch {
                        // The tab shows the failure from the store.
                    }
                })();
            }
        },
    );

    const channels = createMemo(() => user_channels(state, user().user_id));
    const shown = createMemo((): ChannelInfo[] => {
        const current = channels();
        return current.status === "loaded"
            ? current.channels.filter((channel) => matches(channel.name, filter()))
            : [];
    });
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
            window.location.hash = channel_settings_hash(channel, "general");
            return;
        }
        show(undefined);
        set_pending((current) => new Set([...current, channel.stream_id]));
        try {
            await (is_me()
                ? actions.unsubscribe_from_channel(channel.stream_id)
                : actions.unsubscribe_user(channel.stream_id, user().user_id));
        } catch (error) {
            show({kind: "error", text: error_text(error)});
        } finally {
            set_pending(
                (current) => new Set([...current].filter((id) => id !== channel.stream_id)),
            );
        }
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
        <div class="user-profile-list-tab">
            <NoticeView notice={notice()} />
            <section class="user-profile-list-section">
                <div class="user-profile-list-header">
                    <h3 class="user-profile-list-heading">
                        {$t({defaultMessage: "Subscribed channels"})}
                    </h3>
                    <ListFilter value={filter()} on_input={set_filter} />
                </div>
                <Switch>
                    <Match when={channels().status === "loading"}>
                        <p class="user-profile-list-empty" role="status">
                            {$t({defaultMessage: "Loading…"})}
                        </p>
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
                            <For each={shown()}>
                                {(channel) => (
                                    <li class="user-profile-row" data-stream-id={channel.stream_id}>
                                        <CardButton
                                            class="user-profile-row-link"
                                            card={{
                                                kind: "channel_card",
                                                channel_id: channel.stream_id,
                                            }}
                                        >
                                            <span
                                                class="user-profile-row-icon"
                                                style={{
                                                    color: vivid_channel_color(
                                                        state.channels[channel.stream_id]?.color,
                                                    ),
                                                }}
                                            >
                                                <ChannelIcon
                                                    class="user-profile-channel-icon"
                                                    channel={channel}
                                                />
                                            </span>
                                            <span dir="auto" class="user-profile-row-name">
                                                {channel.name}
                                            </span>
                                        </CardButton>
                                        <Show when={can_unsubscribe_user(state, user(), channel)}>
                                            <RemoveButton
                                                label={$t({defaultMessage: "Unsubscribe"})}
                                                title={settings_only_reason(channel)}
                                                pending={pending().has(channel.stream_id)}
                                                on_click={() => {
                                                    void unsubscribe(channel);
                                                }}
                                            />
                                        </Show>
                                    </li>
                                )}
                            </For>
                        </ul>
                    </Match>
                </Switch>
            </section>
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
        </div>
    );
}

export function UserGroupsTab(props: {user: User}): JSX.Element {
    const {state, actions} = use_app();
    const user = (): User => props.user;
    const [filter, set_filter] = createSignal("");
    const {notice, show} = create_notice();
    const [pending, set_pending] = createSignal<ReadonlySet<number>>(new Set());
    const is_me = (): boolean => user().user_id === state.current_user_id;
    const rows = createMemo(() => user_group_rows(state, user()));
    const shown = createMemo(() => rows().filter((row) => matches(row.group.name, filter())));
    const to_join = createMemo(() => groups_to_join(state, user()));

    async function remove(group_id: number): Promise<void> {
        show(undefined);
        set_pending((current) => new Set([...current, group_id]));
        try {
            await actions.set_user_group_member(group_id, user().user_id, false);
        } catch (error) {
            show({kind: "error", text: error_text(error)});
        } finally {
            set_pending((current) => new Set([...current].filter((id) => id !== group_id)));
        }
    }

    async function add(group_id: number): Promise<boolean> {
        show(undefined);
        const group_name = state.user_groups[group_id]?.name ?? "";
        try {
            await actions.set_user_group_member(group_id, user().user_id, true);
            show({kind: "success", text: $t({defaultMessage: "Added successfully!"})});
            return true;
        } catch (error) {
            show({
                kind: "error",
                text: is_me()
                    ? $t(
                          {defaultMessage: "Error joining {group_name}: {error}"},
                          {group_name, error: error_text(error)},
                      )
                    : $t(
                          {defaultMessage: "Error adding user to {group_name}: {error}"},
                          {group_name, error: error_text(error)},
                      ),
            });
            return false;
        }
    }

    function subgroup_title(name: string, subgroups: string[]): string {
        const subgroups_name = subgroups.join(", ");
        return is_me()
            ? $t(
                  {
                      defaultMessage:
                          "You are a member of {name} because you are a member of a subgroup ({subgroups_name}).",
                  },
                  {name, subgroups_name},
              )
            : $t(
                  {
                      defaultMessage:
                          "This user is a member of {name} because they are a member of a subgroup ({subgroups_name}).",
                  },
                  {name, subgroups_name},
              );
    }

    return (
        <div class="user-profile-list-tab">
            <NoticeView notice={notice()} />
            <section class="user-profile-list-section">
                <div class="user-profile-list-header">
                    <h3 class="user-profile-list-heading">
                        {$t({defaultMessage: "Group membership"})}
                    </h3>
                    <ListFilter value={filter()} on_input={set_filter} />
                </div>
                <Show
                    when={shown().length > 0}
                    fallback={
                        <p class="user-profile-list-empty">
                            {filter().trim() === ""
                                ? $t({defaultMessage: "Not a member of any groups."})
                                : $t({defaultMessage: "No matching user groups"})}
                        </p>
                    }
                >
                    <ul
                        class="user-profile-list"
                        aria-label={$t({defaultMessage: "Group membership"})}
                    >
                        <For each={shown()}>
                            {(row) => (
                                <li class="user-profile-row" data-group-id={row.group.id}>
                                    <CardButton
                                        class="user-profile-row-link"
                                        card={{kind: "user_group", group_id: row.group.id}}
                                    >
                                        <span dir="auto" class="user-profile-row-name">
                                            {row.group.name}
                                        </span>
                                    </CardButton>
                                    <Show when={row.can_remove}>
                                        <RemoveButton
                                            label={$t({defaultMessage: "Remove"})}
                                            title={
                                                row.is_direct_member
                                                    ? undefined
                                                    : subgroup_title(
                                                          row.group.name,
                                                          row.via_subgroups,
                                                      )
                                            }
                                            disabled={!row.is_direct_member}
                                            pending={pending().has(row.group.id)}
                                            on_click={() => {
                                                void remove(row.group.id);
                                            }}
                                        />
                                    </Show>
                                </li>
                            )}
                        </For>
                    </ul>
                </Show>
            </section>
            <Show when={to_join().length > 0}>
                <AddControl
                    heading={$t(
                        {defaultMessage: "Add {full_name} to groups"},
                        {full_name: user().full_name},
                    )}
                    placeholder={$t({defaultMessage: "Select a group"})}
                    button_label={$t({defaultMessage: "Add"})}
                    options={to_join().map((group) => ({id: group.id, name: group.name}))}
                    on_add={add}
                />
            </Show>
        </div>
    );
}
