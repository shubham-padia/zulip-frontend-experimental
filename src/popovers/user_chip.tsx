// What a user's chip shows. The button around it has the user-chip
// class, and opens the user's card.

import "./user_chip.css";

import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";
import {use_app} from "../state/app_context.ts";
import {UserPicture} from "../user_picture/user_picture.tsx";

export function UserChipContent(props: {user_id: number}): JSX.Element {
    const {state} = use_app();
    return (
        <>
            <UserPicture class="user-chip-avatar" user_id={props.user_id} />
            <span dir="auto" class="user-chip-name">
                {state.users[props.user_id]?.full_name ?? $t({defaultMessage: "Unknown user"})}
            </span>
        </>
    );
}
