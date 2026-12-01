// The view of each settings section, keyed by "<tab>/<section key>",
// as in settings_sections.ts. A section without a view shows a
// placeholder.

import type {JSX} from "@solidjs/web";

import {AccountAndPrivacySection} from "./sections/account_and_privacy.tsx";
import {AlertWordsSection} from "./sections/alert_words.tsx";
import {AuthMethodsSection} from "./sections/auth_methods.tsx";
import {BotsSection} from "./sections/bots.tsx";
import {ChannelFoldersSection} from "./sections/channel_folders.tsx";
import {DataExportsSection} from "./sections/data_exports.tsx";
import {DefaultChannelsSettings} from "./sections/default_channels.tsx";
import {EmojiSettings} from "./sections/emoji_settings.tsx";
import {LinkifierSettings} from "./sections/linkifier_settings.tsx";
import {MutedUsersSection} from "./sections/muted_users.tsx";
import {NotificationsSection} from "./sections/notifications.tsx";
import {OrganizationLevelUserDefaultsSection} from "./sections/organization_level_user_defaults.tsx";
import {OrganizationPermissions} from "./sections/organization_permissions.tsx";
import {OrganizationProfile} from "./sections/organization_profile.tsx";
import {OrganizationSettings} from "./sections/organization_settings.tsx";
import {PlaygroundSettings} from "./sections/playground_settings.tsx";
import {PreferencesSection} from "./sections/preferences.tsx";
import {ProfileSection} from "./sections/profile.tsx";
import {ProfileFieldsSection} from "./sections/profile_fields.tsx";
import {TopicsSection} from "./sections/topics.tsx";
import {UploadedFilesSection} from "./sections/uploaded_files.tsx";
import {UsersSection} from "./sections/users.tsx";
import {YourBotsSection} from "./sections/your_bots.tsx";

export const settings_section_views: Record<string, (() => JSX.Element) | undefined> = {
    "settings/profile": ProfileSection,
    "settings/account-and-privacy": AccountAndPrivacySection,
    "organization/emoji-settings": EmojiSettings,
    "organization/users": UsersSection,
    "organization/bot-list-admin": BotsSection,
    "organization/profile-field-settings": ProfileFieldsSection,
    "organization/auth-methods": AuthMethodsSection,
    "organization/data-exports-admin": DataExportsSection,
    "settings/preferences": PreferencesSection,
    "settings/notifications": NotificationsSection,
    "organization/organization-level-user-defaults": OrganizationLevelUserDefaultsSection,
    "organization/organization-profile": OrganizationProfile,
    "organization/organization-settings": OrganizationSettings,
    "organization/organization-permissions": OrganizationPermissions,
    "organization/channel-folders": ChannelFoldersSection,
    "organization/default-channels-list": DefaultChannelsSettings,
    "organization/linkifier-settings": LinkifierSettings,
    "organization/playground-settings": PlaygroundSettings,
    "settings/your-bots": YourBotsSection,
    "settings/alert-words": AlertWordsSection,
    "settings/uploaded-files": UploadedFilesSection,
    "settings/topics": TopicsSection,
    "settings/muted-users": MutedUsersSection,
};
