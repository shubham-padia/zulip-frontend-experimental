// The Welcome Bot message that invited users get, which an
// administrator may change in the invite dialog.

import type {JSX} from "@solidjs/web";
import type {Accessor} from "solid-js";
import {Show, createSignal, createUniqueId} from "solid-js";

import {TextArea, text_area_formats} from "../controls/text_area.tsx";
import {create_form_value} from "../forms/form_value.ts";
import {$t} from "../i18n.ts";
import {use_app} from "../state/app_context.ts";
import {is_organization_admin} from "../state/permissions.ts";

import {InviteCheckbox} from "./invite_checkbox.tsx";

type InviteWelcome = {
    // The organization's own message, or "".
    realm_welcome: () => string;
    use_realm_welcome: Accessor<boolean>;
    set_use_realm_welcome: (use: boolean) => void;
    send_custom_welcome: Accessor<boolean>;
    set_send_custom_welcome: (send: boolean) => void;
    welcome_text: Accessor<string>;
    set_welcome_text: (text: string) => void;
    shows_welcome_text: () => boolean;
    // The message for this invitation, if it is not the
    // organization's usual one.
    custom_text: () => string | undefined;
};

export function create_invite_welcome(): InviteWelcome {
    const {state} = use_app();
    const realm_welcome = (): string => state.realm.realm_welcome_message_custom_text;
    // With a default message, whether to send it; without, whether
    // to send a custom one.
    const [use_realm_welcome, set_use_realm_welcome] = createSignal(true);
    const [send_custom_welcome, set_send_custom_welcome] = createSignal(false);
    const [welcome_text, set_welcome_text] = create_form_value(realm_welcome);
    const shows_welcome_text = (): boolean =>
        realm_welcome() === "" ? send_custom_welcome() : !use_realm_welcome();
    const custom_text = (): string | undefined => {
        const text = welcome_text().trim();
        return is_organization_admin(state) &&
            shows_welcome_text() &&
            (text !== "" || realm_welcome() !== "")
            ? text
            : undefined;
    };
    return {
        realm_welcome,
        use_realm_welcome,
        set_use_realm_welcome,
        send_custom_welcome,
        set_send_custom_welcome,
        welcome_text,
        set_welcome_text,
        shows_welcome_text,
        custom_text,
    };
}

export function InviteWelcomeField(props: {welcome: InviteWelcome}): JSX.Element {
    const id = createUniqueId();
    return (
        <div class="create-channel-field">
            <Show
                when={props.welcome.realm_welcome() !== ""}
                fallback={
                    <InviteCheckbox
                        class="invite-custom-welcome"
                        checked={props.welcome.send_custom_welcome()}
                        on_change={props.welcome.set_send_custom_welcome}
                    >
                        {$t({defaultMessage: "Send a custom Welcome Bot message"})}
                    </InviteCheckbox>
                }
            >
                <InviteCheckbox
                    checked={props.welcome.use_realm_welcome()}
                    on_change={props.welcome.set_use_realm_welcome}
                >
                    {$t({
                        defaultMessage:
                            "Send the default Welcome Bot message configured for this organization",
                    })}
                </InviteCheckbox>
            </Show>
            <Show when={props.welcome.shows_welcome_text()}>
                <label class="create-channel-label" for={id}>
                    {$t({defaultMessage: "Message text"})}
                </label>
                <TextArea
                    formats={text_area_formats}
                    id={id}
                    class="invite-welcome-text"
                    rows={3}
                    maxlength={8000}
                    value={props.welcome.welcome_text()}
                    on_input={props.welcome.set_welcome_text}
                />
            </Show>
        </div>
    );
}
