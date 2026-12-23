// The "Manage folder" dialog that a channel folder's menu in the left
// sidebar opens, as zulip/zulip's channel_folders_popover.ts calling
// channel_folders_ui.handle_editing_channel_folder (Apache-2.0). It is
// the settings' dialog; it outlives the menu, so the popover layer
// holds it.

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {Show, createSignal, flush} from "solid-js";

import type {ChannelFolderSettings} from "../settings/api/channel_folders.ts";
import {read_channel_folders} from "../settings/api/channel_folders.ts";
import {ManageFolderDialog} from "../settings/sections/channel_folder_dialogs.tsx";
import {use_app} from "../state/app_context.ts";

const [managing_folder_id, set_managing_folder_id] = createSignal<number | undefined>(undefined);
// Where focus goes back to when the dialog closes.
let return_focus: HTMLElement | undefined;

export function open_folder_manage(folder_id: number, focus_after?: HTMLElement): void {
    return_focus = focus_after;
    set_managing_folder_id(folder_id);
}

export function close_folder_manage(): void {
    set_managing_folder_id(undefined);
    // The modal dialog must close first: while it is open, the rest
    // of the page takes no focus.
    flush();
    if (return_focus?.isConnected === true) {
        return_focus.focus({preventScroll: true});
    }
    return_focus = undefined;
}

export function FolderManageDialog(): JSX.Element {
    const {state} = use_app();
    // The folder as the settings data has it now, so the dialog
    // updates live, and closes if the folder goes.
    const folder = (): ChannelFolderSettings | undefined => {
        const folder_id = managing_folder_id();
        if (folder_id === undefined) {
            return undefined;
        }
        return read_channel_folders(state.settings_data)?.find((item) => item.id === folder_id);
    };
    return (
        <Show when={folder()}>
            {(current) => (
                <Portal>
                    <ManageFolderDialog folder={current()} on_close={close_folder_manage} />
                </Portal>
            )}
        </Show>
    );
}
