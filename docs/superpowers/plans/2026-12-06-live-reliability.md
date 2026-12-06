# Live Reliability Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix three live-show bugs: rotation counting down on a deleted scene, endless 5 s multistream retries, and OBS profile switches overwriting another profile's settings.

**Architecture:** Fixes 1 and 2 add one pure helper each (no OBS/Qt) to existing pure files, unit-tested in the standalone `tests/` project, and wire them into the engines. Fix 3 adds a `reload()` to both docks, driven by OBS's profile-change frontend events in `plugin-main.cpp`.

**Tech Stack:** C++17, libobs + obs-frontend-api (OBS 32), Qt6, CMake; tests are plain executables with a `CHECK` macro run by `ctest`.

**Spec:** `docs/superpowers/specs/2026-12-06-live-reliability-design.md`

## Global Constraints

- One commit per task, descriptive title only (no body, no `feat:`/`fix:` prefix, no AI trailer).
- No new code comments (user rule). Leave existing comments untouched.
- Every commit: `ctest` passes and the plugin builds (`cmake --build --preset macos`).
- Pure helpers stay free of OBS and Qt includes so `tests/` builds without them.
- Retry delays: 5 s, 10 s, 20 s, 40 s, then 60 s forever; never give up.
- Never write to a profile's JSON while the docks still hold another profile's data.

## Review Focus

1. A retry scheduled before OBS streaming stopped fires after a new stream started: it must not start an output of the new session twice. Owned by Task 2 (session generation guard; manual check).
2. A step's "when it ends" target scene was deleted: the rotation must fall through to the next existing step, not stop. Owned by Task 1 (`test_missing_scene_jump_target_falls_through`).
3. Every scene in the flow was deleted: the rotation parks instead of looping on nothing. Owned by Task 1 (`test_all_scenes_missing`).
4. A destination recovers after several failures, then drops again: the wait restarts at 5 s, not 60 s. Owned by Task 2 (counter reset on Live; manual check with a cable pull).
5. Profile switch while a profile has zero steps / zero targets: tables end empty, nothing from the previous profile lingers or gets saved. Owned by Task 3 (manual check).

---

### Task 1: Skip rotation steps whose scene no longer exists

**Files:**
- Modify: `src/rotation-step.hpp`, `src/rotation-step.cpp`
- Modify: `src/rotation-engine.cpp` (`advance()`)
- Test: `tests/test_rotation.cpp`

**Interfaces:**
- Produces: `std::vector<RotationStep> WithoutMissingScenes(const std::vector<RotationStep> &steps, const std::vector<std::string> &existingScenes);` returns a copy where every step whose `scene` is not in `existingScenes` has `enabled = false`; order and size unchanged, so indices still match the table rows.

- [ ] **Step 1: Write the failing tests** in `tests/test_rotation.cpp`, registered in `main()`:

```cpp
static void test_missing_scene_is_skipped()
{
	std::printf("a deleted scene is skipped in order and in shuffle\n");
	std::vector<RotationStep> steps(3);
	steps[0].scene = "CAM 1";
	steps[1].scene = "GONE";
	steps[2].scene = "CAM 3";
	const auto live = WithoutMissingScenes(steps, {"CAM 1", "CAM 3"});
	CHECK(live.size() == 3);
	CHECK(!live[1].enabled);
	CHECK(ResolveNextIndex(live, 0) == 2);
	for (int roll = 0; roll < 6; ++roll)
		CHECK(ResolveShuffleIndex(live, 0, -1, roll) == 2);
}

static void test_missing_scene_jump_target_falls_through()
{
	std::printf("a jump to a deleted scene falls through to the next step\n");
	std::vector<RotationStep> steps(3);
	steps[0].scene = "CAM 1";
	steps[0].onExpire = "GONE";
	steps[1].scene = "CAM 2";
	steps[2].scene = "GONE";
	CHECK(ResolveNextIndex(WithoutMissingScenes(steps, {"CAM 1", "CAM 2"}), 0) == 1);
}

static void test_all_scenes_missing()
{
	std::printf("with every scene deleted there is nothing to rotate to\n");
	std::vector<RotationStep> steps(2);
	steps[0].scene = "A";
	steps[1].scene = "B";
	CHECK(ResolveNextIndex(WithoutMissingScenes(steps, {}), 0) == -1);
}

static void test_disabled_step_stays_disabled()
{
	std::printf("an existing but disabled step is not re-enabled\n");
	std::vector<RotationStep> steps(1);
	steps[0].scene = "CAM 1";
	steps[0].enabled = false;
	CHECK(!WithoutMissingScenes(steps, {"CAM 1"})[0].enabled);
}
```

- [ ] **Step 2: Run to verify it fails**

Run: `cmake -S tests -B tests/build && cmake --build tests/build`
Expected: compile error, `WithoutMissingScenes` not declared.

- [ ] **Step 3: Implement `WithoutMissingScenes`** in `src/rotation-step.cpp`, declared in `rotation-step.hpp`.

- [ ] **Step 4: Run tests**

Run: `cmake --build tests/build && ctest --test-dir tests/build --output-on-failure`
Expected: all tests pass.

- [ ] **Step 5: Wire into `RotationEngine::advance()`**: read OBS scene names (`obs_frontend_get_scene_names`, free with `bfree`) into a `std::vector<std::string>`, pass `WithoutMissingScenes(steps_, names)` to `ResolveShuffleIndex` / `ResolveNextIndex` instead of `steps_`. `steps_` itself is not modified. Build: `cmake --build --preset macos`, expected success.

- [ ] **Step 6: Commit**

