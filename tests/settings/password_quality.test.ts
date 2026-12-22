import {expect, it} from "vitest";

import {password_quality} from "../../src/settings/password_quality.ts";

const rules = {min_length: 6, max_length: 100, min_guesses: 10000};

it("rates a password by how hard it is to guess", () => {
    expect(password_quality("", rules)).toEqual({acceptable: false, percent: 10});
    expect(password_quality("password1", rules).acceptable).toBe(false);
    const strong = password_quality("violin otter cascade 42", rules);
    expect(strong.acceptable).toBe(true);
    expect(strong.percent).toBeGreaterThan(80);
});

it("does not accept a strong password of the wrong length", () => {
    const password = "xK9#qLw2!vTz";
    expect(password_quality(password, rules).acceptable).toBe(true);
    for (const limits of [{min_length: 20}, {max_length: 8}]) {
        expect(password_quality(password, {...rules, ...limits})).toEqual({
            acceptable: false,
            percent: 40,
        });
    }
});
