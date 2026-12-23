// The current user's navigation views: whether each built-in view of
// the left sidebar is pinned, or hidden in its "Other views" menu. See
// https://zulip.com/api/get-navigation-views,
// https://zulip.com/api/add-navigation-view,
// https://zulip.com/api/edit-navigation-view and
// https://zulip.com/api/remove-navigation-view, new in feature level
// 390. The server's navigation_view events then update the state.

import * as z from "zod/mini";

import type {Account} from "./client.ts";
import {api_request} from "./client.ts";

// The first feature level with navigation views.
export const navigation_views_feature_level = 390;

// A built-in view's configuration, by its fragment, such as
// "narrow/is/mentioned", or a custom view, which also has a name.
export const navigation_view_schema = z.object({
    fragment: z.string(),
    is_pinned: z.boolean(),
    name: z.optional(z.nullable(z.string())),
});
export type NavigationView = z.infer<typeof navigation_view_schema>;

export async function get_navigation_views(
    account: Account,
    signal?: AbortSignal,
): Promise<NavigationView[]> {
    const response = await api_request({
        account,
        method: "GET",
        path: "/navigation_views",
        schema: z.object({navigation_views: z.array(navigation_view_schema)}),
        ...(signal !== undefined && {signal}),
    });
    return response.navigation_views;
}

// Configures a view that has no configuration yet. A built-in view
// has no name.
export async function add_navigation_view(
    account: Account,
    view: {fragment: string; is_pinned: boolean},
    signal?: AbortSignal,
): Promise<void> {
    await api_request({
        account,
        method: "POST",
        path: "/navigation_views",
        params: view,
        schema: z.object({}),
        ...(signal !== undefined && {signal}),
    });
}

export async function update_navigation_view(
    account: Account,
    fragment: string,
    change: {is_pinned: boolean},
    signal?: AbortSignal,
): Promise<void> {
    await api_request({
        account,
        method: "PATCH",
        path: `/navigation_views/${encodeURIComponent(fragment)}`,
        params: change,
        schema: z.object({}),
        ...(signal !== undefined && {signal}),
    });
}

// Removes a view's configuration, which returns a built-in view to
// its default: pinned.
export async function remove_navigation_view(
    account: Account,
    fragment: string,
    signal?: AbortSignal,
): Promise<void> {
    await api_request({
        account,
        method: "DELETE",
        path: `/navigation_views/${encodeURIComponent(fragment)}`,
        schema: z.object({}),
        ...(signal !== undefined && {signal}),
    });
}