```bash
git add src/rotation-step.hpp src/rotation-step.cpp src/rotation-engine.cpp tests/test_rotation.cpp
git commit -m "Skip rotation steps whose scene was deleted from OBS"
```

---

### Task 2: Back off multistream reconnects and retry failed starts

**Files:**
- Modify: `src/stream-health.hpp`, `src/stream-health.cpp`
- Modify: `src/multistream-engine.cpp`
- Test: `tests/test_health.cpp`

**Interfaces:**
- Produces: `int ReconnectDelayMs(int attempt);` attempt is 0-based: 0→5000, 1→10000, 2→20000, 3→40000, ≥4→60000; negative behaves as 0.

- [ ] **Step 1: Write the failing test** in `tests/test_health.cpp`, registered in `main()`:

```cpp
static void test_reconnect_delay()
{
	std::printf("reconnect waits longer each time, capped at a minute, never giving up\n");
	CHECK(ReconnectDelayMs(0) == 5000);
	CHECK(ReconnectDelayMs(1) == 10000);
	CHECK(ReconnectDelayMs(2) == 20000);
	CHECK(ReconnectDelayMs(3) == 40000);
	CHECK(ReconnectDelayMs(4) == 60000);
	CHECK(ReconnectDelayMs(1000) == 60000);
	CHECK(ReconnectDelayMs(-1) == 5000);
}
```

- [ ] **Step 2: Run to verify it fails**

Run: `cmake --build tests/build`
Expected: compile error, `ReconnectDelayMs` not declared.

- [ ] **Step 3: Implement `ReconnectDelayMs`** in `src/stream-health.cpp`. Must not overflow for large attempts.

- [ ] **Step 4: Run tests**

Run: `cmake --build tests/build && ctest --test-dir tests/build --output-on-failure`
Expected: all pass.

- [ ] **Step 5: Wire into `MultistreamEngine`** (`src/multistream-engine.cpp`):
  - `OutputContext` gains `int attempts = 0;`. `Impl` gains `int generation = 0;`, incremented in `stop()`.
  - `reconnect(index)` waits `ReconnectDelayMs(ctx->attempts++)` instead of `kReconnectDelayMs` (remove that constant). The single-shot lambda captures the generation at scheduling time and returns if it no longer matches `d_->generation`. If `obs_output_start` fails inside the lambda, emit Error and call `reconnect(index)` again.
  - On Live: reset that context's `attempts` to 0 on the Qt thread (in the queued hop from `OnOutputStart`, not on the libobs thread).
  - In `start()`: set `d_->running = true` before the output loop; when `obs_output_start` fails, emit Error and call `reconnect(i)`.
  - Build: `cmake --build --preset macos`, expected success.

- [ ] **Step 6: Manual check in OBS:** one destination with a wrong key and sync on. Start streaming; the log (`[oh-my-dj]` lines or OBS's rtmp log) shows attempts at roughly 5, 10, 20, 40, 60, 60 s. Stop streaming: no further attempts. Restart streaming: the first wait is 5 s again.

- [ ] **Step 7: Commit**

```bash
git add src/stream-health.hpp src/stream-health.cpp src/multistream-engine.cpp tests/test_health.cpp
git commit -m "Back off multistream reconnects and retry destinations that fail to start"
```

---

### Task 3: Reload both docks when the OBS profile changes

**Files:**
- Modify: `src/rotation-dock.hpp`, `src/rotation-dock.cpp`
- Modify: `src/multistream-dock.hpp`, `src/multistream-dock.cpp`
- Modify: `src/plugin-main.cpp` (`OnFrontendEvent`)

**Interfaces:**
- Produces: `void RotationDock::reload();` and `void MultistreamDock::reload();` (public), each replacing all rows and checkboxes with the current profile's saved config without writing to disk.

- [ ] **Step 1: `RotationDock::reload()`**: move the constructor's load block (from `updating_ = true;` through `onStepChanged(engine_.currentIndex());`) into `reload()`, preceded by removing every table row while `updating_` is true; the constructor calls `reload()`.

- [ ] **Step 2: `MultistreamDock::reload()`**: stop the engine if running; under `updating_`, remove every row, load `LoadStreamConfig()`, set `sync_`, add rows; then if `obsStreaming_ && sync_->isChecked()`, `engine_.setTargets(collectTargets())` and `engine_.start(true)`; finally `emitSummary()`. The constructor's load block is replaced by the same row-loading code via `reload()` (engine is idle at construction, so the stop/start branches do nothing).

- [ ] **Step 3: Wire the events** in `plugin-main.cpp`: `OBS_FRONTEND_EVENT_PROFILE_CHANGING` → `persist()` on both docks; `OBS_FRONTEND_EVENT_PROFILE_CHANGED` → `reload()` on both docks. Build: `cmake --build --preset macos`, expected success; `ctest --test-dir tests/build` still passes.

- [ ] **Step 4: Manual check in OBS** (no automated test possible: Qt widgets and OBS events are outside the test project):
  1. Profile A: two steps, one Twitch target with key `aaa`. Profile B: one different step, no targets.
  2. Switch A→B: Cameras shows B's step, Streaming is empty. Switch B→A: A's rows return.
  3. On B, edit a step, quit OBS, reopen on A: A's files unchanged, B's has the edit.
  4. Try switching profile while streaming; note whether OBS allows it. If it does, confirm multistream restarts with the new profile's targets.

- [ ] **Step 5: Commit**

```bash
git add src/rotation-dock.hpp src/rotation-dock.cpp src/multistream-dock.hpp src/multistream-dock.cpp src/plugin-main.cpp
git commit -m "Reload Cameras and Streaming when the OBS profile changes instead of overwriting it"
```
