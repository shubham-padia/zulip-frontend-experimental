// Personal settings > Preferences, as zulip/zulip's
// web/templates/settings/user_preferences.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";

import {PreferencesForm} from "./preferences_form.tsx";

export function PreferencesSection(): JSX.Element {
    return <PreferencesForm source="user" />;
}
