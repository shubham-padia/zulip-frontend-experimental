// What adding members to a group did, in words.

import {$t, intl} from "../i18n.ts";

// What adding members did, by user and group. Users of a channel's
// subscribers may have been deactivated, and are left out.
export type AddedMembers = {
    users: string[];
    groups: string[];
    already_members: string[];
    ignored_deactivated: string[];
};

// As the web app's user_group_membership_request_result.hbs, names
// the members only when they are few.
export function added_members_text({
    users,
    groups,
    already_members,
    ignored_deactivated,
}: AddedMembers): string[] {
    const added = [...users, ...groups];
    if (added.length + ignored_deactivated.length === 0) {
        return [$t({defaultMessage: "All users were already members."})];
    }
    if (added.length + already_members.length + ignored_deactivated.length <= 5) {
        const lines = [];
        if (added.length > 0) {
            lines.push($t({defaultMessage: "Added: {names}."}, {names: intl.formatList(added)}));
        }
        if (already_members.length > 0) {
            lines.push(
                $t(
                    {defaultMessage: "Already a member: {names}."},
                    {names: intl.formatList(already_members)},
                ),
            );
        }
        if (ignored_deactivated.length > 0) {
            lines.push(
                $t(
                    {defaultMessage: "Ignored deactivated users: {names}."},
                    {names: intl.formatList(ignored_deactivated)},
                ),
            );
        }
        return lines;
    }
    const lines = [];
    if (users.length > 0 && groups.length > 0) {
        lines.push(
            $t(
                {
                    defaultMessage:
                        "Added: {user_count, plural, one {# user} other {# users}} and {group_count, plural, one {# group.} other {# groups.}}",
                },
                {user_count: users.length, group_count: groups.length},
            ),
        );
    } else if (users.length > 0) {
        lines.push(
            $t(
                {defaultMessage: "Added: {count, plural, one {# user.} other {# users.}}"},
                {count: users.length},
            ),
        );
    } else if (groups.length > 0) {
        lines.push(
            $t(
                {defaultMessage: "Added: {count, plural, one {# group.} other {# groups.}}"},
                {count: groups.length},
            ),
        );
    }
    if (already_members.length > 0) {
        lines.push(
            $t(
                {
                    defaultMessage:
                        "Already a member: {count, plural, one {# user.} other {# users.}}",
                },
                {count: already_members.length},
            ),
        );
    }
    if (ignored_deactivated.length > 0) {
        lines.push(
            $t(
                {
                    defaultMessage:
                        "Ignored deactivated: {count, plural, one {# user.} other {# users.}}",
                },
                {count: ignored_deactivated.length},
            ),
        );
    }
    return lines;
}
