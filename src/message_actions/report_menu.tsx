// The message actions menu's page to report the message to the
// organization's moderators, in place of zulip/zulip's
// report_message_modal.hbs: the reasons, more details where the server
// needs them, and then what became of the report. A report can't be
// taken back, so a reason is chosen first, and sent when it is chosen
// again.

import "../popovers/popover.css";
import "./report_menu.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createSignal, onCleanup, untrack} from "solid-js";

import {error_text} from "../api/error_text.ts";
import {report_message} from "../api/messages.ts";
import {Button} from "../controls/button.tsx";
import {HelpLink} from "../controls/help_link.tsx";
import {TextArea} from "../controls/text_area.tsx";
import {report_failure} from "../hotkeys/report_failure.ts";
import {$t} from "../i18n.ts";
import type {IconComponent} from "../icons.tsx";
import {
    ArrowLeftIcon,
    CircleCheckIcon,
    CloseIcon,
    EllipsisIcon,
    EyeOffIcon,
    FlagIcon,
    MegaphoneOffIcon,
    ScaleIcon,
    UserXIcon,
} from "../icons.tsx";
import {is_user_muted} from "../muted_users.ts";
import {MuteUserConfirm} from "../popovers/mute_user_confirm.tsx";
import {PopoverMenuItem, PopoverMenuSeparator, focus_first_item} from "../popovers/popover.tsx";
import {use_app} from "../state/app_context.ts";
import type {Message, User} from "../state/types.ts";
import {ROLE_MODERATOR} from "../user_roles.ts";

import type {MessageActions} from "./message_actions.ts";
import type {ReportType} from "./message_report.ts";
import {OTHER_REPORT_TYPE, report_types} from "./message_report.ts";

// The server's limit, in Unicode code points.
const MAX_DESCRIPTION_LENGTH = 1000;

const reason_icons = new Map<string, IconComponent>([
    ["spam", MegaphoneOffIcon],
    ["harassment", UserXIcon],
    ["inappropriate", EyeOffIcon],
    ["norms", ScaleIcon],
    [OTHER_REPORT_TYPE, EllipsisIcon],
]);

function reported_text(reason: ReportType): string {
    return $t({defaultMessage: "Reported as “{reason}”"}, {reason: reason.name});
}

// The messages whose report is on its way, so that a menu opened again
// doesn't send another.
const [sending_ids, set_sending_ids] = createSignal<ReadonlySet<number>>(new Set());

// What the user wrote about a message and has not sent, for when the
// menu closes on a press outside it.
let unsent: {message_id: number; text: string} | undefined;

