// The texts of the filters by channel folder, as zulip/zulip's
// web/src/folder_dropdown_widget.ts (Apache-2.0) has them.

import {$t} from "../i18n.ts";
import type {AppState} from "../state/types.ts";

import type {FolderFilter} from "./channels_route.ts";

export function folder_filter_name(state: AppState, folder: FolderFilter): string {
    if (folder === "any") {
        return $t({defaultMessage: "Any folder"});
    }
    if (folder === "uncategorized") {
        return $t({defaultMessage: "Uncategorized"});
    }
    return state.channel_folders[folder]?.name ?? "";
}

export function folder_filter_tooltip(state: AppState, folder: FolderFilter): string {
    if (folder === "any") {
        return $t({defaultMessage: "Filter by folder"});
    }
    if (folder === "uncategorized") {
        return $t({defaultMessage: "Viewing uncategorized channels"});
    }
    return $t(
        {defaultMessage: "Viewing channels in {folder_name}"},
        {folder_name: folder_filter_name(state, folder)},
    );
}
