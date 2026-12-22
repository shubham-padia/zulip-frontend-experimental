// The user's theme setting, as the CSS color-scheme of the page.
// Colors are light-dark() pairs, so the page follows it: the light or
// dark theme, or the system's ("light dark", from app_variables.css)
// for automatic. Codes as the API's color_scheme: 1 automatic, 2
// dark, 3 light.

export function color_scheme_css(code: number | undefined): string {
    switch (code) {
        case 2:
            return "dark";
        case 3:
            return "light";
        default:
            return "";
    }
}

// Whether the setting gives the dark theme.
export function is_dark_theme(code: number | undefined, system_is_dark: boolean): boolean {
    const color_scheme = color_scheme_css(code);
    return color_scheme === "" ? system_is_dark : color_scheme === "dark";
}
