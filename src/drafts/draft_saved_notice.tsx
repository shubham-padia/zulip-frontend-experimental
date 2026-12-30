// "Saved as draft", beside the left sidebar's number of drafts, for
// a moment after closing the compose box saves a draft, as
// zulip/zulip's drafts.draft_notify (web/src/drafts.ts, Apache-2.0).

import "./draft_saved_notice.css";

import type {JSX} from "@solidjs/web";
import {Show, createEffect, createSignal, onSettled} from "solid-js";

import {compose_controller} from "../compose/compose_state.ts";
import {$t} from "../i18n.ts";
import {is_page_rtl} from "../layout/page_direction.ts";
import {use_app} from "../state/app_context.ts";

// As Zulip's.
export const draft_saved_notice_ms = 3000;

// The gap between the count and the notice.
const gap_px = 8;

// Half the notice's height, and a little space.
const edge_px = 18;

// The middle of the row, or where the list that it is scrolled out of
// ends.
function notice_top(anchor: Element): number {
    const rect = anchor.getBoundingClientRect();
    const top = rect.top + rect.height / 2;
    const scroller = anchor.closest(".left-sidebar-scroll");
    if (scroller === null) {
        return top;
    }
    const visible = scroller.getBoundingClientRect();
    // The headings that stay at the top cover what is below them.
    const covered_px = Number.parseFloat(getComputedStyle(scroller).scrollPaddingTop) || 0;
    return Math.max(visible.top + covered_px + edge_px, Math.min(top, visible.bottom - edge_px));
}

// The left sidebar's number of drafts, or its Drafts row while there
// is no number yet, or the row that shows it with the less used views.
// Undefined while the sidebar is hidden, or past the edge of the screen,
// as on a phone.
function anchor_element(): Element | undefined {
    const row = document.querySelector(
        ".left-sidebar :is([data-view='drafts'] .view-row, .views-fold-toggle[aria-expanded='false'])",
    );
    if (row === null) {
        return undefined;
    }
    const count = row.querySelector(".unread-count:not(:empty)") ?? row;
    const rect = count.getBoundingClientRect();
    const is_shown =
        getComputedStyle(count).visibility !== "hidden" &&
        rect.width > 0 &&
        rect.height > 0 &&
        rect.right > 0 &&
        rect.left < window.innerWidth;
    return is_shown ? count : undefined;
}

export function DraftSavedNotice(): JSX.Element {
    const {state} = use_app();
    const [position, set_position] = createSignal<
        {edge: "left" | "right"; distance: number; top: number} | undefined
    >(undefined);
    let show_timer: ReturnType<typeof setTimeout> | undefined;
    let hide_timer: ReturnType<typeof setTimeout> | undefined;
    function hide(): void {
        clearTimeout(show_timer);
        clearTimeout(hide_timer);
        set_position(undefined);
    }
    // The notice may lie over the box, which the user is now looking at.
    createEffect(
        () => compose_controller(state).snapshot().open,
        (is_open) => {
            if (is_open) {
                hide();
            }
        },
    );
    onSettled(() => {
        const remove_listener = compose_controller(state).on_saved_as_draft(() => {
            clearTimeout(show_timer);
            // After the count shows the new draft.
            show_timer = setTimeout(() => {
                const anchor = anchor_element();
                if (anchor === undefined) {
                    return;
                }
                const rect = anchor.getBoundingClientRect();
                const top = notice_top(anchor);
                set_position(
                    is_page_rtl()
                        ? {edge: "right", distance: window.innerWidth - rect.left + gap_px, top}
                        : {edge: "left", distance: rect.right + gap_px, top},
                );
                clearTimeout(hide_timer);
                hide_timer = setTimeout(hide, draft_saved_notice_ms);
            }, 0);
        });
        return () => {
            remove_listener();
            clearTimeout(show_timer);
            clearTimeout(hide_timer);
        };
    });
    return (
        <div role="status" aria-live="polite">
            <Show when={position()}>
                {(current) => (
                    <div
                        class="draft-saved-notice"
                        style={{
                            [current().edge]: `${current().distance}px`,
                            top: `${current().top}px`,
                        }}
                    >
                        {$t({defaultMessage: "Saved as draft"})}
                    </div>
                )}
            </Show>
        </div>
    );
}