export function ReportMenu(props: {
    message: Message;
    message_actions: MessageActions;
}): JSX.Element {
    const {state, account, actions} = use_app();
    const [page, set_page] = createSignal<"reasons" | "sent" | "confirm_mute">("reasons");
    const [chosen, set_chosen] = createSignal<ReportType | undefined>(undefined);
    const [description, set_description] = createSignal(
        untrack(() => (unsent?.message_id === props.message.id ? unsent.text : "")),
    );
    const is_sending = (): boolean => sending_ids().has(props.message.id);
    const [error, set_error] = createSignal<string | undefined>(undefined);
    let root: HTMLDivElement | undefined;
    let details: HTMLTextAreaElement | undefined;
    let is_open = true;
    onCleanup(() => {
        is_open = false;
    });

    const needs_details = (): boolean => chosen()?.key === OTHER_REPORT_TYPE;
    // Undefined for the user's own messages.
    const sender = (): User | undefined =>
        props.message.sender_id === state.current_user_id
            ? undefined
            : state.users[props.message.sender_id];

    function write_description(text: string): void {
        set_description(text);
        unsent = {message_id: props.message.id, text};
    }

    function show_page(new_page: "reasons" | "sent" | "confirm_mute"): void {
        set_page(new_page);
        focus_first_item(() => root);
    }

    async function send(reason: ReportType): Promise<void> {
        if (is_sending()) {
            return;
        }
        const {message, message_actions} = props;
        set_sending_ids((ids) => new Set([...ids, message.id]));
        set_error(undefined);
        try {
            await report_message(account, message.id, {
                report_type: reason.key,
                description: reason.key === OTHER_REPORT_TYPE ? description().trim() : "",
            });
            if (reason.key === OTHER_REPORT_TYPE && unsent?.message_id === message.id) {
                unsent = undefined;
            }
            if (is_open) {
                show_page("sent");
            } else {
                message_actions.show_notice(reported_text(reason), "done");
            }
        } catch (error) {
            const text = error_text(error, $t({defaultMessage: "Could not report the message."}));
            if (is_open) {
                set_error(text);
            } else {
                message_actions.show_notice(text, "failed");
            }
        }
        set_sending_ids((ids) => new Set([...ids].filter((id) => id !== message.id)));
    }

    function choose(reason: ReportType, event: MouseEvent): void {
        if (is_sending()) {
            return;
        }
        if (reason.key === chosen()?.key) {
            if (needs_details()) {
                details?.focus();
            } else if (event.detail <= 1) {
                // The second click of a double-click sends nothing.
                void send(reason);
            }
            return;
        }
        set_error(undefined);
        set_chosen(reason);
        if (reason.key === OTHER_REPORT_TYPE) {
            queueMicrotask(() => {
                details?.focus();
            });
        }
    }

    const announcement = (): string => {
        const reason = chosen();
        if (reason === undefined) {
            return "";
        }
        if (page() !== "reasons") {
            return reported_text(reason);
        }
        return needs_details()
            ? ""
            : $t(
                  {defaultMessage: "Choose “{reason}” again to send the report."},
                  {reason: reason.name},
              );
    };

    const sent_detail = (): string => {
        const user = sender();
        // A moderator can read the report, and a muted user's name is
        // hidden.
        return user === undefined ||
            user.role <= ROLE_MODERATOR ||
            is_user_muted(state, user.user_id)
            ? $t({defaultMessage: "The moderators have it."})
            : $t(
                  {defaultMessage: "The moderators have it. {name} isn’t told."},
                  {name: user.full_name},
              );
    };

    return (
        <div
            ref={(element) => {
                root = element;
            }}
            class="report-menu"
            role="group"
            aria-label={$t({defaultMessage: "Report message"})}
            onKeyDown={(event) => {
                // A key held down must not choose a reason, send it and
                // then mute the sender, nor start the details with lines.
                if (
                    event.repeat &&
                    event.key === "Enter" &&
                    (event.target !== details || description() === "")
                ) {
                    event.preventDefault();
                }
            }}
        >
            <div class="visually-hidden" role="status">
                {announcement()}
            </div>
            <Switch>
                <Match when={page() === "reasons"}>
                    <button
                        type="button"
                        class="popover-menu-item report-menu-back"
                        aria-disabled={is_sending() ? "true" : undefined}
                        data-keep-open=""
                        onClick={() => {
                            if (!is_sending()) {
                                props.message_actions.set_menu_view({kind: "items"});
                            }
                        }}
                    >
                        <ArrowLeftIcon class="popover-menu-item-icon" />
                        <span class="visually-hidden">{$t({defaultMessage: "Back"})}</span>
                        <span class="popover-menu-item-label">
                            {$t({defaultMessage: "Report message"})}
                        </span>
                    </button>
                    <PopoverMenuSeparator />
                    <div role="menu" aria-label={$t({defaultMessage: "Report message"})}>
                        <For each={report_types(state)} keyed={(reason) => reason.key}>
                            {(reason) => {
                                const is_chosen = (): boolean => chosen()?.key === reason().key;
                                return (
                                    <button
                                        type="button"
                                        class="popover-menu-item report-menu-reason"
                                        role="menuitemradio"
                                        aria-checked={is_chosen() ? "true" : "false"}
                                        aria-busy={is_chosen() && is_sending() ? "true" : undefined}
                                        data-report-type={reason().key}
                                        data-keep-open=""
                                        onClick={(event) => {
                                            choose(reason(), event);
                                        }}
                                    >
                                        {(reason_icons.get(reason().key) ?? FlagIcon)({
                                            class: "popover-menu-item-icon",
                                        })}
                                        <span dir="auto" class="popover-menu-item-label">
                                            {reason().name}
                                        </span>
                                        <Show when={reason().key !== OTHER_REPORT_TYPE}>
                                            <span class="report-menu-send">
                                                {$t({defaultMessage: "Send"})}
                                            </span>
                                        </Show>
                                    </button>
                                );
                            }}
                        </For>
                    </div>
                    <Show when={needs_details()}>
                        <div class="report-menu-details">
                            <TextArea
                                ref={(element) => {
                                    details = element;
                                }}
                                rows={3}
                                max_rows={8}
                                maxlength={MAX_DESCRIPTION_LENGTH}
                                placeholder={$t({defaultMessage: "Can you provide more details?"})}
                                aria-label={$t({defaultMessage: "Can you provide more details?"})}
                                value={description()}
                                on_input={write_description}
                            />
                            <Button
                                variant="primary"
                                class="report-menu-submit"
                                aria-disabled={description().trim() === "" ? "true" : undefined}
                                aria-busy={is_sending() ? "true" : undefined}
                                data-tooltip={
                                    description().trim() === ""
                                        ? $t({
                                              defaultMessage:
                                                  "Please explain why you are reporting this message.",
                                          })
                                        : undefined
                                }
                                onClick={() => {
                                    const reason = chosen();
                                    if (reason !== undefined && description().trim() !== "") {
                                        void send(reason);
                                    }
                                }}
                            >
                                {$t({defaultMessage: "Send"})}
                            </Button>
                        </div>
                    </Show>
                    <Show when={error()}>
                        {(text) => (
                            <p class="report-menu-error" role="alert">
                                {text()}
                            </p>
                        )}
                    </Show>
                    <p class="report-menu-note">
                        <span dir="auto">
                            <span class="report-menu-note-text">
                                {$t({
                                    defaultMessage:
                                        "It goes privately to the moderators, with your name.",
                                })}
                            </span>
                            <HelpLink url="/help/report-a-message" />
                        </span>
                    </p>
                </Match>
                <Match when={page() === "sent"}>
                    <div class="report-menu-sent">
                        <CircleCheckIcon class="report-menu-sent-icon" />
                        <div>
                            <div class="report-menu-sent-title">
                                <span dir="auto">{announcement()}</span>
                            </div>
                            <div class="report-menu-sent-detail">
                                <span dir="auto">{sent_detail()}</span>
                            </div>
                        </div>
                    </div>
                    <PopoverMenuSeparator />
                    <div role="menu" aria-label={$t({defaultMessage: "Report message"})}>
                        <Show when={!is_user_muted(state, props.message.sender_id) && sender()}>
                            {(user) => (
                                <PopoverMenuItem
                                    icon={UserXIcon}
                                    label={$t(
                                        {defaultMessage: "Mute {name}"},
                                        {name: user().full_name},
                                    )}
                                    keep_open
                                    on_click={() => {
                                        show_page("confirm_mute");
                                    }}
                                />
                            )}
                        </Show>
                        <PopoverMenuItem
                            icon={CloseIcon}
                            label={$t({defaultMessage: "Close"})}
                            on_click={() => {
                                props.message_actions.close_menu();
                            }}
                        />
                    </div>
                </Match>
                <Match when={page() === "confirm_mute" ? sender() : undefined}>
                    {(user) => (
                        <MuteUserConfirm
                            user={user()}
                            on_cancel={() => {
                                show_page("sent");
                            }}
                            on_confirm={() => {
                                const {user_id} = user();
                                props.message_actions.close_menu();
                                void report_failure(state, actions.set_user_muted(user_id, true));
                            }}
                        />
                    )}
                </Match>
            </Switch>
        </div>
    );
}
