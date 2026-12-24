// The rows of a list of channels: links to the channels, under the
// names of their folders.

import type {JSX} from "@solidjs/web";
import {Show, omit} from "solid-js";

import {$t} from "../i18n.ts";
import type {ChannelInfo} from "../state/types.ts";
import {LazyRows, draw_rows_near} from "../views/lazy_rows.tsx";

import type {ChannelListRow} from "./browse_channels.ts";

export type ChannelRowProps = {
    channel: ChannelInfo;
    // For screen readers, as not all rows are drawn.
    "aria-posinset": number;
    "aria-setsize": number;
};

export function ChannelListRows(props: {
    class: string;
    rows: readonly ChannelListRow[];
    channel_count: number;
    // The channel that is open, or was last.
    current_id: number | undefined;
    // The height of a folder's name, as a part of a channel's row.
    folder_height: number;
    ref: (element: HTMLUListElement) => void;
    children: (row: ChannelRowProps) => JSX.Element;
}): JSX.Element {
    return (
        <ul
            ref={props.ref}
            class={props.class}
            data-lazy-scroller=""
            aria-label={$t({defaultMessage: "Channels"})}
        >
            <LazyRows
                each={props.rows}
                row_key={(row) => row.key}
                row_height={(row) => (row.kind === "folder" ? props.folder_height : 1)}
                always_draw={(row) => row.key === props.current_id}
                as="li"
            >
                {(row) => {
                    const channel_row = (): (ChannelListRow & {kind: "channel"}) | undefined => {
                        const current = row();
                        return current.kind === "channel" ? current : undefined;
                    };
                    const folder_row = (): (ChannelListRow & {kind: "folder"}) | undefined => {
                        const current = row();
                        return current.kind === "folder" ? current : undefined;
                    };
                    return (
                        <Show
                            when={channel_row()}
                            fallback={
                                <li class="channel-list-folder">
                                    <h3 dir="auto" class="channel-list-folder-name">
                                        {folder_row()?.folder_name ?? $t({defaultMessage: "Other"})}
                                    </h3>
                                </li>
                            }
                        >
                            {(shown) =>
                                props.children({
                                    get channel() {
                                        return shown().channel;
                                    },
                                    get "aria-posinset"() {
                                        return shown().position;
                                    },
                                    get "aria-setsize"() {
                                        return props.channel_count;
                                    },
                                })
                            }
                        </Show>
                    );
                }}
            </LazyRows>
        </ul>
    );
}

// A channel's <li>, which the functions below look for.
export function ChannelListItem(
    props: ChannelRowProps & {class: JSX.ClassValue; children: JSX.Element},
): JSX.Element {
    return (
        <li {...omit(props, "channel")} data-stream-id={props.channel.stream_id}>
            {props.children}
        </li>
    );
}

// The channel whose row has the focus.
export function focused_channel_id(list: HTMLUListElement | undefined): number | undefined {
    const row = document.activeElement?.closest<HTMLElement>("[data-stream-id]");
    return row === null || row === undefined || list?.contains(row) !== true
        ? undefined
        : Number(row.dataset["streamId"]);
}

export function focus_channel_row(list: HTMLUListElement | undefined, channel_id: number): void {
    const find = (id: number): Element | null | undefined =>
        list?.querySelector(`:scope > [data-stream-id="${CSS.escape(String(id))}"]`);
    // The row may be one that is not drawn yet, after the one that has
    // the focus.
    const from_id = focused_channel_id(list);
    const from = from_id === undefined ? undefined : find(from_id);
    if (list !== undefined && from) {
        draw_rows_near(list, from, list.clientHeight);
    }
    const link = find(channel_id)?.querySelector("a");
    link?.focus({preventScroll: true});
    link?.scrollIntoView?.({block: "nearest"});
}
