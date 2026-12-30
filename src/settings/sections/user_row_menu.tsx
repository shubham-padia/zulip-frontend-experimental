// The menu at the end of a row in the lists of users, with what an
// administrator can do with the account there.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../../i18n.ts";
import {UserCogIcon, UserPlusIcon, UserXIcon} from "../../icons.tsx";
import {PopoverMenuItem} from "../../popovers/popover.tsx";
import {use_app} from "../../state/app_context.ts";
import type {User} from "../../state/types.ts";
import {show_user_profile} from "../../user_profile/user_profile_request.ts";
import {RowMenuButton} from "../rich_rows.tsx";

export function UserRowMenu(props: {
    user: User;
    // The id of the user's name in the row.
    subject_id: string;
    // An owner whom the current user may not deactivate.
    cannot_deactivate: boolean;
    on_deactivate: () => void;
    on_reactivate: () => void;
}): JSX.Element {
    const {state} = use_app();
    return (
        <RowMenuButton
            subject_id={props.subject_id}
            menu_label={$t({defaultMessage: "User actions"})}
        >
            <PopoverMenuItem
                icon={UserCogIcon}
                label={$t({defaultMessage: "Manage user"})}
                on_click={() => {
                    if (props.user.user_id === state.current_user_id) {
                        window.location.hash = "#settings/profile";
                        return;
                    }
                    show_user_profile(props.user.user_id, "manage");
                }}
            />
            <Show
                when={props.user.is_active}
                fallback={
                    <PopoverMenuItem
                        icon={UserPlusIcon}
                        label={$t({defaultMessage: "Reactivate user"})}
                        on_click={props.on_reactivate}
                    />
                }
            >
                <PopoverMenuItem
                    icon={UserXIcon}
                    label={$t({defaultMessage: "Deactivate user"})}
                    danger
                    disabled_reason={
                        props.cannot_deactivate
                            ? $t({defaultMessage: "This user cannot be deactivated."})
                            : undefined
                    }
                    on_click={props.on_deactivate}
                />
            </Show>
        </RowMenuButton>
    );
}
