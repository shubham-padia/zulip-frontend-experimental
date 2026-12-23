// What a user's chip shows. The button around it has the user-chip
// class, and opens the user's card.

import "./user_chip.css";

import type {JSX} from "@solidjs/web";

export function UserChipContent(props: {avatar_url: string; name: string}): JSX.Element {
    return (
        <>
            <img class="user-chip-avatar" src={props.avatar_url} alt="" />
            <span dir="auto" class="user-chip-name">
                {props.name}
            </span>
        </>
    );
}
