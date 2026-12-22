// The dialogs that open from a message in the feed. The feed loads
// this module after its messages show.

import type {JSX} from "@solidjs/web";

import type {MessageActions} from "../message_actions/message_actions.ts";
import {MoveMessagesDialog} from "../message_actions/move_messages_dialog.tsx";
import {ReadReceiptsDialog} from "../message_actions/read_receipts_dialog.tsx";
import {ReportMessageDialog} from "../message_actions/report_message_dialog.tsx";

export function FeedDialogs(props: {message_actions: MessageActions}): JSX.Element {
    return (
        <>
            <MoveMessagesDialog message_actions={props.message_actions} />
            <ReadReceiptsDialog message_actions={props.message_actions} />
            <ReportMessageDialog message_actions={props.message_actions} />
        </>
    );
}
