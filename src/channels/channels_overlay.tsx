// The Channels overlay, at "#channels/...": every channel the user
// can see, to browse, subscribe to and leave, as the web app's
// stream_settings_ui.ts. It opens over the current view, which stays
// behind it, and closing it goes back to that view.

import "../rendered_markdown/rendered_markdown.css";
import "./channels_overlay.css";

import type {JSX} from "@solidjs/web";
import {
    For,
    Show,
    createEffect,
    createMemo,
    createSignal,
    createUniqueId,
    onSettled,
} from "solid-js";

import {ApiError} from "../api/client.ts";
import {vivid_channel_color} from "../channel_color.ts";
import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {$t, intl} from "../i18n.ts";
import {ChannelIcon, CloseIcon, PlusIcon, UsersIcon} from "../icons.tsx";
import {narrow_to_hash} from "../narrow_url.ts";
import {postprocess_content} from "../rendered_markdown/postprocess_content.ts";
import {
    content_show_guest_indicator,
    content_user_group,
} from "../rendered_markdown/rendered_content.tsx";
import {create_location_hash} from "../routing/narrow_route.ts";
import {use_app} from "../state/app_context.ts";
import {get_channel_info} from "../state/channel_info.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {ChannelInfo} from "../state/types.ts";

import {browse_channels} from "./browse_channels.ts";
import {can_create_channels, can_toggle_subscription} from "./channel_permissions.ts";
import type {ChannelsRoute, ChannelsTab, FolderFilter} from "./channels_route.ts";
import {
    channels_tab_hash,
    clear_folder_filter_request,
    folder_filter_request,
    new_channel_hash,
    parse_channels_hash,
} from "./channels_route.ts";
import {CreateChannelForm} from "./create_channel_form.tsx";

function error_text(error: unknown): string {
    // The server's message is already in the user's language.
    return error instanceof ApiError
        ? error.message
        : $t({defaultMessage: "Could not reach the Zulip server."});
}

// A channel's server-rendered description, through the same
// post-processing as message content.
function ChannelDescription(props: {rendered_description: string}): JSX.Element {
    const {state} = use_app();
    const element = createMemo(() => {
        const {fragment} = postprocess_content(props.rendered_description, {
            current_user_id: state.current_user_id,
            is_stream_wildcard_mentioned: false,
            is_topic_wildcard_mentioned: false,
            user_full_name: (user_id) => state.users[user_id]?.full_name,
            show_guest_indicator: (user_id) => content_show_guest_indicator(user_id, state),
            user_group: (group_id) => content_user_group(group_id, state),
            channel_name: (channel_id) => get_channel_info(state, channel_id)?.name,
            channel_color: (channel_id) => vivid_channel_color(state.channels[channel_id]?.color),
            empty_topic_display_name: state.realm.realm_empty_topic_display_name,
            twenty_four_hour_time: state.user_settings.twenty_four_hour_time,
            emoji_as_text: state.user_settings.emojiset === "text",
        });
        const description = document.createElement("div");
        description.className = "channels-overlay-row-description rendered-markdown";
        description.append(fragment);
        return description;
    });
    return <>{element()}</>;
}

