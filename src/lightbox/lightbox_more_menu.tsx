// The lightbox's menu, with what its foot has no button for.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../i18n.ts";
import {ExternalLinkIcon, ZoomInIcon, ZoomOutIcon, ZoomResetIcon} from "../icons.tsx";
import type {PopoverAnchor, PopoverCloseReason} from "../popovers/popover.tsx";
import {Popover, PopoverMenuItem} from "../popovers/popover.tsx";
import {is_sheet_mode} from "../popovers/popover_sheet.ts";

import type {PanZoom} from "./pan_zoom.ts";
import {ZOOM_STEP} from "./pan_zoom.ts";

export function LightboxMoreMenu(props: {
    anchor: PopoverAnchor;
    // Whether an image shows, which can be zoomed.
    can_zoom: boolean;
    pan_zoom: PanZoom;
    on_open: () => void;
    on_close: (reason: PopoverCloseReason) => void;
}): JSX.Element {
    return (
        <Popover
            anchor={props.anchor}
            placement="bottom-end"
            label={$t({defaultMessage: "More"})}
            role="menu"
            class="lightbox-more-menu"
            on_close={(reason) => {
                props.on_close(reason);
            }}
        >
            <Show when={props.can_zoom}>
                {/* A phone's foot has no room for the zoom buttons. */}
                <Show when={is_sheet_mode()}>
                    <PopoverMenuItem
                        icon={ZoomInIcon}
                        label={$t({defaultMessage: "Zoom in"})}
                        on_click={() => {
                            props.pan_zoom.zoom_by(ZOOM_STEP);
                        }}
                    />
                    <PopoverMenuItem
                        icon={ZoomOutIcon}
                        label={$t({defaultMessage: "Zoom out"})}
                        on_click={() => {
                            props.pan_zoom.zoom_by(1 / ZOOM_STEP);
                        }}
                    />
                </Show>
                <Show when={!props.pan_zoom.is_reset()}>
                    <PopoverMenuItem
                        icon={ZoomResetIcon}
                        label={$t({defaultMessage: "Reset zoom"})}
                        on_click={() => {
                            props.pan_zoom.reset();
                        }}
                    />
                </Show>
            </Show>
            <PopoverMenuItem
                icon={ExternalLinkIcon}
                label={$t({defaultMessage: "Open"})}
                on_click={() => {
                    props.on_open();
                }}
            />
        </Popover>
    );
}
