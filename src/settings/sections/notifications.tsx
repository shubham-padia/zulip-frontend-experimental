// Personal settings > Notifications, as zulip/zulip's
// web/templates/settings/user_notification_settings.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";

import {NotificationsForm} from "./notifications_form.tsx";

export function NotificationsSection(): JSX.Element {
    return <NotificationsForm source="user" />;
}
