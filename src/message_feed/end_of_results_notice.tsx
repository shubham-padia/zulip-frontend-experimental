// The notice above the oldest message of a search, or of the combined
// feed, as the notices of zulip/zulip's message_feed_errors.hbs
// (Apache-2.0): the results leave out messages sent to public
// channels while the user was not subscribed, and a button searches
// those too.

import "./end_of_results_notice.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo} from "solid-js";

import {$t, $t_parts} from "../i18n.ts";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {is_current_user_guest} from "../state/permissions.ts";

import type {BannerPart, EndOfResults} from "./empty_narrow.ts";
import {end_of_results, help_link} from "./empty_narrow.ts";
import {BannerParts} from "./empty_narrow_help.tsx";

function notice_text(kind: EndOfResults["kind"], is_guest: boolean): BannerPart[] {
    if (kind === "combined_feed") {
        return $t_parts<BannerPart>(
            {defaultMessage: "End of messages in your <z-link>combined feed</z-link>."},
            {"z-link": help_link("/help/combined-feed")},
        );
    }
    const link = {"z-link": help_link("/help/search-for-messages#search-shared-history")};
    return is_guest
        ? $t_parts<BannerPart>(
              {
                  defaultMessage:
                      "End of results from <z-link>your message history</z-link>. Include messages in your public channels sent when you weren't subscribed?",
              },
              link,
          )
        : $t_parts<BannerPart>(
              {
                  defaultMessage:
                      "End of results from <z-link>your message history</z-link>. Include messages in public channels sent when you weren't subscribed?",
              },
              link,
          );
}

function action_text(kind: EndOfResults["kind"], is_guest: boolean): string {
    if (kind === "search") {
        return $t({defaultMessage: "Expand search"});
    }
    return is_guest
        ? $t({defaultMessage: "View all messages in your public channels"})
        : $t({defaultMessage: "View all messages in public channels"});
}

export function EndOfResultsNotice(props: {narrow: Narrow}): JSX.Element {
    const {state} = use_app();
    const notice = createMemo(() => end_of_results(props.narrow, state));
    const is_guest = (): boolean => is_current_user_guest(state);
    return (
        <Show when={notice()}>
            {(current) => (
                <div class="end-of-results-notice" role="note">
                    <p class="end-of-results-notice-text">
                        <BannerParts parts={notice_text(current().kind, is_guest())} />
                    </p>
                    <a class="end-of-results-notice-action" href={current().expand_hash}>
                        {action_text(current().kind, is_guest())}
                    </a>
                </div>
            )}
        </Show>
    );
}

// The notice above the oldest message that the organization's plan
// shows, or in place of the messages if it shows none.
export function HistoryLimitNotice(): JSX.Element {
    return (
        <div class="end-of-results-notice" role="note">
            <p class="end-of-results-notice-text">
                <BannerParts
                    parts={$t_parts<BannerPart>(
                        {
                            defaultMessage:
                                "Some older messages are unavailable. <z-link>Upgrade your organization</z-link> to access your full message history.",
                        },
                        {"z-link": help_link("/plans/")},
                    )}
                />
            </p>
        </div>
    );
}
