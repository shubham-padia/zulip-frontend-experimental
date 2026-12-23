import {render} from "@solidjs/web";
import {flush} from "solid-js";
import {afterEach, expect, it, vi} from "vitest";

import {IconButton, IconButtonLink} from "../../src/controls/icon_button.tsx";
import {CloseIcon} from "../../src/icons.tsx";

let dispose: (() => void) | undefined;

afterEach(() => {
    dispose?.();
    dispose = undefined;
    document.body.replaceChildren();
});

it("names its action, and tells it in a tooltip", () => {
    const on_click = vi.fn();
    dispose = render(
        () => (
            <>
                <IconButton label="Close" icon={CloseIcon} size="large" onClick={on_click} />
                <IconButton label="Delete" tooltip="Delete draft" icon={CloseIcon} tone="danger" />
                <IconButton label="Copy" tooltip={false} icon={CloseIcon} disabled />
                <IconButtonLink label="Back" icon={CloseIcon} href="#inbox" />
            </>
        ),
        document.body,
    );
    flush();
    const [close, remove, copy] = document.querySelectorAll("button");
    expect(close!.type).toBe("button");
    expect(close!.getAttribute("aria-label")).toBe("Close");
    expect(close!.dataset["tooltip"]).toBe("Close");
    expect(close!.classList.contains("icon-button-large")).toBe(true);
    close!.click();
    expect(on_click).toHaveBeenCalledOnce();
    expect(remove!.getAttribute("aria-label")).toBe("Delete");
    expect(remove!.dataset["tooltip"]).toBe("Delete draft");
    expect(copy!.dataset["tooltip"]).toBeUndefined();
    expect(copy!.disabled).toBe(true);
    expect(document.querySelector("a")!.getAttribute("href")).toBe("#inbox");
});
