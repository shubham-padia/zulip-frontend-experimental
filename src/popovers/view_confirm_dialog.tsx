// The dialogs that the left sidebar views' menus open to confirm an
// action, as zulip/zulip's confirm_dialog.ts with the templates
// confirm_mark_all_as_read.hbs, confirm_unstar_all_messages.hbs and
// confirm_delete_all_drafts.hbs (Apache-2.0), in Frosted's dialog
// look. A dialog outlives the menu that opened it, so the popover
// layer holds it.

import "./view_confirm_dialog.css";

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {Match, Show, Switch, createSignal, createUniqueId, onSettled} from "solid-js";

import {compose_drafts} from "../compose/compose_drafts.ts";
import {$t} from "../i18n.ts";
import {use_app} from "../state/app_context.ts";
import type {MarkAllAsReadScope} from "../state/types.ts";

import {ignore_failure} from "./channel_popover.tsx";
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
    if (return_focus?.isConnected === true) {
        return_focus.focus({preventScroll: true});
    }
    return_focus = undefined;
}

function is_scope(value: string): value is MarkAllAsReadScope {
    return value === "muted_topics" || value === "topics_not_followed" || value === "all_messages";
}

function ConfirmDialog(props: {
    title: string;
    submit_label: string;
    danger?: boolean;
    on_submit: () => void;
    children: JSX.Element;
}): JSX.Element {
    const title_id = createUniqueId();
    let dialog: HTMLDialogElement | undefined;
    onSettled(() => {
        dialog?.showModal();
        dialog?.querySelector<HTMLElement>(".view-confirm-submit")?.focus();
        return () => {
            dialog?.close();
        };
    });
    return (
        <dialog
            ref={(element) => {
                dialog = element;
            }}
            class="view-confirm-dialog"
            aria-labelledby={title_id}
            onCancel={(event) => {
                event.preventDefault();
                close_view_confirm();
            }}
            onClick={(event) => {
                // A click on the backdrop closes it, as Zulip's modals.
                if (event.target === event.currentTarget) {
                    close_view_confirm();
                }
            }}
        >
            <form
                class="view-confirm-form"
                onSubmit={(event) => {
                    event.preventDefault();
                    props.on_submit();
                    close_view_confirm();
                }}
            >
                <h2 id={title_id} class="view-confirm-title">
                    {props.title}
                </h2>
                <div class="view-confirm-content">{props.children}</div>
                <div class="view-confirm-buttons">
                    <button
                        type="button"
                        class="view-confirm-button view-confirm-cancel"
                        onClick={close_view_confirm}
                    >
                        {$t({defaultMessage: "Cancel"})}
                    </button>
                    <button
                        type="submit"
                        class={[
                            "view-confirm-button",
                            "view-confirm-submit",
                            {"view-confirm-submit-danger": props.danger === true},
                        ]}
                    >
                        {props.submit_label}
                    </button>
                </div>
            </form>
        </dialog>
    );
}

function MarkAllAsReadDialog(): JSX.Element {
    const {state, actions} = use_app();
    // As the web app, the dialog first offers the topics the user
    // does not follow.
    const [scope, set_scope] = createSignal<MarkAllAsReadScope>("topics_not_followed");
    const count = (): number => mark_all_as_read_counts(state)[scope()];
    return (
        <ConfirmDialog
            title={$t({defaultMessage: "Choose messages to mark as read"})}
            submit_label={$t({defaultMessage: "Confirm"})}
            on_submit={() => {
                void ignore_failure(actions.mark_all_as_read(scope()));
            }}
        >
            <p class="view-confirm-text">
                {$t({
                    defaultMessage:
                        "Which messages do you want to mark as read? This action cannot be undone.",
                })}
            </p>
            <select
                class="view-confirm-select"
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
                {$t(
                    {
                        defaultMessage:
                            "{count, plural, one {# message} other {# messages}} will be marked as read.",
                    },
                    {count: count()},
                )}
            </p>
        </ConfirmDialog>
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
                            <ConfirmDialog
                                title={$t({defaultMessage: "Unstar all messages"})}
                                submit_label={$t({defaultMessage: "Confirm"})}
                                on_submit={() => {
                                    void ignore_failure(actions.unstar_all_messages());
                                }}
                            >
                                <p class="view-confirm-text">
                                    {$t({
                                        defaultMessage:
                                            "Are you sure you want to unstar all starred messages?",
                                    })}{" "}
                                    {$t({defaultMessage: "This action cannot be undone."})}
                                </p>
                            </ConfirmDialog>
                        </Match>
                        <Match when={confirm === "delete_all_drafts"}>
                            <ConfirmDialog
                                title={$t({defaultMessage: "Delete all drafts"})}
                                submit_label={$t({defaultMessage: "Delete"})}
                                danger
                                on_submit={() => {
                                    const drafts = compose_drafts(state);
                                    drafts.delete(Object.keys(drafts.get_all()));
                                }}
                            >
                                <p class="view-confirm-text">
                                    {$t({
                                        defaultMessage:
                                            "Are you sure you want to delete all drafts?",
                                    })}{" "}
                                    {$t({defaultMessage: "This action cannot be undone."})}
                                </p>
                            </ConfirmDialog>
                        </Match>
                    </Switch>
                </Portal>
            )}
        </Show>
    );
}
