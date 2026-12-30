---
paths:
  - "src/**"
  - "tests/**"
---

# Frontend code

Adapted from zulip/zulip `.claude/rules/frontend.md` (Apache-2.0).

- TypeScript only. Use `const` or `let`, never `var`.
- Prefer modern ECMAScript primitives over lodash, keeping in mind
  the supported browsers (`baseline widely available`).
- No inline event handler attributes; use the framework's event
  bindings or delegation.
- Guard DOM access so code also runs in the Node unit-test
  environment. Check that an element exists before using it.
- Use class or ID selectors, not bare tag or attribute selectors. If
  no suitable class exists, add one.
- Validate every server payload (register state, events, REST
  responses) with `zod/mini` schemas at the boundary.
- Stores are updated only from the event dispatcher. UI code reads
  stores; it never patches server data directly, except for local
  echo, which is reconciled with the server's copy.
- Tag every user-facing string for translation with a literal
  `defaultMessage`. Never concatenate translated fragments.
- Escape user-supplied text. Insert raw HTML only for server-rendered
  `rendered_content` and HTML-safe translation helpers.

- When you change how URL hashes work, test every way to get there:
  a click on a link, back and forward, a move within an overlay, a
  reload of the page, and a reload that the server asks for.

## Solid

The app uses Solid 2, whose rules differ from Solid 1's; check the
current docs rather than older examples. ESLint, and the unit tests
through Solid's own diagnostics, catch most mistakes with these.

- Never destructure `props`, or copy a prop or signal into a `const`
  in a component's body: the copy goes stale. Read it where it is
  used, or wrap it in a function.
- Derive values with a function, or `createMemo` when the work is
  costly or many places read it. Never set one signal from another
  in an effect: a signal that starts again with something else is
  `createSignal(() => ...)`, which reads that and returns the first
  value.
- `createEffect(compute, apply)` is for the world outside Solid, such
  as the DOM, timers and requests. Read signals in `compute` only,
  and return a cleanup function from `apply`.
- Use `onSettled` for what needs the component's elements, and return
  its cleanup.
- Use `untrack` only where a value should be read once, with a comment
  that says why. A form's first value is `create_form_value`.
- Pass conditional classes as an array or object to `class`. Use
  `merge` and `omit` for defaults and rest props.
- Update a store by changing its draft in place, not by replacing an
  object with a copy. A long list that was just fetched is the
  exception: set it in one step, as each write has a cost.

## Speed

An organization can have tens of thousands of people and thousands of
channels, and a phone is slow. Choose the simple design first. Add
code for speed only where a measurement shows a large gain, and prefer
to do less work over doing it later or in the background.

- Never go through every person, channel or message for each key,
  row or event. Look things up by id, or by name with
  `src/state/find_by_name.ts`.
- Where everyone has to be read, such as to sort or search them, read
  `plain_users(state)` and the others in `src/state/plain_state.ts`.
- Draw a list that may be long with `LazyRows`, and nothing that is
  hidden when the app starts.
- Don't read sizes, such as `window.innerHeight`, while rows are drawn.

## Shared components and helpers

Look here before writing a control or a helper, and `git grep` for
others. If the shared one lacks something, add it there. Move code to
a shared place once a second part of the app needs it.

