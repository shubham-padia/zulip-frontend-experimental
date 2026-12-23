// All the direct message conversations, with a filter of their own, in
// place of the rest of the left sidebar, as zulip/zulip's pm_list.ts
// zoom_in (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {For, Show, onSettled} from "solid-js";

import {move_focus_with_arrow_key} from "../arrow_key_focus.ts";
import {$t} from "../i18n.ts";
import {ArrowLeftIcon, CloseIcon} from "../icons.tsx";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {shared_unread_counts} from "../state/unread_counts.ts";

import {create_dm_filter} from "./dm_filter.ts";
import {DmRow} from "./dm_row.tsx";
import {DmSectionActions, dm_feed_hash} from "./dm_section_actions.tsx";
import "./left_sidebar.css";
import {SidebarFilter} from "./sidebar_filter.tsx";
import {use_stuck_headings} from "./stuck_headings.ts";

export function ZoomedDms(props: {
    narrow: Narrow | undefined;
    filter_input_ref: (element: HTMLInputElement) => void;
    on_back: () => void;
}): JSX.Element {
    const {state} = use_app();
    const {counts} = shared_unread_counts(state);
    const filter = create_dm_filter(() => props.narrow);
    let filter_input: HTMLInputElement | undefined;
    let scroll_element: HTMLDivElement | undefined;
    use_stuck_headings(() => scroll_element);
    onSettled(() => {
        filter_input?.focus();
    });

    const rows = (): HTMLElement[] => [
        ...(scroll_element?.querySelectorAll<HTMLElement>(".dm-row") ?? []),
    ];
    // As in the sidebar's other filters, Tab goes to the row that the
    // arrow keys went to.
    function handle_filter_key(event: KeyboardEvent): boolean {
        if (event.key !== "Tab" || event.shiftKey) {
            return filter.handle_key(event);
        }
        const key = filter.highlighted_key();
        const row = rows().find(
            (candidate) => candidate.closest<HTMLElement>(".dm-item")?.dataset["dmKey"] === key,
        );
        if (key === undefined || row === undefined) {
            return false;
        }
        event.preventDefault();
        row.focus();
        return true;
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
                <SidebarFilter
                    input_ref={(element) => {
                        filter_input = element;
                        props.filter_input_ref(element);
                    }}
                    class="left-sidebar-dm-filter-input"
                    placeholder={$t({defaultMessage: "Filter direct messages"})}
                    label={$t({defaultMessage: "Filter direct messages"})}
                    text={filter.text()}
                    on_input={filter.on_input}
                    on_focus={filter.on_focus}
                    on_blur={filter.on_blur}
                    handle_key={handle_filter_key}
                />
            </div>
            <div
                ref={(element) => {
                    scroll_element = element;
                }}
                class="left-sidebar-scroll left-sidebar-zoomed-scroll"
                onKeyDown={(event) => {
                    move_focus_with_arrow_key(event, {
                        rows: rows(),
                        row_beside: (element) => element.closest<HTMLElement>(".dm-row"),
                    });
                }}
            >
                <ul class="left-sidebar-list">
                    <For each={filter.dm_list().items} keyed={(item) => item.key}>
                        {(item) => (
                            <DmRow
                                item={item()}
                                is_highlighted={item().key === filter.highlighted_key()}
                            />
                        )}
                    </For>
                </ul>
            </div>
        </div>
    );
}
