// The right sidebar: the user list, with a filter, as zulip/zulip's
// buddy list (web/src/buddy_list.ts, activity_ui.ts and
// web/templates/buddy_list/, Apache-2.0), in the Frosted look.

import type {JSX} from "@solidjs/web";
import {
    For,
    Match,
    Show,
    Switch,
    createEffect,
    createMemo,
    createSignal,
    createUniqueId,
} from "solid-js";

import {$t, intl} from "../i18n.ts";
import {ChevronDownIcon, SearchIcon} from "../icons.tsx";
import type {Narrow} from "../narrow_url.ts";
import {narrow_to_hash} from "../narrow_url.ts";
import {UserCardButton} from "../popovers/user_card_button.tsx";
import {emoji_code_to_text} from "../rendered_markdown/emoji.ts";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {PresenceStatus} from "../state/presence.ts";
import {presence_status} from "../state/presence.ts";

import type {BuddyListData} from "./buddy_data.ts";
import {get_buddy_list_data} from "./buddy_data.ts";
import "./right_sidebar.css";

type SectionKey = keyof BuddyListData["counts"];

// Rows are drawn in chunks as the list scrolls, as the web app's
// buddy_list.fill_screen_with_content does, so that a list of
// thousands of users stays fast.
export const buddy_list_chunk_size = 100;

// As the web app's get_formatted_user_count.
function format_user_count(count: number): string {
    if (count < 1000) {
        return String(count);
    }
    return new Intl.NumberFormat(intl.locale, {notation: "compact"}).format(count);
}

function presence_label(status: PresenceStatus): string {
    const labels: Record<PresenceStatus, string> = {
        active: $t({defaultMessage: "Active now"}),
        idle: $t({defaultMessage: "Idle"}),
        offline: $t({defaultMessage: "Offline"}),
    };
    return labels[status];
}

function StatusEmoji(props: {user_id: number}): JSX.Element {
    const {state} = use_app();
    // Realm emoji need the organization's emoji list for their
    // image, which the client does not keep yet.
    const text = createMemo(() => {
        const emoji = state.user_status_emoji[props.user_id];
        return emoji?.reaction_type === "unicode_emoji"
            ? emoji_code_to_text(emoji.emoji_code)
            : undefined;
    });
    return (
        <Show when={text()}>
            {(emoji) => (
                <span class="buddy-status-emoji" aria-hidden="true">
                    {emoji()}
                </span>
            )}
        </Show>
    );
}

function BuddyRow(props: {user_id: number; dm_user_ids: readonly number[]}): JSX.Element {
    const {state} = use_app();
    const url_context = make_narrow_url_context(state);
    const user = (): NonNullable<(typeof state.users)[number]> => state.users[props.user_id]!;
    const status = createMemo(() => presence_status(state, props.user_id));
    const is_deactivated = (): boolean =>
        !user().is_active && props.dm_user_ids.includes(props.user_id);
    const is_current_user = (): boolean => props.user_id === state.current_user_id;
    const unread_count = (): number =>
        state.unread_direct_message_counts[String(props.user_id)] ?? 0;
    const title = (): string => {
        const status_text = state.user_status_texts[props.user_id];
        const presence = is_deactivated()
            ? $t({defaultMessage: "This user has been deactivated."})
            : presence_label(status());
        return status_text === undefined ? presence : `${status_text}\n${presence}`;
    };
    return (
        <li class="buddy-list-item">
            <a
                class={[
                    "buddy-row",
                    {"buddy-row-offline": status() === "offline" || is_deactivated()},
                ]}
                href={narrow_to_hash({kind: "dm", user_ids: [props.user_id]}, url_context)}
                title={title()}
                data-user-id={props.user_id}
            >
                <span class="buddy-avatar-container">
                    <img
                        class="buddy-avatar"
                        src={user().avatar_url ?? `/avatar/${props.user_id}`}
                        alt=""
                        loading="lazy"
                    />
                    <span
                        class={[
                            "user-circle",
                            is_deactivated()
                                ? "user-circle-deactivated"
                                : `user-circle-${status()}`,
                        ]}
                        aria-hidden="true"
                    />
                </span>
                <span class="buddy-label">
                    <span class="buddy-name">{user().full_name}</span>
                    <Show when={is_current_user()}>
                        {" "}
                        <span class="buddy-name-note">{$t({defaultMessage: "(you)"})}</span>
                    </Show>
                    <Show when={user().is_guest && state.realm.realm_enable_guest_user_indicator}>
                        {" "}
                        <span class="buddy-name-note">{$t({defaultMessage: "(guest)"})}</span>
                    </Show>
                    <StatusEmoji user_id={props.user_id} />
                    <span class="buddy-presence-label">
                        {is_deactivated()
                            ? $t({defaultMessage: "Deactivated"})
                            : presence_label(status())}
                    </span>
                </span>
                <Show when={unread_count() > 0}>
                    <span class="buddy-unread-count">{unread_count()}</span>
                </Show>
            </a>
            <UserCardButton user_id={props.user_id} />
        </li>
    );
}

