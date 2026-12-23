// Editing, moving and deleting messages, three sections of
// Organization permissions.

import type {JSX} from "@solidjs/web";
import * as z from "zod/mini";

import {$t} from "../../i18n.ts";
import {create_picker_texts} from "../controls/picker_texts.ts";
import {create_pending_changes} from "../pending_changes.tsx";
import {SettingsCheckbox, SettingsField, SettingsSelect} from "../settings_controls.tsx";

import {
    MessageTimeLimitField,
    PermissionField,
    create_group_fields,
    create_time_limit_field,
} from "./permission_fields.tsx";
import {
    RealmSubsection,
    create_realm_field,
    request_from_changes,
    use_help_url,
    use_realm_permissions,
} from "./realm_section_shared.tsx";

export function MessageEditing(): JSX.Element {
    const permissions = use_realm_permissions();
    const help_url = use_help_url();
    const pending = create_pending_changes("message_editing");
    const can_edit = (): boolean => permissions.is_admin();
    const allow_editing = create_realm_field(pending, "allow_message_editing", z.boolean(), true);
    const history_policy = create_realm_field(
        pending,
        "message_edit_history_visibility_policy",
        z.string(),
        "all",
    );
    const edit_limit = create_time_limit_field(pending, "message_content_edit_limit_seconds");
    return (
        <RealmSubsection
            title={$t({defaultMessage: "Message editing"})}
            help_url={help_url("restrict-message-editing-and-deletion")}
            can_edit={can_edit()}
            pending={pending}
            invalid={edit_limit.invalid}
            build_request={() =>
                request_from_changes(pending, {
                    message_content_edit_limit_seconds: edit_limit.convert,
                })
            }
        >
            <SettingsCheckbox
                label={$t({defaultMessage: "Allow message editing"})}
                checked={allow_editing.value()}
                disabled={!can_edit()}
                on_change={allow_editing.set}
            />
            <SettingsField
                label={$t({defaultMessage: "Allow viewing the history of a message?"})}
                for_id="id_realm_message_edit_history_visibility_policy"
            >
                <SettingsSelect
                    id="id_realm_message_edit_history_visibility_policy"
                    value={history_policy.value()}
                    disabled={!can_edit()}
                    options={[
                        {value: "all", label: $t({defaultMessage: "Show edits and moves"})},
                        {value: "moves", label: $t({defaultMessage: "Move history only"})},
                        {value: "none", label: $t({defaultMessage: "Don't allow"})},
                    ]}
                    on_change={history_policy.set}
                />
            </SettingsField>
            <MessageTimeLimitField
                label={$t({defaultMessage: "Time limit for editing messages"})}
                limit={edit_limit}
                disabled={!can_edit() || !allow_editing.value()}
            />
        </RealmSubsection>
    );
}

export function MovingMessages(): JSX.Element {
    const permissions = use_realm_permissions();
    const help_url = use_help_url();
    const pending = create_pending_changes("moving_messages");
    const texts = create_picker_texts();
    const can_edit = (): boolean => permissions.is_admin();
    const groups = create_group_fields(pending, [
        "can_move_messages_between_topics_group",
        "can_move_messages_between_channels_group",
        "can_resolve_topics_group",
    ]);
    const within_limit = create_time_limit_field(
        pending,
        "move_messages_within_stream_limit_seconds",
    );
    const between_limit = create_time_limit_field(
        pending,
        "move_messages_between_streams_limit_seconds",
    );
    const note = (): string =>
        $t({defaultMessage: "does not apply to moderators and administrators"});
    return (
        <RealmSubsection
            title={$t({defaultMessage: "Moving messages"})}
            help_url={help_url("restrict-moving-messages")}
            can_edit={can_edit()}
            pending={pending}
            invalid={() => texts.any() || within_limit.invalid() || between_limit.invalid()}
            build_request={() =>
                request_from_changes(pending, {
                    ...groups.converters,
                    move_messages_within_stream_limit_seconds: within_limit.convert,
                    move_messages_between_streams_limit_seconds: between_limit.convert,
                })
            }
        >
            <PermissionField
                name="can_move_messages_between_topics_group"
                groups={groups}
                texts={texts}
                can_edit={can_edit()}
            />
            <MessageTimeLimitField
                label={$t({defaultMessage: "Time limit for editing topics"})}
                note={note()}
                limit={within_limit}
                disabled={!can_edit()}
            />
            <PermissionField
                name="can_move_messages_between_channels_group"
                groups={groups}
                texts={texts}
                can_edit={can_edit()}
            />
            <MessageTimeLimitField
                label={$t({
                    defaultMessage: "Time limit for moving messages between channels",
                })}
                note={note()}
                limit={between_limit}
                disabled={!can_edit()}
            />
            <PermissionField
                name="can_resolve_topics_group"
                groups={groups}
                texts={texts}
                can_edit={can_edit()}
            />
        </RealmSubsection>
    );
}

export function MessageDeletion(): JSX.Element {
    const permissions = use_realm_permissions();
    const help_url = use_help_url();
    const pending = create_pending_changes("message_deletion");
    const texts = create_picker_texts();
    const can_edit = (): boolean => permissions.is_admin();
    const groups = create_group_fields(pending, [
        "can_delete_any_message_group",
        "can_delete_own_message_group",
        "can_set_delete_message_policy_group",
    ]);
    const delete_limit = create_time_limit_field(pending, "message_content_delete_limit_seconds");
    return (
        <RealmSubsection
            title={$t({defaultMessage: "Message deletion"})}
            help_url={help_url("delete-a-message")}
            can_edit={can_edit()}
            pending={pending}
            invalid={() => texts.any() || delete_limit.invalid()}
            build_request={() =>
                request_from_changes(pending, {
                    ...groups.converters,
                    message_content_delete_limit_seconds: delete_limit.convert,
                })
            }
        >
            <PermissionField
                name="can_delete_any_message_group"
                groups={groups}
                texts={texts}
                can_edit={can_edit()}
            />
            <PermissionField
                name="can_delete_own_message_group"
                groups={groups}
                texts={texts}
                can_edit={can_edit()}
            />
            <MessageTimeLimitField
                label={$t({defaultMessage: "Time limit for deleting messages"})}
                note={$t({
                    defaultMessage: "does not apply to users who can delete any message",
                })}
                limit={delete_limit}
                disabled={!can_edit()}
            />
            <PermissionField
                name="can_set_delete_message_policy_group"
                groups={groups}
                texts={texts}
                can_edit={can_edit()}
            />
        </RealmSubsection>
    );
}
