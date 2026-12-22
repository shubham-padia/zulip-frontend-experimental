// The compose box's link to the drafts, with the number of drafts to
// the box's recipient, as zulip/zulip's compose-drafts-button and
// drafts.update_compose_draft_count (Apache-2.0).

import "./compose_drafts_link.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {compose_drafts} from "../compose/compose_drafts.ts";
import {compose_controller} from "../compose/compose_state.ts";
import {$t} from "../i18n.ts";
import {use_app} from "../state/app_context.ts";
import {can_use_empty_topic} from "../state/topics_policy.ts";

import {compose_draft_count, drafts_hash} from "./drafts_data.ts";

// As Zulip, which shows at most this.
const max_shown_count = 99;

export function ComposeDraftsLink(): JSX.Element {
    const {state} = use_app();
    const drafts = compose_drafts(state);
    const compose = compose_controller(state);
    const count = (): number =>
        compose_draft_count(drafts.watch_all(), compose.snapshot(), (channel_id) =>
            can_use_empty_topic(state, state.channels[channel_id]),
        );
    return (
        <div class="compose-side">
            <a
                class="compose-drafts-link"
                href={drafts_hash}
                data-tooltip={$t({defaultMessage: "View drafts"})}
                data-tooltip-note={
                    count() > 0
                        ? $t(
                              {
                                  defaultMessage:
                                      "{count, plural, one {# draft} other {# drafts}} for this conversation",
                              },
                              {count: count()},
                          )
                        : undefined
                }
                data-tooltip-hotkey="D"
            >
                <Show when={count() > 0} fallback={$t({defaultMessage: "Drafts"})}>
                    {$t(
                        {defaultMessage: "Drafts ({count})"},
                        {count: count() > max_shown_count ? `${max_shown_count}+` : count()},
                    )}
                </Show>
            </a>
        </div>
    );
}
