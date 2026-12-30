// The items of the message actions menu, as zulip/zulip's
// get_actions_popover_content_context in web/src/popover_menus_data.ts
// (Apache-2.0).

import {untrack} from "solid-js";

import {paste_context} from "../compose/compose_paste.ts";
import {$t} from "../i18n.ts";
import type {IconComponent} from "../icons.tsx";
import {
    AlarmClockIcon,
    CollapseIcon,
    EditLineIcon,
    ExpandIcon,
    EyeIcon,
    EyeOffIcon,
    FlagIcon,
    ForwardIcon,
    HistoryIcon,
    LinkIcon,
    MarkAsUnreadIcon,
    MoveIcon,
    QuoteIcon,
    SmilePlusIcon,
    SourceIcon,
    TrashIcon,
} from "../icons.tsx";
import {edit_history_access, view_history_label} from "../message_edit_history/edit_history.ts";
import {open_edit_history} from "../message_edit_history/edit_history_overlay.ts";
import type {MessageCondense} from "../message_feed/condense.ts";
import {reminders_supported} from "../reminders/reminders_data.ts";
import {
    can_delete_message,
    can_mark_as_unread,
    can_move_message,
    is_content_editable,
    is_in_archived_channel,
} from "../state/message_permissions.ts";
import type {AppState, Message} from "../state/types.ts";

import type {MessageActions} from "./message_actions.ts";
import {shows_readers} from "./message_actions.ts";
import {first_control, hides_first_control} from "./message_controls.tsx";
import {can_report_messages} from "./message_report.ts";
import type {QuoteMenuTarget} from "./quote_selection.ts";
import {get_quote_menu_selection, selected_quote_target} from "./quote_selection.ts";

export type MenuItem = {
    key: string;
    label: string;
    hotkey: string | undefined;
    icon: IconComponent;
    danger?: boolean;
    // Shows another page of the menu.
    keep_open?: boolean;
    run: () => void;
};

// The items say what they act on.
function get_quote_menu_labels(kind: QuoteMenuTarget["kind"]): {quote: string; forward: string} {
    switch (kind) {
        case "message":
            return {
                quote: $t({defaultMessage: "Quote message"}),
                forward: $t({defaultMessage: "Forward message"}),
            };
        case "selection":
            return {
                quote: $t({defaultMessage: "Quote selection"}),
                forward: $t({defaultMessage: "Forward selection"}),
            };
        // "selected_messages"
        default:
            return {
                quote: $t({defaultMessage: "Quote selected messages"}),
                forward: $t({defaultMessage: "Forward selected messages"}),
            };
    }
}

