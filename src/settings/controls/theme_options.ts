import {$t} from "../../i18n.ts";
import {color_scheme_codes} from "../user_settings_fields.ts";

import type {PreferenceIconName} from "./preference_icons.tsx";

export type ThemeOption = {
    code: number;
    label: string;
    // The label's one word, where the buttons say that they are themes.
    short_label: string;
    // The second line of the option's tooltip.
    note?: string;
    icon_name: PreferenceIconName;
};

export function theme_options(): ThemeOption[] {
    return [
        {
            code: color_scheme_codes.automatic,
            label: $t({defaultMessage: "Automatic theme"}),
            short_label: $t({defaultMessage: "Automatic"}),
            note: $t({defaultMessage: "Follows system settings."}),
            icon_name: "monitor",
        },
        {
            code: color_scheme_codes.light,
            label: $t({defaultMessage: "Light theme"}),
            short_label: $t({defaultMessage: "Light"}),
            icon_name: "sun",
        },
        {
            code: color_scheme_codes.dark,
            label: $t({defaultMessage: "Dark theme"}),
            short_label: $t({defaultMessage: "Dark"}),
            icon_name: "moon",
        },
    ];
}
