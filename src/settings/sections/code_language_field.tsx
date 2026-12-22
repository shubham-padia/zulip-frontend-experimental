// The choice of a default language for code blocks, as zulip/zulip's
// combined_code_language_options (Apache-2.0), for the organization
// and for each channel.

import type {JSX} from "@solidjs/web";
import {createMemo} from "solid-js";
import * as z from "zod/mini";

import {$t} from "../../i18n.ts";
import pygments_data from "../../typeahead/pygments_data.json";
import {SettingsDropdown} from "../controls/settings_dropdown.tsx";
import {code_block_language_options} from "../realm_settings_data.ts";
import {SettingsField} from "../settings_controls.tsx";

import {use_realm_setting} from "./realm_section_shared.tsx";

const realm_playgrounds_schema = z.array(z.object({pygments_language: z.string()}));

export function CodeLanguageField(props: {
    id: string;
    // A Pygments or code playground language, or "" for none.
    value: string;
    disabled?: boolean;
    on_change: (language: string) => void;
}): JSX.Element {
    const playgrounds = use_realm_setting("realm_playgrounds", realm_playgrounds_schema, []);
    const options = createMemo(() =>
        code_block_language_options(
            playgrounds().map((playground) => playground.pygments_language),
            Object.keys(pygments_data.langs),
        ),
    );
    return (
        <SettingsField
            label={$t({defaultMessage: "Default language for code blocks"})}
            for_id={props.id}
        >
            <SettingsDropdown
                id={props.id}
                value={props.value}
                options={options()}
                disabled={props.disabled === true}
                on_change={props.on_change}
            />
        </SettingsField>
    );
}
