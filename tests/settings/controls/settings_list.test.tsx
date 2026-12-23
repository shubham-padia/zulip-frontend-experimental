import {afterEach, describe, expect, it, vi} from "vitest";

import {$t} from "../../../src/i18n.ts";
import {TrashIcon} from "../../../src/icons.tsx";
import {SettingsIconButton} from "../../../src/settings/controls/settings_icon_button.tsx";
import {
    SettingsListIntro,
    TaggedText,
    tag_marker,
} from "../../../src/settings/controls/settings_list.tsx";
import {SettingsListHeader} from "../../../src/settings/controls/settings_list_header.tsx";
import type {RenderedApp} from "../../fixtures/render_with_app.tsx";
import {render_with_app} from "../../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
});

describe("settings list parts", () => {
    it("draw the intro, header, icon buttons and tagged text", () => {
        const on_click = vi.fn();
        rendered = render_with_app(() => (
            <>
                <SettingsListIntro>
                    <TaggedText
                        text={$t(
                            {defaultMessage: "See the <z-link>help center</z-link>."},
                            {"z-link": tag_marker},
                        )}
                        render={(chunk) => <a href="/help">{chunk}</a>}
                    />
                </SettingsListIntro>
                <SettingsListHeader title="Linkifiers">
                    <SettingsIconButton
                        label="Delete"
                        icon={TrashIcon}
                        intent="danger"
                        on_click={on_click}
                    />
                </SettingsListHeader>
                <SettingsListHeader title="Empty" />
            </>
        ));
        const {container} = rendered;
        expect(container.querySelector(".settings-list-intro")!.textContent).toBe(
            "See the help center.",
        );
        expect(container.querySelector("a")!.textContent).toBe("help center");
        const button = container.querySelector<HTMLButtonElement>(".settings-icon-button")!;
        expect(button.classList).toContain("settings-icon-button-danger");
        expect(button.getAttribute("aria-label")).toBe("Delete");
        button.click();
        expect(on_click).toHaveBeenCalledOnce();
        expect(container.querySelectorAll(".settings-list-header-controls")).toHaveLength(1);
    });
});
