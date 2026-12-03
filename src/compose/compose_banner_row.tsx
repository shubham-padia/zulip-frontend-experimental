// One banner, as zulip/zulip's compose_banner.hbs (Apache-2.0): its
// text, its buttons and a button to close it. The compose box and
// the message edit form show these above their textareas.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";

import "./compose_banners.css";

export type BannerType = "error" | "warning" | "success" | "info";

export function ComposeBannerRow(props: {
    type: BannerType;
    // As a class name, such as "long-paste".
    kind: string;
    id?: string | undefined;
    closable: boolean;
    on_close: () => void;
    text: JSX.Element;
    actions: JSX.Element;
}): JSX.Element {
    return (
        <div
            class={[
                "compose-banner",
                `compose-banner-${props.type}`,
                `compose-banner-${props.kind}`,
            ]}
            id={props.id}
            role={props.type === "error" ? "alert" : "status"}
        >
            <p class="compose-banner-text">{props.text}</p>
            <div class="compose-banner-actions">
                {props.actions}
                <Show when={props.closable}>
                    <button
                        type="button"
                        class="compose-banner-close"
                        aria-label={$t({defaultMessage: "Dismiss"})}
                        data-tooltip={$t({defaultMessage: "Dismiss"})}
                        onClick={() => {
                            props.on_close();
                        }}
                    >
                        <CloseIcon class="compose-banner-close-icon" />
                    </button>
                </Show>
            </div>
        </div>
    );
}

export function BannerButton(props: {
    primary?: boolean;
    class?: string;
    on_click: () => void;
    children: JSX.Element;
}): JSX.Element {
    return (
        <button
            type="button"
            class={[
                "compose-banner-button",
                props.class,
                {"compose-banner-button-primary": props.primary === true},
            ]}
            onClick={() => {
                props.on_click();
            }}
        >
            {props.children}
        </button>
    );
}
