// Compresses the build's files as well as gzip can, once, for nginx's
// gzip_static. What nginx compresses for each request is larger, as it
// has less time.

import {readFile, readdir, writeFile} from "node:fs/promises";
import path from "node:path";
import {promisify} from "node:util";
import {gzip} from "node:zlib";

import type {Plugin} from "vite";

const compress = promisify(gzip);

// Smaller ones save nothing: they fit in one packet either way.
const MIN_BYTES = 1000;

export function compressed_files(): Plugin {
    return {
        name: "compressed-files",
        apply: "build",
        // Other plugins still change the files before they are written.
        async writeBundle({dir}) {
            if (dir === undefined) {
                return;
            }
            const assets = path.join(dir, "assets");
            const file_names = (await readdir(assets)).filter((name) =>
                /\.(?:js|css|svg)$/.test(name),
            );
            await Promise.all(
                file_names.map(async (name) => {
                    const file = path.join(assets, name);
                    const content = await readFile(file);
                    if (content.length >= MIN_BYTES) {
                        await writeFile(`${file}.gz`, await compress(content, {level: 9}));
                    }
                }),
            );
        },
    };
}
