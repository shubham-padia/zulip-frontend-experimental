// Lights up the row of the left sidebar that a new unread message
// belongs to for a few seconds, adapted from zulip/zulip's
// web/src/pm_list.ts and left_sidebar_navigation_area.ts (Apache-2.0).
// Only direct messages and mentions do so.

import {flush, onSettled} from "solid-js";

import {pm_lookup_key_from_user_ids} from "../people.ts";
import {use_app} from "../state/app_context.ts";

// The styles animate an element with this attribute.
const HIGHLIGHT_ATTRIBUTE = "data-new-unread";

function highlight(element: HTMLElement): void {
    function on_animation_end(event: AnimationEvent): void {
        // The count in the row has an animation of its own.
        if (event.animationName !== "new-unread-highlight") {
            return;
        }
        element.removeAttribute(HIGHLIGHT_ATTRIBUTE);
        element.removeEventListener("animationend", on_animation_end);
    }
    if (!element.hasAttribute(HIGHLIGHT_ATTRIBUTE)) {
        element.setAttribute(HIGHLIGHT_ATTRIBUTE, "");
        element.addEventListener("animationend", on_animation_end);
    }
}

export function use_new_unread_highlight(scroller: () => HTMLElement | undefined): void {
    const {state, on_received_messages} = use_app();

    // The row of the conversation, or the section's heading if the row
    // is out of sight. The conversation the user is in does not light
    // up, which would only distract from it.
    function direct_message_target(
        container: HTMLElement,
        conversation_key: string,
    ): HTMLElement | null {
        const item = [...container.querySelectorAll<HTMLElement>(".dm-item")].find(
            (candidate) =>
                candidate.dataset["dmKey"] === conversation_key &&
                candidate.closest("[hidden]") === null,
        );
        if (item === undefined || container.scrollTop > 0) {
            return container.querySelector<HTMLElement>(
                ":scope .dm-section .left-sidebar-section-toggle",
            );
        }
        return item.classList.contains("is-active")
            ? null
            : item.querySelector<HTMLElement>(".dm-row");
    }

    onSettled(() =>
        on_received_messages((message_ids) => {
            // The list shows the new messages' conversations first.
            flush();
            const container = scroller();
            if (container === undefined) {
                return;
            }
            for (const message_id of message_ids) {
                const message = state.messages[message_id];
                if (message === undefined || state.unread_message_ids[message_id] !== true) {
                    continue;
                }
                const targets = [
                    message.type === "private"
                        ? direct_message_target(
                              container,
                              pm_lookup_key_from_user_ids(
                                  message.recipient_ids,
                                  state.current_user_id,
                              ),
                          )
                        : null,
                    state.unread_mention_ids[message_id] === true
                        ? container.querySelector<HTMLElement>(
                              ':scope [data-view="mentions"] > .view-row',
                          )
                        : null,
                ];
                for (const target of targets) {
                    if (target !== null) {
                        highlight(target);
                    }
                }
            }
        }),
    );
}
