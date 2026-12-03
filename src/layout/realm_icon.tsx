// The organization's icon. An organization that has not uploaded
// one gets, from the server, a generated picture (a Gravatar
// identicon or a default avatar); the Frosted look shows its logo
// tile instead: a rounded tile in the accent gradient with the
// organization's initial.

import "./realm_icon.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

// The first letter of the organization's name, as the tile shows it.
export function realm_initial(realm_name: string): string {
    const first = realm_name.trim().codePointAt(0);
    return first === undefined ? "" : String.fromCodePoint(first).toLocaleUpperCase();
}

// Whether an icon URL is the server's generated icon, for where the
// icon source is not known, as from GET /server_settings: Zulip's
// realm_icon.get_realm_icon_url gives a Gravatar identicon, or the
// default avatar, to an organization without an uploaded icon.
export function is_generated_realm_icon_url(icon_url: string): boolean {
    let url: URL;
    try {
        url = new URL(icon_url, "https://example.invalid");
    } catch {
        return false;
    }
    return (
        (url.hostname === "secure.gravatar.com" && url.pathname.startsWith("/avatar/")) ||
        url.pathname.endsWith("/images/default-avatar.png")
    );
}

export function RealmIcon(props: {
    icon_url: string;
    // Whether the organization uploaded its icon; otherwise the tile
    // shows.
    uploaded: boolean;
    realm_name: string;
    class: string;
}): JSX.Element {
    return (
        <Show
            when={props.uploaded}
            fallback={
                <span class={[props.class, "realm-icon-tile"]} aria-hidden="true">
                    {realm_initial(props.realm_name)}
                </span>
            }
        >
            <img class={props.class} src={props.icon_url} alt="" />
        </Show>
    );
}