| For                                                       | Use                                                                              |
| --------------------------------------------------------- | -------------------------------------------------------------------------------- |
| A button with text, or a link that looks like one         | `Button`, `ButtonLink` in `src/controls/button.tsx`                              |
| The icon of a view, a channel or a direct message         | `navigation_icons`, `ChannelIcon` in `src/icons.tsx`                             |
| A channel's icon beside its name, on a tile               | the class `channel-sign` in `src/icons.css`, with `--color-channel` around it    |
| Zulip's colors for a channel to choose from               | `ChannelColorTiles` in `src/channels/channel_color_tiles.tsx`                    |
| A button that is only an icon, to close, clear or delete  | `IconButton`, `IconButtonLink` in `src/controls/icon_button.tsx`                 |
| Icon buttons that belong together                         | the class `icon-button-strip` in `src/controls/icon_button.css` around them      |
| The picture of a person, or their initials                | `UserPicture` in `src/user_picture/user_picture.tsx`                             |
| The pictures of the people in a direct message            | `ConversationPictures` in `src/conversation_pictures.tsx`                        |
| The label of a guest or bot, beside the name              | `PersonLabel` in `src/controls/person_label.tsx`                                 |
| A field that filters the list below it                    | `FilterField` in `src/controls/filter_field.tsx`                                 |
| A button that turns a filter on or off                    | `FilterChip` in `src/controls/filter_chip.tsx`                                   |
| The names in such a list, with the match in bold          | `MatchedText` in `src/typeahead/matched_text.tsx`                                |
| A button that copies text                                 | `CopyButton` in `src/controls/copy_button.tsx`; `create_copied_state` for others |
| A key, a link or an address to copy                       | `CopyField` in `src/controls/copy_field.tsx`                                     |
| Waiting, or how far something with a known length is      | `Spinner`, `ProgressRing` in `src/controls/`                                     |
| A link to an article in the help center                   | `HelpLink` in `src/controls/help_link.tsx`                                       |
| A form field and its label                                | the classes in `src/controls/field.css`                                          |
| What is wrong with a field, or follows from its value     | `NotedField` in `src/controls/noted_field.tsx`                                   |
| A channel to choose in a dialog, from an open list        | `ChannelChoiceList` in `src/channels/channel_choice_list.tsx`                    |
| A dialog with a form, or to confirm an action             | `FormDialog` in `src/layout/dialog.tsx`                                          |
| A dialog that shows something                             | `Dialog` in `src/layout/dialog.tsx`                                              |
| Files dropped anywhere on a dialog                        | `on_drop_files` of `Modal` and the dialogs made with it                          |
| A full-screen overlay                                     | `OverlayModal` in `src/layout/overlay_modal.tsx`                                 |
| A click on the backdrop of an overlay without `Modal`     | `create_backdrop_click` in `src/layout/backdrop_click.ts`                        |
| A menu or card beside a button                            | `Popover` in `src/popovers/popover.tsx`                                          |
| A question that a menu asks                               | `PopoverConfirm` in `src/popovers/popover_confirm.tsx`                           |
| The members of something, to find, add and remove         | `MemberFinder` in `src/member_table/member_finder.tsx`                           |
| Who has a permission, and changing it                     | `PermissionRule` in `src/permission_rule/permission_rule.tsx`                    |
| A menu's choices, one of them checked                     | `PopoverChoices` in `src/popovers/popover_choices.tsx`                           |
| A button that opens such a menu                           | `ChoiceMenuButton` in `src/popovers/choice_menu_button.tsx`                      |
| Tabs, with or without URLs                                | `Tabs`, `TabLinks` in `src/layout/`                                              |
| A number between a minus and a plus button                | the classes in `src/controls/stepper.css`                                        |
| A pane whose fields and cards are white on gray           | the class `gray-ground` in `src/styles/app_variables.css`                        |
| One of a few values, side by side                         | `SegmentedChoice` in `src/layout/`                                               |
| A tooltip                                                 | the `data-tooltip` attributes of `src/tooltips/tooltip_layer.tsx`, never `title` |
| A tooltip with more than text and keys                    | `create_tooltip` in `src/tooltips/tooltip.tsx`                                   |
| The keys of a menu that can't be a `Popover`              | `move_menu_focus` in `src/popovers/menu_keys.ts`                                 |
| A short message after an action                           | `hotkey_feedback(state).show()`, or `Toast` in `src/controls/toast.tsx`          |
| A form for a day and a time                               | `DateTimePicker` in `src/controls/date_time_picker.tsx`                          |
| A field for several lines of text                         | `TextArea` in `src/controls/text_area.tsx`                                       |
| The settings overlay's controls and dialogs               | `src/settings/settings_controls.tsx`, `src/settings/controls/`                   |
| The text of a failed request, and errors to show as is    | `error_text` and `UserError` in `src/api/error_text.ts`                          |
| A request a button sends, with its error beside it        | `create_request` in `src/create_request.ts`                                      |
| Saying why an action from a menu or view failed           | `report_failure` in `src/hotkeys/report_failure.ts`                              |
| Many requests in a row, which the server may slow down    | `send_when_allowed` in `src/state/retry.ts`                                      |
| Whether the user may do something                         | `src/state/permissions.ts`                                                       |
| People or a channel by name                               | `src/state/find_by_name.ts`                                                      |
| A list with many rows                                     | `LazyRows` in `src/views/lazy_rows.tsx`                                          |
| What a view without anything to list shows                | `EmptyState` in `src/views/empty_state.tsx`                                      |
| A list without rows, within a page that shows more        | `EmptyList` in `src/views/empty_state.tsx`                                       |
| The person, channel or search that an empty view is about | `src/message_feed/empty_narrow_cards.tsx`                                        |
| A picture, a title and the way on, in the middle          | `CenteredPage` in `src/views/centered_page.tsx`                                  |
| What a link that leads nowhere, or a failure, shows       | `ErrorPage` in `src/views/error_page.tsx`                                        |
| Keeping an error while a view is drawn to that view       | `ViewErrorBoundary` in `src/views/view_error_boundary.tsx`                       |
| What to do next in such a view, each a row                | `src/views/next_steps.tsx`                                                       |
| Topic names and keys                                      | `src/topics.ts`                                                                  |
| Days and durations                                        | `src/dates.ts`                                                                   |
| The time now, kept up to date                             | `create_clock` in `src/clock.ts`                                                 |
| Opening a view from code                                  | `src/routing/open_view.ts`                                                       |
| A text field that takes uploads                           | `create_uploads`, `UploadFilesButton` in `src/compose/create_uploads.tsx`        |
| The chips of its files, and what is wrong with them       | `MessageLayer`, `MessageProblems` in `src/compose/`                              |
| Formatting and inserting text in a text field             | `create_textarea_tools` in `src/compose/textarea_tools.ts`                       |
| A section of the left sidebar that folds                  | `SidebarSection` in `src/left_sidebar/sidebar_section.tsx`                       |
| Text that the server rendered, outside messages           | `RenderedText` in `src/rendered_markdown/rendered_text.tsx`                      |
| Choices kept in the browser                               | `src/storage/local_storage.ts`                                                   |
| Parsing JSON, matching text                               | `src/util.ts`                                                                    |
| Links with `{placeholders}`                               | `src/url_template.ts`                                                            |
| Rows of a settings table that need no column headers      | `rich_rows` of `SettingsTable`, `RichRowCell` in `src/settings/rich_rows.tsx`    |
| The menu at the end of such a row                         | `RowMenuButton` in `src/settings/rich_rows.tsx`                                  |
| What such a table is sorted by, in a menu                 | `SettingsSortButton` in `src/settings/controls/settings_sort_button.tsx`         |
| Sorting a settings table                                  | `src/settings/sections/table_sort.ts`                                            |

- A view has at most one `primary` button. Use `danger` only to
  confirm what destroys something, `danger-quiet` for what opens that
  question, and `secondary` for Cancel.
- A dialog asks to close with `on_close`, and closes when its
  component is removed. It moves the focus in and gives it back by
  itself.
- In tests, `press_esc_in_dialog` closes a dialog as Esc does.
