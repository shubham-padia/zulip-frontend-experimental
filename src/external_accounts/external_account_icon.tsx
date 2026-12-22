// The icon of a site that a custom profile field names an account
// on, as zulip/zulip's default_external_account_icon.hbs
// (Apache-2.0). Sites that an organization adds itself have none.

import "./external_account_icon.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

const icon_urls = new Map(
    Object.entries(
        import.meta.glob<string>("./icons/*.svg", {
            query: "?no-inline",
            import: "default",
            eager: true,
        }),
    ).map(([file, url]) => [file.replace(/^\.\/icons\/(.*)\.svg$/, "$1"), url]),
);

export function ExternalAccountIcon(props: {subtype: string | undefined}): JSX.Element {
    return (
        <Show when={props.subtype !== undefined && icon_urls.get(props.subtype)}>
            {(url) => (
                <span
                    class="external-account-icon"
                    style={{"--external-account-icon": `url("${url()}")`}}
                    aria-hidden="true"
                />
            )}
        </Show>
    );
}
