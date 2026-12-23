// The picture of a user: the one they uploaded, or their initials on a
// color of their own in place of the pattern that Zulip generates.

import type {JSX} from "@solidjs/web";
import {Show, createEffect, createMemo, createSignal, omit} from "solid-js";

import {small_avatar_url_for_user_id} from "../people.ts";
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

// How long a picture may take before the initials stand in for it. Those
// that load at once would flash otherwise.
const SLOW_PICTURE_MS = 300;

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
    const url = createMemo(() => props.url ?? small_avatar_url_for_user_id(props.user_id, state));
    const [found, set_found] = createSignal<{url: string; kind: PictureKind}>();
    const kind = (): PictureKind | undefined => {
        const last = found();
        return last?.url === url() ? last.kind : known_picture_kind(url());
    };
    const initials = createMemo(() => name_initials(state.users[props.user_id]?.full_name ?? ""));
    // The picture that took too long, so that another one gets its time.
    const [slow_url, set_slow_url] = createSignal<string>();
    const show_initials = (): boolean =>
        initials().length > 0 &&
        (kind() === "generated" || (kind() === undefined && slow_url() === url()));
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

    createEffect(
        () => (kind() === undefined ? url() : undefined),
        (unknown_url) => {
            if (unknown_url === undefined) {
                return undefined;
            }
            const timeout = setTimeout(() => {
                set_slow_url(unknown_url);
            }, SLOW_PICTURE_MS);
            return () => {
                clearTimeout(timeout);
            };
        },
    );

    function on_error(): void {
        set_found({url: url(), kind: kind_of_failed_picture(url())});
    }

    return (
        <Show
            when={show_initials()}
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
                    onError={on_error}
                />
            }
        >
            <span
                {...shared}
                class={[
                    props.class,
                    "user-initials",
                    kind() === undefined
                        ? "user-initials-pending"
                        : initials_color_class(props.user_id),
                ]}
                role={props.label === undefined ? undefined : "img"}
                aria-label={props.label}
                aria-hidden={props.label === undefined ? "true" : undefined}
                data-initials={initials().join("")}
                data-initial={initials()[0]}
            >
                <Show when={kind() === undefined}>
                    <img
                        class="user-initials-pending-picture"
                        src={picture_src(props.large_url ?? url())}
                        alt=""
                        loading={props.loading}
                        onLoad={() => {
                            void find_kind();
                        }}
                        onError={on_error}
                    />
                </Show>
            </span>
        </Show>
    );
}
