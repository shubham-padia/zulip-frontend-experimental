// The commands typed in the compose box that are not messages, as
// zulip/zulip's web/src/zcommand.ts (Apache-2.0): the server does
// what they say, such as switching the theme, and a short notice
// tells the user.

import type {Account} from "../api/client.ts";
import {send_zcommand} from "../api/zcommand.ts";
import {hotkey_feedback} from "../hotkeys/hotkey_feedback.ts";
import {report_failure} from "../hotkeys/report_failure.ts";
import {$t} from "../i18n.ts";
import type {AppState} from "../state/types.ts";

type Theme = "dark" | "light";

const theme_commands = new Map<string, Theme>([
    ["/dark", "dark"],
    ["/night", "dark"],
    ["/light", "light"],
    ["/day", "light"],
]);

function theme_name(theme: Theme): string {
    return theme === "dark"
        ? $t({defaultMessage: "Dark theme"})
        : $t({defaultMessage: "Light theme"});
}

// The theme changes once the server's event for the setting arrives.
async function switch_theme(state: AppState, account: Account, theme: Theme): Promise<void> {
    const other = theme === "dark" ? "light" : "dark";
    const message = await send_zcommand(account, `/${theme}`);
    hotkey_feedback(state).show({
        kind: "done",
        title: theme_name(theme),
        // The notice shows plain text, not Markdown.
        text: message.replaceAll("`", ""),
        action: {
            label: theme_name(other),
            run() {
                void report_failure(state, send_zcommand(account, `/${other}`));
            },
        },
    });
}

async function ping(state: AppState, account: Account): Promise<void> {
    const start = performance.now();
    await send_zcommand(account, "/ping");
    const duration_ms = Math.round(performance.now() - start);
    hotkey_feedback(state).show({
        text: $t({defaultMessage: "Ping time: {duration_ms} ms"}, {duration_ms}),
    });
}

// Runs the command that the content is, if it is one. Whether it was
// one, so that it is not sent as a message.
export function run_compose_command(state: AppState, account: Account, content: string): boolean {
    const command = content.trim();
    const theme = theme_commands.get(command);
    if (theme !== undefined) {
        void report_failure(state, switch_theme(state, account, theme));
        return true;
    }
    if (command === "/ping") {
        void report_failure(state, ping(state, account));
        return true;
    }
    return false;
}
