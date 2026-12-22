import {createRoot, createSignal, flush} from "solid-js";
import {expect, test} from "vitest";

import {create_form_value} from "../../src/forms/form_value.ts";

test("a change from the server shows unless the field is edited", () => {
    const [server_name, set_server_name] = createSignal("Iago");
    const {name, set_name, dispose} = createRoot((dispose) => {
        const [name, set_name] = create_form_value(server_name);
        return {name, set_name, dispose};
    });
    expect(name()).toBe("Iago");

    set_server_name("Iago the first");
    flush();
    expect(name()).toBe("Iago the first");

    set_name("Edited here");
    flush();
    expect(name()).toBe("Edited here");
    set_server_name("Edited elsewhere");
    flush();
    expect(name()).toBe("Edited here");

    // Once the edit is saved, the field follows the server again.
    set_server_name("Edited here");
    flush();
    set_server_name("Renamed later");
    flush();
    expect(name()).toBe("Renamed later");
    dispose();
});
