// What shows while the app loads, as index.html's, which shows until
// the app's code loads. As in the web app's index.html, it says when
// the browser may be the reason, and offers to reload the page when
// loading takes long.

import type {JSX} from "@solidjs/web";
import {Match, Switch} from "solid-js";

import app_icon from "./favicon.svg";
import {reload_in_place} from "./first_loading_screen.ts";
import {$t} from "./i18n.ts";
import {
    is_browser_unsupported_old_version,
    is_desktop_app_insecure,
} from "./navbar_alerts/outdated_app.ts";
import {$t_jsx} from "./t_jsx.tsx";

function OutdatedAppNote(): JSX.Element {
    return (
        <Switch>
            <Match when={is_desktop_app_insecure(navigator.userAgent)}>
                <p class="app-status-message">
                    {$t_jsx(
                        {
                            defaultMessage:
                                "Because you're using a very old version of the desktop app, Zulip may not load. <z-link>Download the latest version.</z-link>",
                        },
                        {
                            "z-link": (content) => (
                                <a
                                    href="https://zulip.com/apps/"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    {content}
                                </a>
                            ),
                        },
                    )}
                </p>
            </Match>
            <Match when={is_browser_unsupported_old_version(navigator.userAgent)}>
                <p class="app-status-message">
                    {$t({
                        defaultMessage:
                            "Because you're using an unsupported or very old browser, Zulip may not load.",
                    })}
                </p>
            </Match>
        </Switch>
    );
}

export function LoadingScreen(): JSX.Element {
    return (
        <div class="app-status">
            <img class="app-loading-icon" src={app_icon} alt="" />
            <p class="app-status-message" role="status">
                {$t({defaultMessage: "Loading…"})}
            </p>
            <OutdatedAppNote />
            <p class="app-status-message app-loading-hint">
                {$t_jsx(
                    {
                        defaultMessage:
                            "If this message does not go away, try <z-link>reloading</z-link> the page.",
                    },
                    {
                        "z-link": (content) => (
                            <a href="" onClick={reload_in_place}>
                                {content}
                            </a>
                        ),
                    },
                )}
            </p>
        </div>
    );
}
