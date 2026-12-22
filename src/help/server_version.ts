// The server's version, as zulip/zulip's web/src/gear_menu_util.ts
// (Apache-2.0) describes it to users.

import {$t} from "../i18n.ts";

export function server_version_text(version: string, merge_base: string): string {
    if (version.endsWith("-dev+git")) {
        return $t({defaultMessage: "Zulip Server dev environment"});
    }
    // A server whose merge base differs from its version is a fork,
    // named after the version of Zulip it was forked from.
    if (merge_base !== "" && merge_base !== version) {
        const display_version = merge_base
            .replace(/\+git.*/, "")
            .replace(/(-beta\d+).*/, "$1")
            .replace(/-dev.*/, "-dev");
        return $t({defaultMessage: "Zulip Server {display_version} (modified)"}, {display_version});
    }
    // One of Zulip's maintenance branches, such as 11.x.
    if (version.includes("+git")) {
        return $t(
            {defaultMessage: "Zulip Server {display_version} (patched)"},
            {display_version: version.replace(/\+git.*/, "")},
        );
    }
    return $t(
        {defaultMessage: "Zulip Server {display_version}"},
        {display_version: version.replace(/-dev.*/, "-dev")},
    );
}
