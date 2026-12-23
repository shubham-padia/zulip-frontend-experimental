/// <reference types="node" />

import solid from "@solidjs/vite-plugin";
import type {HttpProxy, Plugin, ProxyOptions} from "vite";
import {defineConfig} from "vitest/config";

import {compressed_files} from "./tools/compressed_files_plugin.ts";
import {css_minifier_options, css_target} from "./tools/css_target.ts";
import {indexed_selectors} from "./tools/indexed_selectors.ts";
import {server_pages} from "./tools/server_pages_plugin.ts";

// The Zulip server that the dev server forwards API and media
// requests to. Defaults to the local development server started by
// tools/dev-server.
const zulip_server_url = process.env["ZULIP_SERVER_URL"] ?? "http://localhost:9991";

// Paths served by the Zulip server rather than by this client.
// Forwarding them keeps the client and the server on one origin, as
// they will be in production, so no CORS is needed.
const zulip_server_paths = [
    // Pages for accounts and organizations.
    "/account/two_factor/",
    "/accounts/",
    "/complete/",
    "/digest/",
    "/join/",
    "/login/",
    "/new/",
    "/reactivate/",
    "/realm/",
    "/register/",
    // Other pages that the app links to.
    "/activity",
    "/billing/",
    "/config-error/",
    "/help/",
    "/integrations/",
    "/plans/",
    "/policies/",
    "/self-hosted-billing/",
    "/stats",
    "/upgrade/",
    "/api/",
    "/avatar/",
    // The OAuth flows of call providers, which open in a popup.
    "/calls/",
    "/external_content/",
    "/json/",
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

// The server refuses forms and API requests from other origins, going
// by the Origin and Referer headers, and to it this dev server is
// one. Requests from this dev server's own pages get the server's
// origin; any other origin is left for the server to refuse.
function forward_own_origin(proxy: HttpProxy.ProxyServer): void {
    proxy.on("proxyReq", (proxy_request, request) => {
        const port = request.socket.localPort;
        const own_origins = new Set([`http://localhost:${port}`, `http://127.0.0.1:${port}`]);
        const {origin, referer} = request.headers;
        if (origin !== undefined && own_origins.has(origin)) {
            proxy_request.setHeader("Origin", new URL(zulip_server_url).origin);
        }
        if (referer !== undefined && own_origins.has(new URL(referer).origin)) {
            proxy_request.setHeader("Referer", `${new URL(zulip_server_url).origin}/`);
        }
    });
}

const zulip_server_proxy: ProxyOptions = {
    target: zulip_server_url,
    // The server picks the organization from the Host header, so send
    // the server's own host name.
    changeOrigin: true,
    configure: forward_own_origin,
    // Redirects within the server stay on this origin.
    autoRewrite: true,
};

const solid_conditions = ["browser", "development", "module", "import"];

export default defineConfig({
    plugins: [solid(), preload_app(), server_pages(), indexed_selectors(), compressed_files()],
    css: {lightningcss: css_minifier_options},
    build: {
        // One stylesheet, so that rules keep their order, which code
        // loaded later would change.
        cssCodeSplit: false,
        cssTarget: css_target,
    },
    server: {
        port: 9900,
        strictPort: true,
        proxy: {
            ...Object.fromEntries(zulip_server_paths.map((path) => [path, zulip_server_proxy])),
            // The server's own home page, which this client replaces.
            // tools/nginx/zulip-frontend.conf does the same.
            "/zulip-web-app": {
                ...zulip_server_proxy,
                rewrite: (path) => path.replace("/zulip-web-app", "/"),
            },
        },
    },
    test: {
        setupFiles: ["tests/support/solid_diagnostics.ts", "tests/support/page_crypto.ts"],
        // Each test file starts afresh, in a context of its own in a
        // process that goes on to the next file, which takes less
        // than half the time of a process for each file.
        pool: "vmForks",
        // Node loads these packages' CommonJS files, which fail in
        // such a context.
        server: {deps: {inline: [/@zxcvbn-ts/]}},
        coverage: {
            include: ["src/**"],
        },
        projects: [
            {
                // Most data and logic needs no page, and making one
                // takes longer than most of these tests. A test here
                // that does need one says so in its first line, with
                // "@vitest-environment jsdom".
                extends: true,
                // Without a page, packages give their code for servers,
                // where Solid's signals and stores do not update.
                resolve: {conditions: solid_conditions},
                ssr: {resolve: {conditions: solid_conditions, mainFields: ["module", "main"]}},
                test: {
                    name: "data",
                    include: ["tests/**/*.test.ts"],
                    exclude: ["tests/tools/**"],
                    environment: "node",
                },
            },
            {
                // The tools run Node's own programs, such as a build,
                // which need a process rather than a context.
                extends: true,
                test: {
                    name: "tools",
                    include: ["tests/tools/**/*.test.ts"],
                    environment: "node",
                    pool: "forks",
                },
            },
            {
                extends: true,
                test: {
                    name: "components",
                    include: ["tests/**/*.test.tsx"],
                    environment: "jsdom",
                },
            },
        ],
    },
});
