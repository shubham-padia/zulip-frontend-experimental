// The question before a user is muted, as zulip/zulip's
// confirm_mute_user.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";
import type {User} from "../state/types.ts";

import {PopoverConfirm} from "./popover_confirm.tsx";

export function MuteUserConfirm(props: {
    user: User;
    on_cancel: () => void;
    on_confirm: () => void;
}): JSX.Element {
    return (
        <PopoverConfirm
            question={$t({defaultMessage: "Mute user"})}
            detail={$t(
                {
                    defaultMessage:
                        "Are you sure you want to mute {user_name}? Messages sent by muted users will never trigger notifications, will be marked as read, and will be hidden.",
                },
                {user_name: props.user.full_name},
            )}
            help_url="/help/mute-a-user"
            confirm_label={$t({defaultMessage: "Confirm"})}
            on_cancel={props.on_cancel}
            on_confirm={props.on_confirm}
        />
    );
}
