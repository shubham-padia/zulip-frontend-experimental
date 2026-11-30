# Zulip new frontend

A modern, reactive web client for [Zulip](https://zulip.com).

This is a client-only project. It talks to an unmodified Zulip server
through the documented [REST API](https://zulip.com/api/) and
[real-time events system](https://zulip.com/api/real-time-events),
with no server, database or API changes.

## Status

Early planning. The UI framework, build tooling and visual design
have not been chosen yet. There is no application code.

## Contributing

We follow Zulip's own engineering standards. Before contributing,
read:

- [`AGENTS.md`](AGENTS.md): how to work in this repository (for
  people and AI agents alike).
- [`docs/agents/rules/`](docs/agents/rules/): path-specific rules
  for the server API, frontend code, CSS, testing and manual UI
  checks.

Commit messages use Zulip's format (`area: Imperative sentence.`).
Check them with [gitlint](https://jorisroovers.com/gitlint/), which
reads `.gitlint`.

## License

To be decided. Parts of `AGENTS.md` and `docs/agents/` are adapted from
[zulip/zulip](https://github.com/zulip/zulip), licensed under the
Apache License 2.0.