function ChannelRow(props: {
    channel: ChannelInfo;
    is_subscribed: boolean;
    is_pending: boolean;
    is_highlighted: boolean;
    on_toggle: () => void;
}): JSX.Element {
    const {state} = use_app();
    const can_toggle = (): boolean => can_toggle_subscription(state, props.channel);
    const subscriber_count = (): number => props.channel.subscriber_count ?? 0;
    let link: HTMLAnchorElement | undefined;
    // A link to the channel's settings shows its row.
    onSettled(() => {
        if (props.is_highlighted) {
            link?.focus();
        }
    });
    const url = (): string =>
        narrow_to_hash(
            {kind: "channel", channel_id: props.channel.stream_id},
            make_narrow_url_context(state),
        );
    return (
        <li
            class={["channels-overlay-row", {"is-highlighted": props.is_highlighted}]}
            data-stream-id={props.channel.stream_id}
        >
            <a
                ref={(element) => {
                    link = element;
                }}
                class="channels-overlay-row-link"
                href={url()}
            >
                <span
                    class="channels-overlay-row-icon"
                    style={{
                        color: vivid_channel_color(state.channels[props.channel.stream_id]?.color),
                    }}
                >
                    <ChannelIcon class="channels-overlay-icon" channel={props.channel} />
                </span>
                <span class="channels-overlay-row-text">
                    <span class="channels-overlay-row-name">{props.channel.name}</span>
                    <Show when={props.channel.rendered_description !== ""}>
                        <ChannelDescription
                            rendered_description={props.channel.rendered_description}
                        />
                    </Show>
                </span>
                <Show when={props.channel.subscriber_count !== undefined}>
                    <span
                        class="channels-overlay-row-count"
                        title={$t({defaultMessage: "Subscriber count"})}
                    >
                        <UsersIcon class="channels-overlay-count-icon" />
                        <span aria-hidden="true">{intl.formatNumber(subscriber_count())}</span>
                        <span class="channels-overlay-visually-hidden">
                            {$t(
                                {
                                    defaultMessage:
                                        "{count, plural, one {# subscriber} other {# subscribers}}",
                                },
                                {count: subscriber_count()},
                            )}
                        </span>
                    </span>
                </Show>
            </a>
            <button
                type="button"
                class={[
                    "channels-overlay-subscribe",
                    {"channels-overlay-subscribe-active": !props.is_subscribed},
                ]}
                disabled={props.is_pending || !can_toggle()}
                aria-busy={props.is_pending ? "true" : undefined}
                title={
                    can_toggle()
                        ? undefined
                        : $t({
                              defaultMessage:
                                  "You do not have permission to subscribe to this channel.",
                          })
                }
                onClick={() => {
                    props.on_toggle();
                }}
            >
                {props.is_subscribed
                    ? $t({defaultMessage: "Unsubscribe"})
                    : $t({defaultMessage: "Subscribe"})}
            </button>
        </li>
    );
}

function ChannelsTabs(props: {tab: ChannelsTab}): JSX.Element {
    const {state} = use_app();
    // As in the web app, guests see only their own channels.
    const is_guest = (): boolean => state.users[state.current_user_id]?.is_guest === true;
    const tabs = (): {tab: ChannelsTab; label: string}[] => [
        {tab: "subscribed", label: $t({defaultMessage: "Subscribed"})},
        {tab: "available", label: $t({defaultMessage: "Available"})},
        {tab: "all", label: $t({defaultMessage: "All"})},
    ];
    return (
        <nav class="channels-overlay-tabs" aria-label={$t({defaultMessage: "Channel lists"})}>
            <For each={tabs()}>
                {(item) => (
                    <Show
                        when={item.tab === "subscribed" || !is_guest()}
                        fallback={
                            <span
                                class="channels-overlay-tab channels-overlay-tab-disabled"
                                aria-disabled="true"
                            >
                                {item.label}
                            </span>
                        }
                    >
                        <a
                            class="channels-overlay-tab"
                            href={channels_tab_hash(item.tab)}
                            aria-current={item.tab === props.tab ? "page" : undefined}
                        >
                            {item.label}
                        </a>
                    </Show>
                )}
            </For>
        </nav>
    );
}

