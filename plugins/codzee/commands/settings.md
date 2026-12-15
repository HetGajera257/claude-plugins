---
description: Turn automatic reviews and review-on-finish on or off
argument-hint: "[auto-review|review-on-finish] [on|off]"
---

Arguments: "$ARGUMENTS".

- With no arguments: call the Codzee `get_settings` tool and show both settings.
- `auto-review on|off`: call `update_settings` with `autoReview` true or false.
- `review-on-finish on|off`: call `update_settings` with `reviewOnFinish` true or false.
- Anything else: show the usage `/codzee:settings [auto-review|review-on-finish] [on|off]`.

After a change, show both settings and explain in one line each:
- **Automatic reviews**: Claude may start a Codzee review by itself when you ask it to review code,
  once per task after the changes are done.
- **Review on finish**: when a task that changed code finishes, Codzee reviews the
  uncommitted changes once and shows what it found. Never after each edit, never twice for the same changes.

Both are off by default, because each review uses one of your monthly editor reviews
(5 a month on Free, 20 on Team). Then call `status` and show the `reviews_left` line.
