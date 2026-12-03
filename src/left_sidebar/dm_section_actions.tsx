// The controls beside the left sidebar's "Direct messages" heading,
// as the web app's left_sidebar.hbs: a link to the feed of all direct
// messages, and a button that starts a new direct message.

import "./dm_section_actions.css";

import type {JSX} from "@solidjs/web";

import type {ComposeRequest} from "../compose/compose_state.ts";
import {compose_controller} from "../compose/compose_state.ts";
import {$t} from "../i18n.ts";
import {AllMessagesIcon, PlusIcon} from "../icons.tsx";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";

// The narrow of all direct messages, is:dm.
export const dm_feed_hash = "#narrow/is/dm";

export function is_dm_feed(narrow: Narrow | undefined): boolean {
    if (narrow?.kind !== "filter" || narrow.terms.length !== 1) {
        return false;
    }
    const [term] = narrow.terms;
    return term?.operator === "is" && term.operand === "dm" && !term.negated;
}

export function DmSectionActions(props: {narrow: Narrow | undefined}): JSX.Element {
    const {state} = use_app();
    const feed_label = (): string => $t({defaultMessage: "Direct message feed"});
    const new_label = (): string => $t({defaultMessage: "Start a new DM"});
    return (
        <span class="dm-section-actions">
            <a
                class="dm-section-action"
                href={dm_feed_hash}
                aria-label={feed_label()}
                data-tooltip={feed_label()}
                data-tooltip-hotkey="Shift P"
                aria-current={is_dm_feed(props.narrow) ? "page" : undefined}
            >
                <AllMessagesIcon class="dm-section-action-icon" />
            </a>
            <button
                type="button"
                class="dm-section-action dm-section-new-dm"
                aria-label={new_label()}
                data-tooltip={new_label()}
                data-tooltip-hotkey="X"
                onClick={() => {
                    const request: ComposeRequest = {
                        kind: "start",
                        options: {
                            message_type: "dm",
                            trigger: "new_direct_message",
                            keep_composebox_empty: true,
                        },
                    };
                    const controller = compose_controller(state);
                    // A view with a compose box, such as Inbox, composes
                    // in place. A view without one, such as Scheduled
                    // messages, composes in the direct message feed.
                    if (controller.request(request)) {
                        return;
                    }
                    if (props.narrow === undefined) {
                        window.location.hash = dm_feed_hash;
                    }
                    controller.request_when_shown(request);
                }}
            >
                <PlusIcon class="dm-section-action-icon" />
            </button>
        </span>
    );
}
