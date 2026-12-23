import {expect, it} from "vitest";

import {read_channel_folders} from "../../../src/settings/api/channel_folders.ts";

it("reads channel folders in order, or undefined from an older server", () => {
    const folder = (id: number, order?: number): Record<string, unknown> => ({
        id,
        name: `Folder ${id}`,
        description: "",
        rendered_description: "",
        is_archived: false,
        ...(order !== undefined && {order}),
    });
    expect(
        read_channel_folders({
            channel_folders: [folder(1, 2), folder(2, 0), folder(3, 2)],
        })?.map((item) => item.id),
    ).toEqual([2, 1, 3]);
    expect(
        read_channel_folders({channel_folders: [folder(5), folder(4)]})?.map((item) => item.id),
    ).toEqual([4, 5]);
    expect(read_channel_folders({})).toBeUndefined();
});
