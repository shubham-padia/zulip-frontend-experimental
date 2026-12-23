// What Recent conversations shows until its first conversations
// arrive: the shape of some rows, where the rows will be.

import "../views/loading_placeholder.css";
import "./recent_loading.css";

import type {JSX} from "@solidjs/web";
import {For} from "solid-js";

// The width of each conversation's name, as a share of its column's.
const NAME_WIDTHS: readonly string[] = ["46%", "62%", "38%", "54%", "70%", "42%", "58%"];

export function RecentLoading(): JSX.Element {
    return (
        <div class="recent-table loading-placeholder" aria-hidden="true">
            <For each={NAME_WIDTHS}>
                {(width) => (
                    <div class="recent-loading-row recent-grid loading-placeholder-item">
                        <span class="recent-cell-channel loading-placeholder-line" />
                        <span class="loading-placeholder-line" style={{width}} />
                        <span class="recent-cell-participants" />
                        <span class="recent-loading-time loading-placeholder-line" />
                    </div>
                )}
            </For>
        </div>
    );
}
