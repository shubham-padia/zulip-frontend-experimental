import {createRoot, flush} from "solid-js";
import {afterEach, describe, expect, it, vi} from "vitest";

import {$t} from "../../src/i18n.ts";
import {TrashIcon} from "../../src/icons.tsx";
import {SettingsIconButton} from "../../src/settings/controls/settings_icon_button.tsx";
import {
    SettingsListIntro,
    TaggedText,
    create_row_reorder,
    create_table_sort,
    move_id,
    tag_marker,
} from "../../src/settings/controls/settings_list.tsx";
import {SettingsListHeader} from "../../src/settings/controls/settings_list_header.tsx";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
});

describe("move_id", () => {
    it("moves an id to an index among the others", () => {
        expect(move_id([1, 2, 3], 1, 2)).toEqual([2, 3, 1]);
        expect(move_id([1, 2, 3], 3, 0)).toEqual([3, 1, 2]);
        expect(move_id([1, 2, 3], 2, -1)).toEqual([2, 1, 3]);
        expect(move_id([1, 2, 3], 2, 9)).toEqual([1, 3, 2]);
    });
});

describe("create_table_sort", () => {
    it("sorts by a column, and reverses on a second click", () => {
        const {sort, dispose} = createRoot((dispose) => ({
            sort: create_table_sort<"name" | "url">("name"),
            dispose,
        }));
        const name = sort.column("name");
        const url = sort.column("url");
        expect([sort.key(), sort.direction(), name.sorted, url.sorted]).toEqual([
            "name",
            1,
            "ascending",
            undefined,
        ]);
        name.on_sort();
        flush();
        expect([sort.direction(), name.sorted]).toEqual([-1, "descending"]);
        url.on_sort();
        flush();
        expect([sort.key(), sort.direction(), name.sorted, url.sorted]).toEqual([
            "url",
            1,
            undefined,
            "ascending",
        ]);
        dispose();
    });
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

describe("create_row_reorder", () => {
    it("moves a row with the arrow keys, but not past either end", () => {
        const on_reorder = vi.fn();
        rendered = render_with_app(() => {
            const reorder = create_row_reorder({ids: () => [1, 2], on_reorder});
            return (
                <table>
                    <tbody>
                        <tr>
                            <td>
                                <reorder.Handle id={1} label="Move" />
                            </td>
                        </tr>
                    </tbody>
                </table>
            );
        });
        const handle = rendered.container.querySelector<HTMLButtonElement>(
            ".settings-list-move-handle",
        )!;
        handle.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowUp", bubbles: true}));
        expect(on_reorder).not.toHaveBeenCalled();
        handle.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowDown", bubbles: true}));
        expect(on_reorder).toHaveBeenCalledWith([2, 1]);
    });
});
