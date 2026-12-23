// A user's avatar at the size of the user card and the profile. As
// zulip/zulip's user_card_popover.load_medium_avatar (Apache-2.0), the
// small image, which the browser usually has already, shows until the
// medium one has loaded.

import type {JSX} from "@solidjs/web";
import {createEffect, createMemo, createSignal} from "solid-js";

import {small_avatar_url_for_person} from "../people.ts";
import type {User} from "../state/types.ts";
import {picture_src} from "../user_picture/generated_pictures.ts";
import {UserPicture} from "../user_picture/user_picture.tsx";

const GRAVATAR_ORIGIN = "https://secure.gravatar.com";

// As people.medium_avatar_url_for_person. The version makes the
// browser load a new avatar.
export function medium_avatar_url(
    user: Pick<User, "user_id" | "avatar_url" | "avatar_version">,
): string {
    if (user.avatar_url !== null) {
        const url = new URL(user.avatar_url, window.location.origin);
        if (url.origin === GRAVATAR_ORIGIN) {
            url.searchParams.append("s", "500");
            return url.href;
        }
    }
    return `/avatar/${user.user_id}/medium?version=${user.avatar_version}`;
}

export function LargeAvatar(props: {user: User; class: JSX.ClassValue}): JSX.Element {
    const small_url = (): string => small_avatar_url_for_person(props.user);
    const medium_url = createMemo(() => medium_avatar_url(props.user));
    const [loaded_url, set_loaded_url] = createSignal<string>();
    createEffect(medium_url, (url) => {
        const image = new Image();
        image.addEventListener("load", () => {
            set_loaded_url(url);
        });
        image.src = picture_src(url);
    });
    return (
        <UserPicture
            class={props.class}
            user_id={props.user.user_id}
            url={small_url()}
            large_url={loaded_url() === medium_url() ? medium_url() : undefined}
        />
    );
}
