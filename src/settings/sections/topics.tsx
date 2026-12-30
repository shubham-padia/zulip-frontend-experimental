// The topics the user followed, muted or unmuted, as zulip/zulip's
// web/src/settings_user_topics.ts and
// templates/settings/user_topics_settings.hbs (Apache-2.0). A change
// of policy saves at once; the list updates live from user_topic
// events. While it shows, a changed topic keeps its row and place, even
// one set back to the channel's default, for the change to be reviewed
// and undone.

import "./personal_lists.css";
import "../../controls/text_link.css";

import type {JSX} from "@solidjs/web";
import {createMemo, createSignal, createUniqueId} from "solid-js";

import type {ServerUserTopic} from "../../api/register.ts";
import {update_user_topic} from "../../api/user_topics.ts";
import {$t} from "../../i18n.ts";
import {use_app} from "../../state/app_context.ts";
import {find_channel} from "../../state/channel_info.ts";
import {visibility_policy_number} from "../../state/user_topics.ts";
import {$t_jsx} from "../../t_jsx.tsx";
import {TopicLabel} from "../../topic_label.tsx";
import {get_final_topic_display_name} from "../../topics.ts";
import {LazyRows} from "../../views/lazy_rows.tsx";
import {SettingsChannelName} from "../channel_name.tsx";
import {SettingsListIntro} from "../controls/settings_list.tsx";
import {SettingsListHeader} from "../controls/settings_list_header.tsx";
import {SaveStatusIndicator, create_save_status, save_failure} from "../save_status.tsx";
import {FailureBanner, SettingsFilterInput, SettingsSelect} from "../settings_controls.tsx";
import {SettingsTable} from "../settings_table.tsx";

import {format_settings_date} from "./settings_date.ts";
import {compare_numbers, compare_text, create_table_sort} from "./table_sort.ts";

type UserTopicRow = {
    key: string;
    stream_id: number;
    channel: string;
    topic: string;
    // When the list last filled, which it sorts by.
    visibility_policy: number;
    date_updated: number;
};

const POLICY_INHERIT = 0;

function row_key(user_topic: ServerUserTopic): string {
    return `${user_topic.stream_id}:${user_topic.topic_name.toLowerCase()}`;
}

// As settings_config.user_topic_visibility_policy_values.
function visibility_policy_options(): {value: string; label: string}[] {
    return [
        {value: "3", label: $t({defaultMessage: "Followed"})},
        {value: "1", label: $t({defaultMessage: "Muted"})},
        {value: "2", label: $t({defaultMessage: "Unmuted"})},
        {value: "0", label: $t({defaultMessage: "Default for channel"})},
    ];
}

