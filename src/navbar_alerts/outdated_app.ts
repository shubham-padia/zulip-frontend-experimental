// Whether the app runs in a browser or desktop app that is too old.

import {known_browser_regex, supported_browser_regex} from "./supported_browsers.ts";

// As the web app's browser_support.is_browser_unsupported_old_version:
// browsers that browserslist does not know get the benefit of the
// doubt.
export function is_browser_unsupported(user_agent: string): boolean {
    return known_browser_regex.test(user_agent) && !supported_browser_regex.test(user_agent);
}

// The first secure version, as DESKTOP_WARNING_VERSION in the
// server's version.py.
const first_secure_desktop_version = [5, 9, 3];

// As the server's is_outdated_desktop_app, whose answer the web app
// gets with its page. "ZulipDesktop" is the app from before 2017.
export function is_desktop_app_insecure(user_agent: string): boolean {
    if (user_agent.startsWith("ZulipDesktop/")) {
        return true;
    }
    const version = /ZulipElectron\/(\d+)\.(\d+)\.(\d+)/.exec(user_agent)?.slice(1).map(Number);
    if (version === undefined) {
        return false;
    }
    for (const [index, secure_part] of first_secure_desktop_version.entries()) {
        const part = version[index] ?? 0;
        if (part !== secure_part) {
            return part < secure_part;
        }
    }
    return false;
}