function BuddySection(props: {
    // Undefined for the one section of a view without sections.
    header: {title: string; count: number; collapsed: boolean; on_toggle: () => void} | undefined;
    user_ids: number[];
    empty_message: string | undefined;
    dm_user_ids: readonly number[];
}): JSX.Element {
    const list_id = createUniqueId();
    return (
        <section class="buddy-list-section">
            <Show when={props.header}>
                {(header) => (
                    <h2 class="buddy-list-section-header">
                        <button
                            type="button"
                            class="buddy-list-section-toggle"
                            aria-expanded={header().collapsed ? "false" : "true"}
                            aria-controls={list_id}
                            onClick={() => {
                                header().on_toggle();
                            }}
                        >
                            <ChevronDownIcon class="buddy-list-section-chevron" />
                            <span class="buddy-list-section-title">
                                {$t(
                                    {defaultMessage: "{section} ({count})"},
                                    {
                                        section: header().title,
                                        count: format_user_count(header().count),
                                    },
                                )}
                            </span>
                        </button>
                    </h2>
                )}
            </Show>
            <Show when={props.header?.collapsed !== true}>
                <ul id={list_id} class="buddy-list-users">
                    <For each={props.user_ids}>
                        {(user_id) => (
                            <BuddyRow user_id={user_id} dm_user_ids={props.dm_user_ids} />
                        )}
                    </For>
                </ul>
                <Show when={props.user_ids.length === 0 ? props.empty_message : undefined}>
                    {(message) => <p class="buddy-list-empty">{message()}</p>}
                </Show>
            </Show>
        </section>
    );
}

