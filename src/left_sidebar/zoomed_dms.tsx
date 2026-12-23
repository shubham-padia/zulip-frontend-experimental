// All the direct message conversations, with a filter of their own, in
// place of the rest of the left sidebar, as zulip/zulip's pm_list.ts
// zoom_in (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, onSettled} from "solid-js";

import {$t} from "../i18n.ts";
import {ArrowLeftIcon, CloseIcon, SearchIcon} from "../icons.tsx";
import type {Narrow} from "../narrow_url.ts";
import {open_narrow} from "../routing/open_view.ts";
import {use_app} from "../state/app_context.ts";
import {shared_unread_counts} from "../state/unread_counts.ts";

import {active_conversation_key, get_dm_list} from "./dm_list_data.ts";
import {DmRow} from "./dm_row.tsx";
import {DmSectionActions, dm_feed_hash} from "./dm_section_actions.tsx";
import {FilterClearButton} from "./filter_clear_button.tsx";
import "./left_sidebar.css";

export function ZoomedDms(props: {narrow: Narrow | undefined; on_back: () => void}): JSX.Element {
    const {state} = use_app();
    const {counts} = shared_unread_counts(state);
    const [filter_text, set_filter_text] = createSignal("");
    const active_dm_key = createMemo(() => active_conversation_key(props.narrow, state));
    const dm_list = createMemo(() =>
        get_dm_list(state, {
            active_key: active_dm_key(),
            show_all: true,
            search_term: filter_text().trim(),
        }),
    );
    let filter_input: HTMLInputElement | undefined;
    onSettled(() => {
        filter_input?.focus();
    });

    // The zoomed list's cursor, as Zulip's ListCursor, which the
    // arrow keys move while the filter has focus. It starts on the
    // first row, and shows once the user types or moves it. key is
    // undefined for the first row, and a row that the list loses
    // gives way to the first.
    const [cursor, set_cursor] = createSignal<{
        active: boolean;
        key: string | undefined;
        visible: boolean;
    }>({active: false, key: undefined, visible: false});
    const cursor_key = createMemo((): string | undefined => {
        const current = cursor();
        if (!current.active) {
            return undefined;
        }
        const items = dm_list().items;
        return items.some((item) => item.key === current.key) ? current.key : items[0]?.key;
    });
    const highlighted_key = (): string | undefined => (cursor().visible ? cursor_key() : undefined);
    function reset_cursor(filter: string): void {
        set_cursor({active: true, key: undefined, visible: filter !== ""});
    }
    function move_cursor(step: 1 | -1): void {
        const key = cursor_key();
        if (key === undefined) {
            return;
        }
        if (!cursor().visible) {
            set_cursor({active: true, key, visible: true});
            return;
        }
        const items = dm_list().items;
        const index = items.findIndex((item) => item.key === key) + step;
        const next = items[Math.max(0, Math.min(items.length - 1, index))];
        set_cursor({active: true, key: next?.key, visible: true});
    }

    return (
        <div class="left-sidebar-zoomed">
            <button
                type="button"
                class="left-sidebar-zoom-back"
                onClick={() => {
                    props.on_back();
                }}
            >
                <ArrowLeftIcon class="left-sidebar-zoom-back-icon" />
                <span class="left-sidebar-zoom-back-label">{$t({defaultMessage: "Back"})}</span>
                <CloseIcon class="left-sidebar-zoom-back-icon" />
            </button>
            <h2 class="left-sidebar-zoomed-header">
                <a class="left-sidebar-zoomed-title" href={dm_feed_hash}>
                    {$t({defaultMessage: "All direct messages"})}
                </a>
                <Show when={counts().direct_messages > 0}>
                    <span class="left-sidebar-section-count">{counts().direct_messages}</span>
                </Show>
                <DmSectionActions narrow={props.narrow} />
            </h2>
            <div class="left-sidebar-top left-sidebar-zoomed-top">
                <label class="left-sidebar-filter">
                    <SearchIcon class="left-sidebar-filter-icon" />
                    <input
                        ref={(element) => {
                            filter_input = element;
                        }}
                        type="text"
                        class="left-sidebar-filter-input left-sidebar-dm-filter-input"
                        placeholder={$t({defaultMessage: "Filter direct messages"})}
                        aria-label={$t({defaultMessage: "Filter direct messages"})}
                        autocomplete="off"
                        value={filter_text()}
                        onFocus={(event) => {
                            reset_cursor(event.currentTarget.value);
                        }}
                        onBlur={() => {
                            set_cursor({active: false, key: undefined, visible: false});
                        }}
                        onInput={(event) => {
                            set_filter_text(event.currentTarget.value);
                            reset_cursor(event.currentTarget.value);
                        }}
                        onKeyDown={(event) => {
                            switch (event.key) {
                                case "ArrowDown":
                                case "ArrowUp":
                                    event.preventDefault();
                                    move_cursor(event.key === "ArrowDown" ? 1 : -1);
                                    return;
                                case "Enter": {
                                    const item = dm_list().items.find(
                                        (dm) => dm.key === cursor_key(),
                                    );
                                    if (item !== undefined) {
                                        event.preventDefault();
                                        open_narrow(state, {
                                            kind: "dm",
                                            user_ids: item.user_ids,
                                        });
                                    }
                                    return;
                                }
                                case "Escape":
                                    // As in Zulip, Esc clears the
                                    // filter and leaves it.
                                    event.preventDefault();
                                    event.stopPropagation();
                                    set_filter_text("");
                                    event.currentTarget.blur();
                            }
                        }}
                    />
                    <Show when={filter_text() !== ""}>
                        <FilterClearButton
                            on_clear={() => {
                                set_filter_text("");
                                filter_input?.focus();
                                reset_cursor("");
                            }}
                        />
                    </Show>
                </label>
            </div>
            <div class="left-sidebar-scroll left-sidebar-zoomed-scroll">
                <ul class="left-sidebar-list">
                    <For each={dm_list().items} keyed={(item) => item.key}>
                        {(item) => (
                            <DmRow
                                item={item()}
                                is_highlighted={item().key === highlighted_key()}
                            />
                        )}
                    </For>
                </ul>
            </div>
        </div>
    );
}
