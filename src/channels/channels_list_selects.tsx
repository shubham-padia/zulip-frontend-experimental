// The filters by folder and by archived status above the list of the
// Channels overlay.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../i18n.ts";
import {SettingsSelect} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";

import type {ChannelListFilters} from "./channels_list_filters.ts";
import {folder_filter_name, folder_filter_tooltip} from "./folder_filter.ts";

export function ChannelListSelects(props: {filters: ChannelListFilters}): JSX.Element {
    const {state} = use_app();
    return (
        <Show when={props.filters.has_archived_channels() || props.filters.folders().length > 0}>
            <div class="channels-overlay-selects">
                <Show when={props.filters.has_archived_channels()}>
                    <SettingsSelect
                        class="channels-overlay-archived-filter"
                        label={$t({defaultMessage: "Filter by archived status"})}
                        value={props.filters.archived()}
                        options={[
                            {
                                value: "non_archived",
                                label: $t({defaultMessage: "Non-archived channels"}),
                            },
                            {
                                value: "archived",
                                label: $t({defaultMessage: "Archived channels"}),
                            },
                            {
                                value: "all",
                                label: $t({defaultMessage: "Archived and non-archived"}),
                            },
                        ]}
                        on_change={(value) => {
                            props.filters.set_archived(
                                value === "archived" || value === "all" ? value : "non_archived",
                            );
                        }}
                    />
                </Show>
                <Show when={props.filters.folders().length > 0}>
                    <SettingsSelect
                        class="channels-overlay-folder-filter"
                        label={$t({defaultMessage: "Filter by folder"})}
                        tooltip={folder_filter_tooltip(state, props.filters.folder())}
                        value={String(props.filters.folder())}
                        options={[
                            {value: "any", label: folder_filter_name(state, "any")},
                            ...(props.filters.offers_uncategorized()
                                ? [
                                      {
                                          value: "uncategorized",
                                          label: folder_filter_name(state, "uncategorized"),
                                      },
                                  ]
                                : []),
                            ...props.filters.folders().map((each) => ({
                                value: String(each.id),
                                label: each.name,
                            })),
                        ]}
                        on_change={(value) => {
                            props.filters.set_folder(
                                value === "any" || value === "uncategorized"
                                    ? value
                                    : Number(value),
                            );
                        }}
                    />
                </Show>
            </div>
        </Show>
    );
}
