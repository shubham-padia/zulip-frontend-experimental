// What came of subscribing others to a channel, as zulip/zulip's
// stream_subscription_request_result.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {For, Match, Switch} from "solid-js";

import {$t, intl} from "../i18n.ts";
import {SettingsBanner} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";

export type AddSubscribersResult =
    | {
          kind: "added";
          subscribed: number[];
          already_subscribed: number[];
          // The deactivated users of a group or channel.
          ignored: number[];
      }
    | {kind: "failed"; message: string};

export function AddSubscribersResultBanner(props: {result: AddSubscribersResult}): JSX.Element {
    const {state} = use_app();
    const names = (user_ids: number[]): string =>
        intl.formatList(
            user_ids.map(
                (user_id) =>
                    state.users[user_id]?.full_name ?? $t({defaultMessage: "Unknown user"}),
            ),
        );

    // The users are named only when they are few.
    const added_text = ({
        subscribed,
        already_subscribed,
        ignored,
    }: Extract<AddSubscribersResult, {kind: "added"}>): string[] => {
        if (subscribed.length + ignored.length === 0) {
            return [$t({defaultMessage: "All users were already subscribed."})];
        }
        const by_name = subscribed.length + already_subscribed.length + ignored.length <= 5;
        const lines: string[] = [];
        if (subscribed.length > 0) {
            lines.push(
                by_name
                    ? $t({defaultMessage: "Subscribed: {names}."}, {names: names(subscribed)})
                    : $t(
                          {
                              defaultMessage:
                                  "Subscribed: {count, plural, one {# user.} other {# users.}}",
                          },
                          {count: subscribed.length},
                      ),
            );
        }
        if (already_subscribed.length > 0) {
            lines.push(
                by_name
                    ? $t(
                          {defaultMessage: "Already subscribed: {names}."},
                          {names: names(already_subscribed)},
                      )
                    : $t(
                          {
                              defaultMessage:
                                  "Already subscribed: {count, plural, one {# user.} other {# users.}}",
                          },
                          {count: already_subscribed.length},
                      ),
            );
        }
        if (ignored.length > 0) {
            lines.push(
                by_name
                    ? $t(
                          {defaultMessage: "Ignored deactivated users: {names}."},
                          {names: names(ignored)},
                      )
                    : $t(
                          {
                              defaultMessage:
                                  "Ignored deactivated: {count, plural, one {# user.} other {# users.}}",
                          },
                          {count: ignored.length},
                      ),
            );
        }
        return lines;
    };

    return (
        <Switch>
            <Match when={props.result.kind === "failed" && props.result}>
                {(failed) => <SettingsBanner variant="danger">{failed().message}</SettingsBanner>}
            </Match>
            <Match when={props.result.kind === "added" && props.result}>
                {(added) => (
                    <SettingsBanner variant="success">
                        <For each={added_text(added())}>{(line) => <p>{line}</p>}</For>
                    </SettingsBanner>
                )}
            </Match>
        </Switch>
    );
}
