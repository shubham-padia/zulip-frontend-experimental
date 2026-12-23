import type {JSX} from "@solidjs/web";

import {create_copied_state} from "../../controls/copied_state.ts";
import {$t} from "../../i18n.ts";
import {CheckIcon, CopyIcon} from "../../icons.tsx";
import {error_message} from "../settings_controls.tsx";

import {SettingsIconButton} from "./settings_icon_button.tsx";

// A button that copies text, which it may have to ask the server for,
// and shows a check for a moment after.
export function SettingsCopyButton(props: {
    label: string;
    text: () => string | Promise<string>;
    // Without it, the text stays on screen to copy by hand.
    on_error?: (message: string) => void;
}): JSX.Element {
    const {copied, copy} = create_copied_state();
    return (
        <SettingsIconButton
            label={copied() ? $t({defaultMessage: "Copied!"}) : props.label}
            icon={copied() ? CheckIcon : CopyIcon}
            intent="success"
            on_click={() => {
                void (async () => {
                    try {
                        await copy(await props.text());
                    } catch (error) {
                        props.on_error?.(error_message(error));
                    }
                })();
            }}
        />
    );
}
