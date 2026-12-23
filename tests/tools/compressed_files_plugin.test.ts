// @vitest-environment node

import {mkdtemp, readFile, readdir, rm, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {gunzipSync} from "node:zlib";

import {build} from "vite";
import {expect, it} from "vitest";

import {compressed_files} from "../../tools/compressed_files_plugin.ts";

it("puts a compressed copy beside each larger file of a build", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "compressed-files-"));
    try {
        // Vite adds its list of files to preload late in the build.
        await writeFile(
            path.join(root, "main.js"),
            `import("./large.js").then(console.log);\nconsole.log("${"main ".repeat(400)}");`,
        );
        await writeFile(
            path.join(root, "large.js"),
            `import "./large.css";\nexport default "${"large ".repeat(400)}";`,
        );
        await writeFile(path.join(root, "large.css"), `.a::before{content:"${"b".repeat(2000)}"}`);
        await writeFile(
            path.join(root, "index.html"),
            '<script type="module" src="/main.js"></script>',
        );
        await build({
            root,
            configFile: false,
            logLevel: "silent",
            plugins: [compressed_files()],
        });
        const assets = path.join(root, "dist", "assets");
        const names = await readdir(assets);
        const compressed = names.filter((name) => name.endsWith(".gz"));
        expect(compressed).toHaveLength(3);
        for (const name of compressed) {
            const original = await readFile(path.join(assets, name.replace(/\.gz$/, "")));
            expect(gunzipSync(await readFile(path.join(assets, name)))).toEqual(original);
        }
    } finally {
        await rm(root, {recursive: true});
    }
});