function ChannelList(props: {route: ChannelsRoute}): JSX.Element {
    const {state, actions} = use_app();
    const highlighted_id = (): number | undefined =>
        props.route.kind === "channel" ? props.route.channel_id : undefined;
    // A link to a channel's settings shows it among the subscribed
    // channels, or among all channels, as the web app does.
    const tab = createMemo((): ChannelsTab => {
        const route = props.route;
        if (route.kind === "list") {
            return route.tab;
        }
        // The web app shows the form only to users who may create
        // channels, and the subscribed channels to the rest.
        if (route.kind === "new") {
            return "subscribed";
        }
        return state.channels[route.channel_id] === undefined ? "all" : "subscribed";
    });
    const [filter, set_filter] = createSignal("");
    // As the web app, the list opens on all folders, or on the
    // folder that a channel folder's menu asks for.
    const [folder, set_folder] = createSignal<FolderFilter>("any");
    createEffect(folder_filter_request, (request) => {
        if (request !== undefined) {
            set_folder(request.folder);
            clear_folder_filter_request();
        }
    });
    const folders = createMemo(() =>
        Object.values(state.channel_folders)
            .filter((each) => !each.is_archived)
            .toSorted((a, b) => a.order - b.order),
    );
    let filter_input: HTMLInputElement | undefined;
    onSettled(() => {
        if (highlighted_id() === undefined) {
            filter_input?.focus();
        }
    });
    // Channels the user subscribed to or left here stay in the list
    // until the tab changes, so that rows do not move under the
    // pointer.
    const [toggled_ids, set_toggled_ids] = createSignal<ReadonlySet<number>>(new Set());
    createEffect(tab, () => {
        set_toggled_ids(new Set<number>());
    });
    const channels = createMemo(() =>
        browse_channels(state, {
            tab: tab(),
            filter: filter(),
            folder: folder(),
            always_show: toggled_ids(),
        }),
    );

    // What the user asked for, by channel id, until the server's
    // subscription event makes the store agree.
    const [pending, set_pending] = createSignal<Readonly<Record<number, boolean>>>({});
    const [error, set_error] = createSignal<string>();
    const is_subscribed = (channel_id: number): boolean => state.channels[channel_id] !== undefined;
    createEffect(
        () =>
            Object.entries(pending())
                .filter(
                    ([channel_id, subscribe]) => is_subscribed(Number(channel_id)) === subscribe,
                )
                .map(([channel_id]) => Number(channel_id)),
        (settled_ids) => {
            if (settled_ids.length > 0) {
                set_pending((current) => {
                    const next = {...current};
                    for (const channel_id of settled_ids) {
                        Reflect.deleteProperty(next, channel_id);
                    }
                    return next;
                });
            }
        },
    );

    async function toggle(channel: ChannelInfo): Promise<void> {
        const channel_id = channel.stream_id;
        const subscribe = !is_subscribed(channel_id);
        set_error(undefined);
        set_pending((current) => ({...current, [channel_id]: subscribe}));
        set_toggled_ids((current) => new Set([...current, channel_id]));
        try {
            await (subscribe
                ? actions.subscribe_to_channel(channel_id)
                : actions.unsubscribe_from_channel(channel_id));
        } catch (request_error) {
            set_pending((current) => {
                const next = {...current};
                Reflect.deleteProperty(next, channel_id);
                return next;
            });
            set_error(
                subscribe
                    ? $t(
                          {defaultMessage: "Could not subscribe to {channel}: {error}"},
                          {channel: channel.name, error: error_text(request_error)},
                      )
                    : $t(
                          {defaultMessage: "Could not unsubscribe from {channel}: {error}"},
                          {channel: channel.name, error: error_text(request_error)},
                      ),
            );
        }
    }

    const empty_message = (): string => {
        if (filter().trim() !== "") {
            return $t({defaultMessage: "No channels match your filter."});
        }
        if (tab() === "subscribed") {
            return $t({defaultMessage: "You are not subscribed to any channels."});
        }
        if (tab() === "available") {
            return $t({defaultMessage: "No channels to show."});
        }
        return $t({defaultMessage: "There are no channels you can view in this organization."});
    };

    return (
        <>
            <div class="channels-overlay-toolbar">
                <ChannelsTabs tab={tab()} />
                <input
                    type="search"
                    class="channels-overlay-filter"
                    placeholder={$t({defaultMessage: "Filter channels"})}
                    aria-label={$t({defaultMessage: "Filter channels"})}
                    autocomplete="off"
                    ref={(element) => {
                        filter_input = element;
                    }}
                    onInput={(event) => {
                        set_filter(event.currentTarget.value);
                    }}
                />
                <Show when={folders().length > 0}>
                    <select
                        class="channels-overlay-folder-filter"
                        aria-label={$t({defaultMessage: "Filter by folder"})}
                        onChange={(event) => {
                            const value = event.currentTarget.value;
                            set_folder(
                                value === "any" || value === "uncategorized"
                                    ? value
                                    : Number(value),
                            );
                        }}
                    >
                        <option value="any" selected={folder() === "any"}>
                            {$t({defaultMessage: "Any folder"})}
                        </option>
                        <option value="uncategorized" selected={folder() === "uncategorized"}>
                            {$t({defaultMessage: "Uncategorized"})}
                        </option>
                        <For each={folders()}>
                            {(each) => (
                                <option value={String(each.id)} selected={folder() === each.id}>
                                    {each.name}
                                </option>
                            )}
                        </For>
                    </select>
                </Show>
            </div>
            <Show when={error()}>
                {(message) => (
                    <p class="channels-overlay-error" role="alert">
                        {message()}
                    </p>
                )}
            </Show>
            <Show
                when={channels().length > 0}
                fallback={
                    <div class="channels-overlay-empty">
                        <p class="channels-overlay-empty-message">{empty_message()}</p>
                        <Show when={filter().trim() === "" && tab() !== "all"}>
                            <a class="channels-overlay-empty-link" href={channels_tab_hash("all")}>
                                {$t({defaultMessage: "View all channels"})}
                            </a>
                        </Show>
                    </div>
                }
            >
                <ul class="channels-overlay-list" aria-label={$t({defaultMessage: "Channels"})}>
                    <For each={channels()}>
                        {(channel) => (
                            <ChannelRow
                                channel={channel}
                                is_subscribed={
                                    pending()[channel.stream_id] ?? is_subscribed(channel.stream_id)
                                }
                                is_pending={pending()[channel.stream_id] !== undefined}
                                is_highlighted={channel.stream_id === highlighted_id()}
                                on_toggle={() => {
                                    void toggle(channel);
                                }}
                            />
                        )}
                    </For>
                </ul>
            </Show>
        </>
    );
}

