import "./notifications_banner.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal} from "solid-js";

import {Button, ButtonLink} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {BellIcon} from "../icons.tsx";
import {
    load_dont_ask_for_notifications,
    save_dont_ask_for_notifications,
} from "../storage/notifications_storage.ts";

import type {NotificationApi} from "./desktop_notifications.ts";

// As the web app's should_show_desktop_notifications_banner: ask
// where the browser can show notifications, the user has not
// answered its prompt yet, and has not said never to ask.
function should_ask(api: NotificationApi | undefined): boolean {
    return (
        api !== undefined && api.permission() === "default" && !load_dont_ask_for_notifications()
    );
}

// The web app's banner asking for permission to show desktop
// notifications, at the top of the main column.
export function NotificationsBanner(props: {api: NotificationApi | undefined}): JSX.Element {
    const [shown, set_shown] = createSignal(should_ask(props.api));
    const [requesting, set_requesting] = createSignal(false);

    async function enable(api: NotificationApi): Promise<void> {
        set_requesting(true);
        try {
            const permission = await api.request_permission();
            // Closing the browser's prompt leaves the permission at
            // "default", so the banner stays to ask again.
            if (permission !== "default") {
                set_shown(false);
            }
        } finally {
            set_requesting(false);
        }
    }

    return (
        <Show when={shown() ? props.api : undefined}>
            {(api) => (
                <section
                    class="notifications-banner"
                    aria-label={$t({defaultMessage: "Desktop notifications"})}
                >
                    <BellIcon class="notifications-banner-icon" />
                    <p class="notifications-banner-message">
                        {$t({
                            defaultMessage:
                                "Zulip needs your permission to enable desktop notifications for important messages.",
                        })}
                    </p>
                    <div class="notifications-banner-actions">
                        <Button
                            variant="primary"
                            size="small"
                            disabled={requesting()}
                            onClick={() => {
                                void enable(api());
                            }}
                        >
                            {$t({defaultMessage: "Enable notifications"})}
                        </Button>
                        <ButtonLink variant="secondary" size="small" href="#settings/notifications">
                            {$t({defaultMessage: "Customize notifications"})}
                        </ButtonLink>
                        <Button
                            variant="secondary"
                            size="small"
                            onClick={() => {
                                set_shown(false);
                            }}
                        >
                            {$t({defaultMessage: "Not now"})}
                        </Button>
                        <Button
                            variant="quiet"
                            size="small"
                            onClick={() => {
                                save_dont_ask_for_notifications();
                                set_shown(false);
                            }}
                        >
                            {$t({defaultMessage: "Never ask on this computer"})}
                        </Button>
                    </div>
                </section>
            )}
        </Show>
    );
}