export function TopicsSection(): JSX.Element {
    const {state, account} = use_app();
    const [filter, set_filter] = createSignal("");
    const save_status = create_save_status();
    const sort = create_table_sort<"channel" | "topic" | "visibility_policy" | "date_updated">(
        "date_updated",
        "descending",
    );
    const now = new Date();

    const user_topics = createMemo((): ServerUserTopic[] =>
        Object.entries(state.user_topics).flatMap(([channel_id, topics]) =>
            Object.values(topics).map(({topic_name, last_updated, visibility_policy}) => ({
                stream_id: Number(channel_id),
                topic_name,
                last_updated,
                visibility_policy: visibility_policy_number(visibility_policy),
            })),
        ),
    );
    const policies = createMemo(
        () => new Map(user_topics().map((topic) => [row_key(topic), topic.visibility_policy])),
    );
    // The topics as they were when the list last filled. Only a topic
    // that it lacks, such as one from another tab, fills it again.
    const listed_topics = createMemo((listed?: ServerUserTopic[]): ServerUserTopic[] => {
        const current = user_topics();
        const listed_keys = new Set(listed?.map((topic) => row_key(topic)));
        return listed !== undefined && current.every((topic) => listed_keys.has(row_key(topic)))
            ? listed
            : current;
    });
    const rows = createMemo((): UserTopicRow[] =>
        listed_topics().map((user_topic) => ({
            key: row_key(user_topic),
            stream_id: user_topic.stream_id,
            channel:
                find_channel(state, user_topic.stream_id)?.name ??
                $t({defaultMessage: "Unknown channel"}),
            topic: user_topic.topic_name,
            visibility_policy: user_topic.visibility_policy,
            date_updated: user_topic.last_updated,
        })),
    );
    const shown_rows = createMemo(() => {
        const query = filter().trim().toLocaleLowerCase();
        const matching = rows().filter((row) =>
            get_final_topic_display_name(row.topic, state.realm)
                .toLocaleLowerCase()
                .includes(query),
        );
        return sort.sort(matching, {
            channel: (a, b) => compare_text(a.channel, b.channel),
            topic: (a, b) => compare_text(a.topic, b.topic),
            visibility_policy: (a, b) => compare_numbers(a.visibility_policy, b.visibility_policy),
            date_updated: (a, b) => compare_numbers(a.date_updated, b.date_updated),
        });
    });

    return (
        <div class="settings-personal-list">
            <SettingsListIntro>
                {$t_jsx(
                    {
                        defaultMessage:
                            "Zulip lets you follow topics you are interested in, and mute topics you want to ignore. You can also <z-automatically-follow>automatically follow</z-automatically-follow> topics you start or participate in, and topics where you're mentioned.",
                    },
                    {
                        "z-automatically-follow": (chunks) => (
                            <a
                                class="text-link"
                                href="/help/follow-a-topic#automatically-follow-topics"
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                {chunks}
                            </a>
                        ),
                    },
                )}
            </SettingsListIntro>
            <SettingsListHeader
                title={$t({defaultMessage: "Topic settings"})}
                help_url="/help/topic-notifications"
            >
                <SettingsFilterInput
                    value={filter()}
                    on_input={set_filter}
                    label={$t({defaultMessage: "Filter topics"})}
                />
                <SaveStatusIndicator has_banner status={save_status.status()} />
            </SettingsListHeader>
            <FailureBanner message={save_failure(save_status.status())} />
            <SettingsTable
                label={$t({defaultMessage: "Topic settings"})}
                columns={[
                    {label: $t({defaultMessage: "Channel"}), sort: sort.column("channel")},
                    {label: $t({defaultMessage: "Topic"}), sort: sort.column("topic")},
                    {
                        label: $t({defaultMessage: "Status"}),
                        sort: sort.column("visibility_policy"),
                    },
                    {
                        label: $t({defaultMessage: "Date updated"}),
                        sort: sort.column("date_updated"),
                        class: "settings-user-topic-date",
                    },
                ]}
                filter={filter()}
                has_rows={shown_rows().length > 0}
                empty_message={
                    rows().length === 0
                        ? $t({defaultMessage: "You have not configured any topics yet."})
                        : $t({defaultMessage: "No topics match your current filter."})
                }
            >
                <LazyRows as="tr" each={shown_rows()} row_key={(row) => row.key}>
                    {(row) => {
                        const topic_id = createUniqueId();
                        return (
                            <tr class="settings-table-row">
                                <td class="settings-table-cell settings-table-cell-wrap settings-user-topic-channel">
                                    <SettingsChannelName stream_id={row().stream_id} />
                                </td>
                                <td
                                    id={topic_id}
                                    class={[
                                        "settings-table-cell settings-table-cell-wrap settings-user-topic-name",
                                        {"settings-empty-topic": row().topic === ""},
                                    ]}
                                >
                                    <TopicLabel topic={row().topic} />
                                </td>
                                <td class="settings-table-cell settings-table-cell-control">
                                    <SettingsSelect
                                        class="settings-user-topic-select"
                                        value={String(policies().get(row().key) ?? POLICY_INHERIT)}
                                        options={visibility_policy_options()}
                                        label={$t({defaultMessage: "Topic visibility"})}
                                        subject_id={topic_id}
                                        on_change={(value) => {
                                            const {stream_id, topic} = row();
                                            void save_status.run(
                                                async () =>
                                                    update_user_topic({
                                                        account,
                                                        stream_id,
                                                        topic,
                                                        visibility_policy: Number(value),
                                                    }),
                                                (error) =>
                                                    $t(
                                                        {
                                                            defaultMessage:
                                                                "Could not change {name}: {error}",
                                                        },
                                                        {
                                                            name: get_final_topic_display_name(
                                                                topic,
                                                                state.realm,
                                                            ),
                                                            error,
                                                        },
                                                    ),
                                            );
                                        }}
                                    />
                                </td>
                                <td class="settings-table-cell settings-user-topic-date settings-table-cell-wide-only">
                                    {format_settings_date(row().date_updated, now)}
                                </td>
                            </tr>
                        );
                    }}
                </LazyRows>
            </SettingsTable>
        </div>
    );
}
