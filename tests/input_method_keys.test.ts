// @vitest-environment jsdom

import {expect, it} from "vitest";

import {install_input_method_keys} from "../src/input_method_keys.ts";

const with_key_code = (code: number): Record<string, number> => ({keyCode: code});

it("keeps an input method's keys from the app", () => {
    install_input_method_keys(window);
    const input = document.createElement("input");
    document.body.append(input);
    const handled: string[] = [];
    input.addEventListener("keydown", (event) => {
        handled.push(event.key);
    });
    const press = (init: KeyboardEventInit): boolean =>
        input.dispatchEvent(
            new KeyboardEvent("keydown", {bubbles: true, cancelable: true, ...init}),
        );

    press({key: "Enter", isComposing: true});
    press({key: "Escape", isComposing: true});
    // As Safari sends the Enter that ends a composition.
    press({key: "Enter", ...with_key_code(229)});
    expect(handled).toEqual([]);

    press({key: "Enter", ...with_key_code(13)});
    press({key: "Escape"});
    expect(handled).toEqual(["Enter", "Escape"]);
});
