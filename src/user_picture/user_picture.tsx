// The picture of a user: the one they uploaded, or their initials on a
// color of their own in place of the pattern that Zulip generates.

import type {JSX} from "@solidjs/web";
import {Show, createMemo, createSignal, omit} from "solid-js";

import {avatar_url_by_id} from "../people.ts";
import {use_app} from "../state/app_context.ts";

import {
    find_picture_kind,
    kind_of_failed_picture,
    known_picture_kind,
    picture_src,
} from "./generated_pictures.ts";
import type {PictureKind} from "./generated_pictures.ts";
import {initials_color_class, name_initials} from "./initials.ts";
import "./user_picture.css";

type UserPictureProps = {
    user_id: number;
    // Sets the size and the corners.
    class: JSX.ClassValue;
    // Instead of the URL in the user's data, such as a message's.
    url?: string | undefined;
    // The same picture in a larger size, once it has loaded.
    large_url?: string | undefined;
    // Where the picture stands alone, whose it is.
    label?: string;
} & Pick<JSX.ImgHTMLAttributes<HTMLImageElement>, "loading" | "width" | "height"> &
    Omit<JSX.HTMLAttributes<HTMLElement>, "class" | "ref" | "onLoad" | "onError">;

export function UserPicture(props: UserPictureProps): JSX.Element {
    const {state} = use_app();
    // A memo, which keeps its value for a picture that loads after its
    // row is gone, when the props can't be read any more.
    const url = createMemo(() => props.url ?? avatar_url_by_id(props.user_id, state.users));
    const [found, set_found] = createSignal<{url: string; kind: PictureKind}>();
    const kind = (): PictureKind | undefined => {
        const last = found();
        return last?.url === url() ? last.kind : known_picture_kind(url());
    };
    const initials = createMemo(() => name_initials(state.users[props.user_id]?.full_name ?? ""));
    const shared = omit(
        props,
        "user_id",
        "class",
        "url",
        "large_url",
        "label",
        "loading",
        "width",
        "height",
    );

    async function find_kind(): Promise<void> {
        const loaded_url = url();
        if (found()?.url !== loaded_url) {
            set_found({url: loaded_url, kind: await find_picture_kind(loaded_url)});
        }
    }

    return (
        <Show
            when={kind() === "generated" && initials().length > 0}
            fallback={
                <img
                    {...shared}
                    class={[props.class, {"user-picture-unknown": kind() === undefined}]}
                    src={picture_src(props.large_url ?? url())}
                    alt={props.label ?? ""}
                    loading={props.loading}
                    width={props.width}
                    height={props.height}
                    onLoad={() => {
                        void find_kind();
                    }}
                    onError={() => {
                        set_found({url: url(), kind: kind_of_failed_picture(url())});
                    }}
                />
            }
        >
            <span
                {...shared}
                class={[props.class, "user-initials", initials_color_class(props.user_id)]}
                role={props.label === undefined ? undefined : "img"}
                aria-label={props.label}
                aria-hidden={props.label === undefined ? "true" : undefined}
                data-initials={initials().join("")}
                data-initial={initials()[0]}
            />
        </Show>
    );
}
