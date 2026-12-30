import {$t} from "../../i18n.ts";
import {color_scheme_codes} from "../user_settings_fields.ts";

export type ThemeOption = {
    code: number;
    label: string;
    // The label's one word, where there is little room.
    short_label: string;
    // The second line of the option's tooltip.
    note?: string;
    picture: "automatic" | "light" | "dark";
};

export function theme_options(): ThemeOption[] {
    return [
        {
            code: color_scheme_codes.automatic,
            label: $t({defaultMessage: "Automatic theme"}),
            short_label: $t({defaultMessage: "Automatic"}),
            note: $t({defaultMessage: "Follows system settings."}),
            picture: "automatic",
        },
        {
            code: color_scheme_codes.light,
            label: $t({defaultMessage: "Light theme"}),
            short_label: $t({defaultMessage: "Light"}),
            picture: "light",
        },
        {
            code: color_scheme_codes.dark,
            label: $t({defaultMessage: "Dark theme"}),
            short_label: $t({defaultMessage: "Dark"}),
            picture: "dark",
        },
    ];
}