export function RightSidebar(props: {
    narrow: Narrow | undefined;
    filter_input_ref?: (element: HTMLInputElement) => void;
}): JSX.Element {
    const {state, actions} = use_app();
    const [filter_text, set_filter_text] = createSignal("");
    const [collapsed, set_collapsed] = createSignal<Record<SectionKey, boolean>>({
        participants: false,
        users_matching_view: false,
        // As in the web app, the others start collapsed in views
        // with sections.
        others: true,
    });
    const [render_limit, set_render_limit] = createSignal(buddy_list_chunk_size);
    let scroll_container: HTMLDivElement | undefined;

    const channel_id = createMemo(() =>
        props.narrow?.kind === "channel" || props.narrow?.kind === "topic"
            ? props.narrow.channel_id
            : undefined,
    );
    // The list waits for the channel's subscribers, so that users
    // do not jump between sections as they load. If they fail to
    // load, the list shows everyone as others.
    const subscribers_status = createMemo(() => {
        const id = channel_id();
        return id === undefined ? "loaded" : (state.channel_subscribers[id]?.status ?? "loading");
    });
    createEffect(
        () => (subscribers_status() === "loading" ? channel_id() : undefined),
        (id) => {
            if (id !== undefined) {
                void (async () => {
                    try {
                        await actions.load_channel_subscribers(id);
                    } catch {
                        // The list shows everyone, unsplit.
                    }
                })();
            }
        },
    );

    const data = createMemo(() => get_buddy_list_data(state, props.narrow, filter_text()));
    const is_searching = (): boolean => filter_text().trim() !== "";
    const dm_user_ids = createMemo(() =>
        props.narrow?.kind === "dm" ? props.narrow.user_ids : [],
    );

    // A new view or search starts again with the first chunk.
    createEffect(
        () => [props.narrow, filter_text()],
        () => {
            set_render_limit(buddy_list_chunk_size);
            if (scroll_container !== undefined) {
                scroll_container.scrollTop = 0;
            }
        },
        {defer: true},
    );

    const is_collapsed = (key: SectionKey): boolean =>
        !is_searching() && !data().hide_headers && collapsed()[key];

    // The rows to draw in each section: the first render_limit
    // users of the expanded sections, in order.
    const shown = createMemo((): Record<SectionKey, number[]> => {
        let remaining = render_limit();
        const take = (key: SectionKey): number[] => {
            if (is_collapsed(key)) {
                return [];
            }
            const ids = data()[key].slice(0, remaining);
            remaining -= ids.length;
            return ids;
        };
        return {
            participants: take("participants"),
            users_matching_view: take("users_matching_view"),
            others: take("others"),
        };
    });

    function render_more_if_needed(list: HTMLElement): void {
        const {scrollTop, scrollHeight, clientHeight} = list;
        if (scrollHeight - scrollTop - clientHeight <= clientHeight) {
            set_render_limit((limit) => limit + buddy_list_chunk_size);
        }
    }

    const toggle = (key: SectionKey): void => {
        set_collapsed((previous) => ({...previous, [key]: !previous[key]}));
    };

    const matching_view_empty_message = (): string | undefined => {
        if (is_searching()) {
            return $t({defaultMessage: "No matching users."});
        }
        if (!data().is_channel_view) {
            return undefined;
        }
        return data().counts.participants > 0
            ? $t({defaultMessage: "No other subscribers."})
            : $t({defaultMessage: "No subscribers."});
    };
    const search_empty_message = (): string | undefined =>
        is_searching() ? $t({defaultMessage: "No matching users."}) : undefined;

    return (
        <div class="right-sidebar">
            <div class="right-sidebar-top">
                <label class="user-filter">
                    <SearchIcon class="user-filter-icon" />
                    <input
                        ref={(element) => {
                            props.filter_input_ref?.(element);
                        }}
                        class="user-filter-input"
                        type="search"
                        placeholder={$t({defaultMessage: "Filter users"})}
                        aria-label={$t({defaultMessage: "Filter users"})}
                        autocomplete="off"
                        value={filter_text()}
                        onInput={(event) => {
                            set_filter_text(event.currentTarget.value);
                        }}
                        onKeyDown={(event) => {
                            // Escape clears the filter first, as in the
                            // web app; with no filter it closes the
                            // sidebar overlay.
                            if (event.key === "Escape" && filter_text() !== "") {
                                event.stopPropagation();
                                set_filter_text("");
                            }
                        }}
                    />
                </label>
            </div>
            <div
                ref={(element) => {
                    scroll_container = element;
                }}
                class="buddy-list"
                onScroll={(event) => {
                    render_more_if_needed(event.currentTarget);
                }}
            >
                <Switch>
                    <Match when={subscribers_status() === "loading"}>
                        <p class="buddy-list-loading">{$t({defaultMessage: "Loading…"})}</p>
                    </Match>
                    <Match when={data().hide_headers}>
                        <BuddySection
                            header={undefined}
                            user_ids={shown().others}
                            empty_message={search_empty_message()}
                            dm_user_ids={dm_user_ids()}
                        />
                    </Match>
                    <Match when={true}>
                        <Show when={data().counts.participants > 0}>
                            <BuddySection
                                header={{
                                    title: $t({defaultMessage: "This conversation"}),
                                    count: data().counts.participants,
                                    collapsed: is_collapsed("participants"),
                                    on_toggle() {
                                        toggle("participants");
                                    },
                                }}
                                user_ids={shown().participants}
                                empty_message={search_empty_message()}
                                dm_user_ids={dm_user_ids()}
                            />
                        </Show>
                        <BuddySection
                            header={{
                                title: data().is_channel_view
                                    ? $t({defaultMessage: "This channel"})
                                    : $t({defaultMessage: "This conversation"}),
                                count: data().counts.users_matching_view,
                                collapsed: is_collapsed("users_matching_view"),
                                on_toggle() {
                                    toggle("users_matching_view");
                                },
                            }}
                            user_ids={shown().users_matching_view}
                            empty_message={matching_view_empty_message()}
                            dm_user_ids={dm_user_ids()}
                        />
                        <Show when={data().counts.others > 0}>
                            <BuddySection
                                header={{
                                    title: $t({defaultMessage: "Others"}),
                                    count: data().counts.others,
                                    collapsed: is_collapsed("others"),
                                    on_toggle() {
                                        toggle("others");
                                    },
                                }}
                                user_ids={shown().others}
                                empty_message={search_empty_message()}
                                dm_user_ids={dm_user_ids()}
                            />
                        </Show>
                    </Match>
                </Switch>
            </div>
        </div>
    );
}
