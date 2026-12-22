// The dialogs that the left sidebar views' menus open to confirm an
// action, as zulip/zulip's confirm_dialog.ts with the templates
// confirm_mark_all_as_read.hbs, confirm_unstar_all_messages.hbs and
// confirm_delete_all_drafts.hbs (Apache-2.0), in Frosted's dialog
// look. A dialog outlives the menu that opened it, so the popover
// layer holds it.

import "./view_confirm_dialog.css";

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {Match, Show, Switch, createSignal} from "solid-js";

import {compose_drafts} from "../compose/compose_drafts.ts";
import {report_failure} from "../hotkeys/report_failure.ts";
import {$t} from "../i18n.ts";
import {FormDialog, focus_submit} from "../layout/dialog.tsx";
import {use_app} from "../state/app_context.ts";
import type {MarkAllAsReadScope} from "../state/types.ts";

import {mark_all_as_read_counts} from "./view_popover_data.ts";

export type ViewConfirm = "mark_all_as_read" | "unstar_all" | "delete_all_drafts";

const [confirming, set_confirming] = createSignal<ViewConfirm | undefined>(undefined);
// Where focus goes back to when the dialog closes.
let return_focus: HTMLElement | undefined;

export function open_view_confirm(confirm: ViewConfirm, focus_after?: HTMLElement): void {
    return_focus = focus_after;
    set_confirming(confirm);
}

function close_view_confirm(): void {
    set_confirming(undefined);
}

function is_scope(value: string): value is MarkAllAsReadScope {
    return value === "muted_topics" || value === "topics_not_followed" || value === "all_messages";
}

function MarkAllAsReadDialog(): JSX.Element {
    const {state, actions} = use_app();
    // As the web app, the dialog first offers the topics the user
    // does not follow.
    const [scope, set_scope] = createSignal<MarkAllAsReadScope>("topics_not_followed");
    const count = (): number => mark_all_as_read_counts(state)[scope()];
    return (
        <FormDialog
            class="view-confirm-dialog"
            on_open={focus_submit}
            opener={return_focus}
            on_close={close_view_confirm}
            title={$t({defaultMessage: "Choose messages to mark as read"})}
            submit_label={$t({defaultMessage: "Confirm"})}
            on_submit={() => {
                void report_failure(state, actions.mark_all_as_read(scope()));
            }}
        >
            <p>
                {$t({
                    defaultMessage:
                        "Which messages do you want to mark as read? This action cannot be undone.",
                })}
            </p>
            <select
                class="field-input"
                aria-label={$t({defaultMessage: "Choose messages to mark as read"})}
                value={scope()}
                onChange={(event) => {
                    const value = event.currentTarget.value;
                    if (is_scope(value)) {
                        set_scope(value);
                    }
                }}
            >
                <option value="muted_topics">{$t({defaultMessage: "Muted topics"})}</option>
                <option value="topics_not_followed">
                    {$t({defaultMessage: "Topics you don't follow"})}
                </option>
                <option value="all_messages">{$t({defaultMessage: "All messages"})}</option>
            </select>
            <p class="view-confirm-count" aria-live="polite">
                {state.old_unreads_missing
                    ? $t(
                          {defaultMessage: "{count}+ messages will be marked as read."},
                          {count: count()},
                      )
                    : $t(
                          {
                              defaultMessage:
                                  "{count, plural, one {# message} other {# messages}} will be marked as read.",
                          },
                          {count: count()},
                      )}
            </p>
        </FormDialog>
    );
}

export function ViewConfirmDialog(): JSX.Element {
    const {state, actions} = use_app();
    return (
        <Show when={confirming()} keyed>
            {(confirm) => (
                <Portal>
                    <Switch>
                        <Match when={confirm === "mark_all_as_read"}>
                            <MarkAllAsReadDialog />
                        </Match>
                        <Match when={confirm === "unstar_all"}>
                            <FormDialog
                                class="view-confirm-dialog"
                                on_open={focus_submit}
                                opener={return_focus}
                                on_close={close_view_confirm}
                                title={$t({defaultMessage: "Unstar all messages"})}
                                submit_label={$t({defaultMessage: "Confirm"})}
                                on_submit={() => {
                                    void report_failure(state, actions.unstar_all_messages());
                                }}
                            >
                                <p>
                                    {$t({
                                        defaultMessage:
                                            "Are you sure you want to unstar all starred messages?",
                                    })}{" "}
                                    {$t({defaultMessage: "This action cannot be undone."})}
                                </p>
                            </FormDialog>
                        </Match>
                        <Match when={confirm === "delete_all_drafts"}>
                            <FormDialog
                                class="view-confirm-dialog"
                                on_open={focus_submit}
                                opener={return_focus}
                                on_close={close_view_confirm}
                                title={$t({defaultMessage: "Delete all drafts"})}
                                submit_label={$t({defaultMessage: "Delete"})}
                                submit_variant="danger"
                                on_submit={() => {
                                    const drafts = compose_drafts(state);
                                    drafts.delete(Object.keys(drafts.get_all()));
                                }}
                            >
                                <p>
                                    {$t({
                                        defaultMessage:
                                            "Are you sure you want to delete all drafts?",
                                    })}{" "}
                                    {$t({defaultMessage: "This action cannot be undone."})}
                                </p>
                            </FormDialog>
                        </Match>
                    </Switch>
                </Portal>
            )}
        </Show>
    );
}