// The menu's items, in groups, as Zulip's message actions popover
// offers them to the user.
export function menu_items(
    message: Message,
    state: AppState,
    message_actions: MessageActions,
    condense: MessageCondense,
): MenuItem[][] {
    const id = message.id;
    const editable = is_content_editable(state, message);
    // The items act on the selection as it was when the menu opened.
    const quote = get_quote_menu_selection(id, selected_quote_target(paste_context(state)));
    const labels = get_quote_menu_labels(quote.kind);
    // As the web app, a spectator's menu has only what they can do.
    const has_account = !state.is_spectator;
    const reply: MenuItem[] = [];
    if (has_account) {
        reply.push(
            {
                key: "quote",
                label: labels.quote,
                hotkey: quote.hotkeys_agree ? ">" : undefined,
                icon: QuoteIcon,
                run() {
                    message_actions.quote(quote.target);
                },
            },
            {
                key: "forward",
                label: labels.forward,
                hotkey: quote.hotkeys_agree ? "<" : undefined,
                icon: ForwardIcon,
                run() {
                    message_actions.forward(quote.target);
                },
            },
        );
    }
    const groups: MenuItem[][] = [reply];

    const change: MenuItem[] = [];
    if (editable) {
        change.push({
            key: "edit",
            label: $t({defaultMessage: "Edit message"}),
            hotkey: "E",
            icon: EditLineIcon,
            run() {
                message_actions.close_menu();
                message_actions.start_edit(id);
            },
        });
    }
    if (can_move_message(state, message)) {
        change.push({
            key: "move",
            label: $t({defaultMessage: "Move messages"}),
            hotkey: "M",
            icon: MoveIcon,
            run() {
                message_actions.start_move(id);
            },
        });
    }
    if (can_delete_message(state, message)) {
        change.push({
            key: "delete",
            label: $t({defaultMessage: "Delete message"}),
            hotkey: undefined,
            icon: TrashIcon,
            danger: true,
            keep_open: true,
            run() {
                message_actions.set_menu_view({kind: "confirm_delete"});
            },
        });
    }
    if (has_account && can_report_messages(state)) {
        change.push({
            key: "report",
            label: $t({defaultMessage: "Report message"}),
            hotkey: undefined,
            icon: FlagIcon,
            keep_open: true,
            run() {
                message_actions.set_menu_view({kind: "report"});
            },
        });
    }
    groups.push(change);

    // Without the pill's reaction button, the menu offers it, except
    // in archived channels.
    if (
        has_account &&
        !message.is_me_message &&
        !is_in_archived_channel(state, message) &&
        (first_control(message, state) !== "react" || hides_first_control())
    ) {
        groups.push([
            {
                key: "react",
                label: $t({defaultMessage: "Add emoji reaction"}),
                hotkey: ":",
                icon: SmilePlusIcon,
                run() {
                    message_actions.toggle_reaction_picker(id);
                },
            },
        ]);
    }

    const view: MenuItem[] = [];
    if (has_account && can_mark_as_unread(state, message)) {
        view.push({
            key: "unread",
            label: $t({defaultMessage: "Mark as unread from here"}),
            hotkey: "Shift U",
            icon: MarkAsUnreadIcon,
            run() {
                message_actions.mark_as_unread(id);
            },
        });
    }
    if (has_account && reminders_supported(state)) {
        view.push({
            key: "remind",
            label: $t({defaultMessage: "Remind me about this"}),
            hotkey: undefined,
            icon: AlarmClockIcon,
            keep_open: true,
            run() {
                message_actions.set_menu_view({kind: "remind"});
            },
        });
    }
    if (has_account && message_actions.can_toggle_link_previews(message)) {
        view.push({
            key: "link_previews",
            label: message.hide_link_previews
                ? $t({defaultMessage: "Show link previews"})
                : $t({defaultMessage: "Hide link previews"}),
            hotkey: "Shift L",
            icon: message.hide_link_previews ? EyeIcon : EyeOffIcon,
            run() {
                message_actions.toggle_hide_link_previews(id);
            },
        });
    }
    // As Zulip's popover_menus_data, a collapsed or condensed message
    // offers to expand it, and other messages to collapse them; /me
    // messages have no collapsed look.
    if (has_account && !message.is_me_message) {
        // The menu closes before the message changes, so it reads
        // the length once: a height measured while it is open would
        // otherwise draw its items again, and lose their focus.
        const length = untrack(() => condense.length(message));
        const expand = length === "collapsed" || length === "condensed";
        view.push({
            key: expand ? "expand" : "collapse",
            label: expand
                ? $t({defaultMessage: "Expand message"})
                : $t({defaultMessage: "Collapse message"}),
            hotkey: "-",
            icon: expand ? ExpandIcon : CollapseIcon,
            run() {
                message_actions.close_menu();
                condense.toggle_collapse(message);
            },
        });
    }
    groups.push(view);

    const last: MenuItem[] = [];
    if (!editable) {
        last.push({
            key: "source",
            label: $t({defaultMessage: "View original message"}),
            hotkey: "E",
            icon: SourceIcon,
            run() {
                message_actions.close_menu();
                message_actions.start_edit(id);
            },
        });
    }
    if (edit_history_access(state, message) !== undefined) {
        last.push({
            key: "edit_history",
            label: view_history_label(state, message),
            hotkey: "Shift H",
            icon: HistoryIcon,
            run() {
                message_actions.close_menu();
                open_edit_history(state, id);
            },
        });
    }
    if (has_account && state.realm.realm_enable_read_receipts) {
        last.push({
            key: "read_receipts",
            label: $t({defaultMessage: "View read receipts"}),
            hotkey: "Shift V",
            icon: EyeIcon,
            keep_open: true,
            run() {
                message_actions.set_menu_view({
                    kind: "items",
                    shows_readers: !shows_readers(message_actions),
                });
            },
        });
    }
    last.push({
        key: "copy_link",
        label: $t({defaultMessage: "Copy link to message"}),
        hotkey: "L",
        icon: LinkIcon,
        run() {
            message_actions.copy_link(id);
        },
    });
    groups.push(last);
    return groups.filter((group) => group.length > 0);
}
