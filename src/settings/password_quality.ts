// How strong a password is, by zxcvbn, as in Zulip's web app. zxcvbn
// and its dictionaries are large: load this module with import(), so
// that they stay out of the app's startup.

import {ZxcvbnFactory} from "@zxcvbn-ts/core";
import * as zxcvbn_common from "@zxcvbn-ts/language-common";
import * as zxcvbn_en from "@zxcvbn-ts/language-en";

const zxcvbn = new ZxcvbnFactory({
    translations: zxcvbn_en.translations,
    dictionary: {...zxcvbn_common.dictionary, ...zxcvbn_en.dictionary},
    graphs: zxcvbn_common.adjacencyGraphs,
});

// The organization's rules for passwords.
export type PasswordRules = {
    min_length: number;
    max_length: number;
    min_guesses: number;
};

export type PasswordQuality = {
    // Whether the server takes the password.
    acceptable: boolean;
    // How much of the strength bar is filled, in percent.
    percent: number;
};

export function password_quality(password: string, rules: PasswordRules): PasswordQuality {
    const result = zxcvbn.check(password);
    const acceptable =
        password.length >= rules.min_length &&
        password.length <= rules.max_length &&
        result.guesses >= rules.min_guesses;
    const strength = Math.min(
        // Even if zxcvbn likes a password that is too short, the bar
        // is at most a third full, since the server refuses it.
        acceptable ? 1 : 0.33,
        Math.log(1 + result.crackTimes.offlineSlowHashingXPerSecond.seconds) / 22,
    );
    // The bar never gets empty, so there is always something to see.
    return {acceptable, percent: Math.round(90 * strength + 10)};
}