function ChannelsDialog(props: {route: ChannelsRoute; on_close: () => void}): JSX.Element {
    const {state} = use_app();
    const title_id = createUniqueId();
    const can_create = (): boolean => can_create_channels(state);
    const is_creating = (): boolean => props.route.kind === "new" && can_create();
    let dialog: HTMLDialogElement | undefined;
    // Esc closes the overlay, even from its filter or form, before the
    // compose box or a sidebar under it sees the key.
    use_hotkeys({
        keys: ["Escape"],
        priority: hotkey_priority.overlay,
        while_typing: true,
        overlay: () => dialog,
        run() {
            props.on_close();
            return true;
        },
    });
    onSettled(() => {
        const element = dialog!;
        const opener = document.activeElement;
        try {
            element.showModal();
        } catch {
            // Without showModal, as in the unit tests' DOM, it opens
            // in place.
            element.open = true;
        }
        return () => {
            if (opener instanceof HTMLElement && opener.isConnected) {
                opener.focus();
            }
        };
    });
    return (
        <dialog
            ref={(element) => {
                dialog = element;
            }}
            class="channels-overlay"
            aria-labelledby={title_id}
            onCancel={(event) => {
                event.preventDefault();
                props.on_close();
            }}
            onClick={(event) => {
                // The panel fills the dialog, so a click on the dialog
                // itself is on the backdrop.
                if (event.target === event.currentTarget) {
                    props.on_close();
                }
            }}
        >
            <div class="channels-overlay-panel">
                <header class="channels-overlay-header">
                    <h2 id={title_id} class="channels-overlay-title">
                        {is_creating()
                            ? $t({defaultMessage: "Create channel"})
                            : $t({defaultMessage: "Channels"})}
                    </h2>
                    <Show when={can_create() && !is_creating()}>
                        <a class="channels-overlay-create" href={new_channel_hash}>
                            <PlusIcon class="channels-overlay-create-icon" />
                            {$t({defaultMessage: "Create channel"})}
                        </a>
                    </Show>
                    <button
                        type="button"
                        class="channels-overlay-close"
                        aria-label={$t({defaultMessage: "Close"})}
                        onClick={() => {
                            props.on_close();
                        }}
                    >
                        <CloseIcon class="channels-overlay-close-icon" />
                    </button>
                </header>
                <Show when={is_creating()} fallback={<ChannelList route={props.route} />}>
                    <CreateChannelForm />
                </Show>
            </div>
        </dialog>
    );
}

// Shows the overlay while the location is one of its URLs. It is
// always mounted, to remember the view behind the overlay.
export function ChannelsOverlay(): JSX.Element {
    const hash = create_location_hash();
    const route = createMemo(() => parse_channels_hash(hash()), {
        equals: (a, b) => JSON.stringify(a) === JSON.stringify(b),
    });
    const view_hash = createMemo<string>((previous = "") =>
        route() === undefined ? hash() : previous,
    );
    return (
        <Show when={route()}>
            {(current) => (
                <ChannelsDialog
                    route={current()}
                    on_close={() => {
                        // As the web app's exit_overlay, back to the
                        // view the overlay opened over.
                        window.location.hash = view_hash() === "" ? "#feed" : view_hash();
                    }}
                />
            )}
        </Show>
    );
}
