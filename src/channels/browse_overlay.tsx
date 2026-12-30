// The frame of the Channels and User groups overlays: the list beside
// the settings of what is open in it, or the form that creates a new
// one.

import "./channels_overlay.css";

import type {JSX} from "@solidjs/web";
import {Show, createUniqueId} from "solid-js";

import {IconButton} from "../controls/icon_button.tsx";
import {$t} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";
import {OverlayModal} from "../layout/overlay_modal.tsx";
import {go_back_in_overlay} from "../routing/history_depth.ts";

export function BrowseOverlay(props: {
    class?: string;
    title: string;
    // The button beside the title, which creates a new one.
    create_button: JSX.Element;
    list: JSX.Element;
    settings: JSX.Element;
    // Whether the settings show in place of the list, where there is no
    // room for both.
    detail_open: boolean;
    creating: boolean;
    create_title: string;
    create_form: JSX.Element;
    on_open?: (dialog: HTMLDialogElement) => void;
    on_close: () => void;
}): JSX.Element {
    const title_id = createUniqueId();
    return (
        <OverlayModal
            class={[
                "channels-overlay",
                props.class,
                {"channels-overlay-detail-open": props.detail_open},
            ]}
            labelled_by={title_id}
            on_open={(dialog) => {
                props.on_open?.(dialog);
            }}
            on_close={props.on_close}
            on_back={go_back_in_overlay}
        >
            <Show
                when={props.creating}
                fallback={
                    <div class="channels-overlay-body">
                        <div class="channels-overlay-list-pane">
                            <header class="channels-overlay-header">
                                <h2 id={title_id} class="channels-overlay-title">
                                    {props.title}
                                </h2>
                                {props.create_button}
                            </header>
                            {props.list}
                        </div>
                        <div class="channels-overlay-settings-pane gray-ground">
                            {props.settings}
                        </div>
                    </div>
                }
            >
                <div class="channels-overlay-panel">
                    <header class="channels-overlay-header">
                        <h2 id={title_id} class="channels-overlay-title">
                            {props.create_title}
                        </h2>
                    </header>
                    {props.create_form}
                </div>
            </Show>
            <IconButton
                class="channels-overlay-close"
                label={$t({defaultMessage: "Close"})}
                icon={CloseIcon}
                size="large"
                onClick={() => {
                    props.on_close();
                }}
            />
        </OverlayModal>
    );
}
