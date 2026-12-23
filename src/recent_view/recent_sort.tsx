// The headers of Recent conversations' columns, which sort its rows.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../i18n.ts";

import type {RecentViewSort} from "./recent_view_data.ts";

type SortProps = {
    column: RecentViewSort["column"];
    sort: RecentViewSort;
    on_toggle: (column: RecentViewSort["column"]) => void;
};

function sort_label(column: RecentViewSort["column"]): string {
    switch (column) {
        case "channel":
            return $t({defaultMessage: "Channel"});
        case "conversation":
            return $t({defaultMessage: "Conversation"});
        case "unread":
            return $t({defaultMessage: "Sort by unread message count"});
    }
    return $t({defaultMessage: "Time"});
}

export function SortButton(props: SortProps): JSX.Element {
    const active = (): boolean => props.sort.column === props.column;
    const arrow = (): JSX.Element => (
        <span class="recent-sort-arrow" aria-hidden="true">
            {active() && !props.sort.descending ? "↑" : "↓"}
        </span>
    );
    // The unread sort is an arrow alone, with its name as a
    // tooltip, as in the web app.
    return (
        <Show
            when={props.column === "unread"}
            fallback={
                <button
                    type="button"
                    class={["recent-sort-button", {"recent-sort-button-active": active()}]}
                    onClick={() => {
                        props.on_toggle(props.column);
                    }}
                >
                    {sort_label(props.column)}
                    {arrow()}
                </button>
            }
        >
            <button
                type="button"
                class={[
                    "recent-sort-button",
                    "recent-unread-sort-button",
                    {"recent-sort-button-active": active()},
                ]}
                aria-label={sort_label("unread")}
                data-tooltip={sort_label("unread")}
                onClick={() => {
                    props.on_toggle("unread");
                }}
            >
                {arrow()}
            </button>
        </Show>
    );
}

export function SortHeader(props: SortProps & {children?: JSX.Element}): JSX.Element {
    const active = (): boolean =>
        props.sort.column === props.column ||
        (props.column === "conversation" && props.sort.column === "unread");
    return (
        <div
            class={["recent-cell", `recent-cell-${props.column}`]}
            role="columnheader"
            aria-sort={active() ? (props.sort.descending ? "descending" : "ascending") : undefined}
        >
            <SortButton column={props.column} sort={props.sort} on_toggle={props.on_toggle} />
            {props.children}
        </div>
    );
}
