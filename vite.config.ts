/// <reference types="node" />

import solid from "@solidjs/vite-plugin";
import type {Plugin} from "vite";
import {defineConfig} from "vitest/config";

// The Zulip server that the dev server forwards API and media
// requests to. Defaults to the local development server started by
// tools/dev-server.
const zulip_server_url = process.env["ZULIP_SERVER_URL"] ?? "http://localhost:9991";

// Paths served by the Zulip server rather than by this client.
// Forwarding them keeps the client and the server on one origin, as
// they will be in production, so no CORS is needed.
const zulip_server_paths = [
    "/api/",
    "/avatar/",
    // The OAuth flows of call providers, which open in a popup.
    "/calls/",
    "/external_content/",
    "/static/",
    "/thumbnail",
    "/user_avatars/",
    "/user_uploads/",
];

// The page's first script imports the app's code only when it runs.
// This makes the browser load that code from the start.
function preload_app(): Plugin {
    return {
        name: "preload-app",
        apply: "build",
        transformIndexHtml: {
            order: "post",
            handler(html, {bundle = {}}) {
                const file_names = new Set<string>();
                const add = (file_name: string): void => {
                    const chunk = bundle[file_name];
                    if (chunk?.type !== "chunk" || file_names.has(file_name)) {
                        return;
                    }
                    file_names.add(file_name);
                    for (const imported of chunk.imports) {
                        add(imported);
                    }
                };
                for (const chunk of Object.values(bundle)) {
                    if (
                        chunk.type === "chunk" &&
                        chunk.facadeModuleId?.endsWith("/src/render_app.tsx") === true
                    ) {
                        add(chunk.fileName);
                    }
                }
                // Vite already lists what the first script imports.
                return [...file_names]
                    .filter((file_name) => !html.includes(`"/${file_name}"`))
                    .map((file_name) => ({
                        tag: "link",
                        attrs: {rel: "modulepreload", crossorigin: true, href: `/${file_name}`},
                        injectTo: "head",
                    }));
            },
        },
    };
}

export default defineConfig({
    plugins: [solid(), preload_app()],
    build: {
        // One stylesheet, so that rules keep their order, which code
        // loaded later would change.
        cssCodeSplit: false,
    },
    server: {
        port: 9900,
        strictPort: true,
        proxy: Object.fromEntries(
            zulip_server_paths.map((path) => [
                path,
                {
                    target: zulip_server_url,
                    // The server picks the organization from the Host
                    // header, so send the server's own host name.
                    changeOrigin: true,
                },
            ]),
        ),
    },
    test: {
        include: ["tests/**/*.test.{ts,tsx}"],
        setupFiles: ["tests/support/solid_diagnostics.ts"],
        environment: "jsdom",
        coverage: {
            include: ["src/**"],
        },
    },
});
