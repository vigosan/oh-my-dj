# Live reliability fixes

## Why

Three bugs that hurt a DJ mid-show or silently lose their setup. Picked from a
review of the plugin code as the "live reliability" pack (option B), one commit
per fix, each revertible on its own.

## Goals

1. Switching OBS profile never overwrites another profile's settings, and the
   docks show the new profile's flow and destinations.
2. A dropped or failing multistream destination keeps retrying without hammering
   the server.
3. A rotation step whose scene no longer exists in OBS is skipped instead of
   counting down on nothing.

## Non-goals

- Removing the unused own-encoder multistream path (cleanup, later).
- The `rotation-profiles` branch (separate decision).
- Any UI change beyond what the fixes need.

## Anti-goals

- A destination that gives up silently while the DJ thinks it is live.
- Losing any profile's existing `oh-my-dj.json` / `oh-my-dj-stream.json`.

## Approaches

Considered: A (profile fix only), B (the three live fixes), C (B plus dead-code
cleanup). Picked **B**: it covers every bug a DJ notices live, and the cleanup
changes nothing for users.

## Design

### 1. Profile switch

- On `OBS_FRONTEND_EVENT_PROFILE_CHANGING`: persist both docks (still pointing
  at the old profile's path).
- On `OBS_FRONTEND_EVENT_PROFILE_CHANGED`: both docks reload from the new
  profile (rebuild table rows, enable/order/sync checkboxes) without writing
  anything during the reload, then the rotation re-evaluates the current scene.
- If multistream is running at the change, it stops; it restarts with the new
  targets only if OBS is still streaming and sync is on. (Builder call: OBS may
  already block profile changes while streaming; if so this path is moot.)

### 2. Multistream reconnect backoff

- Pure helper `ReconnectDelayMs(attempt)`: 5 s, 10 s, 20 s, 40 s, then 60 s
  forever. Unit-tested alongside `stream-health`.
- Per-destination attempt counter, reset to 0 when the output reports Live.
- A destination whose `obs_output_start` fails at start goes through the same
  retry path instead of staying in Error.
- Status keeps showing Error/Connecting while retrying, so the DJ sees it.

### 3. Missing scene in the flow

- Next-step resolution (in-order and shuffle) skips steps whose scene OBS does
  not know, as it already skips disabled steps. Pure logic stays in
  `rotation-step.cpp` with a "scene exists" input, unit-tested.
- If no step resolves, the rotation parks, as today when nothing is enabled.

## Testing

- Fixes 2 and 3: TDD in the standalone `tests/` project (no OBS/Qt).
- Fix 1 touches only OBS events and Qt widgets, which the test project cannot
  load. It gets a manual check in OBS: two profiles with different flows and
  keys, switch back and forth, edit, quit, confirm both JSON files are intact.

## Left to the builder

- Where the attempt counter lives (output context is the natural place).
- Exact shape of the "scene exists" input (set of names vs predicate).
