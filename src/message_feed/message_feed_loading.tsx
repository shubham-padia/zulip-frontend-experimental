// What the feed shows until its first messages arrive: the shape of
// some messages, where the messages will be.

import "../views/loading_placeholder.css";
import "./message_feed_loading.css";

import type {JSX} from "@solidjs/web";
import {For} from "solid-js";

import {$t} from "../i18n.ts";

// The width of each line of text, as a share of the row's.
const MESSAGES: readonly (readonly string[])[] = [
    ["92%", "64%"],
    ["48%"],
    ["86%", "95%", "37%"],
    ["71%"],
    ["90%", "55%"],
];

export function MessageFeedLoading(): JSX.Element {
    return (
        <div class="message-feed-loading loading-placeholder">
            <span class="visually-hidden" role="status">
                {$t({defaultMessage: "Loading…"})}
            </span>
            <For each={MESSAGES}>
                {(lines) => (
                    <div
                        class="message-feed-loading-message loading-placeholder-item"
                        aria-hidden="true"
                    >
                        <span class="message-feed-loading-avatar" />
                        <span class="message-feed-loading-lines">
                            <span class="loading-placeholder-line message-feed-loading-sender" />
                            <For each={lines}>
                                {(width) => (
                                    <span
                                        class="message-feed-loading-line loading-placeholder-line"
                                        style={{width}}
                                    />
                                )}
                            </For>
                        </span>
                    </div>
                )}
            </For>
        </div>
    );
}
