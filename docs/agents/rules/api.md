---
paths:
  - "src/api/**"
  - "src/**/events*"
  - "tests/api/**"
---

# Talking to the Zulip server

This client uses only the documented Zulip API
(<https://zulip.com/api/>, source of truth `zerver/openapi/zulip.yaml`
in zulip/zulip). We never change the server.

## Startup and events

- Start with one `POST /register`. It returns initial state and a
  `queue_id` atomically, so never stitch initial state together from
  separate GETs.
- Request only the `event_types` and `fetch_event_types` the client
  uses.
- Declare every modern `client_capabilities` the client supports
  (for example `bulk_message_deletion`,
  `user_avatar_url_field_optional`, `user_list_incomplete`,
  `archived_channels`, `empty_topic_name`,
  `simplified_presence_events`, `include_deactivated_groups`,
  `individual_emoji_changes`) and handle the data shapes they unlock.
- Long-poll `GET /events` with `last_event_id`. Expect a heartbeat
  every minute. On `BAD_EVENT_QUEUE_ID`, re-initialize from a fresh
  `register`.
- Handle `restart` and `web_reload_client` events. Preserve drafts and
  view state, and spread reloads with jitter.
- Stores are updated in one place, from the event dispatcher. Every
  piece of UI must update live from events.
- Message history comes from `GET /messages` after the rest of the UI
  is drawn. Unread counts come from `unread_msgs` in `register`.

## Authentication

- The browser authenticates with the server's HttpOnly session cookie,
  as the web app does. Never store an API key or password in the
  browser.
- A signed-in user's requests go to `/json/`, which has the endpoints
  of `/api/v1/`. `api_request` picks the prefix and adds the CSRF
  token, so make every request through it.
- When the server says that the session is gone, everything shown may
  belong to another user. `watch_session` starts the page afresh.
  Never fetch a new CSRF token and carry on.
- The server's own home page, at `/zulip-web-app`, is what keeps a
  session alive and asks for new terms of service.
  `src/state/session_renewal.ts` loads it once a day, and keeps the
  few things that only that page tells about the server, as
  `state.page_params`.

## Data and compatibility

- Validate every response and event with `zod/mini` schemas at the
  boundary. No unchecked casts.
- Gate behavior on `zulip_feature_level`, never on version strings.
  Every API change in the [API changelog](https://zulip.com/api/changelog)
  names its feature level.
- Check an error's `code`, never its translated `msg`.
- Treat `ignored_parameters_unsupported` in a response as a bug signal
  during development.
- Respect `X-RateLimit-*` headers; back off exponentially on failures
  and reconnects.
- Identify the client with its own client name in requests.

## Rendering server content

- `rendered_content` is HTML rendered and sanitized by the server.
  Post-process it (mentions, timestamps, spoilers, code blocks) but
  never re-render Markdown, except for local echo.
- Local echo: show sent messages immediately with a temporary float
  ID (highest known ID + 0.01), send `queue_id` and `local_id`, and
  reconcile with the server's copy, including failure and retry.

## Behavior to preserve from the current web app

- Hash URLs (`#narrow/channel/42-android/topic/fun`, `#settings/...`,
  `#channels/...`) keep working, and drive back and forward.
- Narrow operators and semantics match the server and `web/src/filter.ts`.
- The selected message and initial scroll position follow the rules
  in Zulip's [pointer docs](https://zulip.readthedocs.io/en/latest/subsystems/pointer.html).
- The message feed is windowed or virtualized (the current app keeps
  at most 250 messages in the DOM) and stays smooth with 10,000s of
  messages.
- Presence polling is about 36% of server requests; poll no more
  often than the current web app.
