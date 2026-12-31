# HANDOFF — read this first to resume

Single source of truth for picking this project up in a fresh context.

**Status: complete. The "unified engine" migration and the S1–S7/C4 bug round are hardware-validated
(2026-12-14, Cubase 16, main unit + QCon Pro XS extender), the definition has been cut over to the
original device identity `iCON QCon Pro X`, and `feat/unify-engine` is merged into `main`.** The
Pro X runs as a definition on the MCU engine, built by one generic build path. Since then: the
recording-blink feature shipped and was hardware-validated (2026-12-18), the API 1.3 probe results
are recorded in `docs/api-1.3-opportunities.md`, and the **Plug-In encoder page round
(`feat/plugin-slot-switch`, 2026-12-19)** added insert-slot stepping from the controller, the
` - Insert N` banner suffix and scrub-wheel bank paging (merged into `main`). The **UI scaling
control (`feat/ui-scaling-control`, 2026-12-19)** followed — XS encoder 8 on the Plug-In page turns
Cubase's UI scaling (`Windows` / `User Interface Scaling: Increase|Decrease`) — and is merged into
`main` and hardware-validated (2026-12-19, build `33C8884D…4EC3`). Hardware testing found the
decisive fact: the Pro XS encoder itself sends **one CC message per two physical detents** (CC 1 =
CW, CC 65 = CCW; pan on that encoder also moves every two detents), so one step per physical detent
is not possible; the script decodes the raw CC via an absolute binding and triggers one command
pulse per CC unit (one scale step per CC event; static `Scale` label only, lower strip row = normal
meter). Next: pick the first API 1.3 feature — see **NEXT STEP (immediate)**.

## Current state (2026-12-21 end of day — read this first)

**Active work is on `main`** — `feat/track-encoder-layout` (incl. `feat/api13-quick-controls` `d4521e1`) was **merged into `main` 2026-12-27 (fast-forward, 31 commits)**, so the deployed build's source is on `main`. Previously deployed build: `Local/icon/qcon-pro-x/icon_qcon-pro-x.js` SHA256 `D9FB16E3…32D7` (439 149 bytes, 2026-12-20: night mode removed, recording blink tempo-synced; F3 cycles the ruler display format; F4 = Edit / Snap On/Off; Shift + Prev = Insert Marker, Shift + Next = Insert Cycle Marker; layer-2 Add note unbound; jog wheel default behaviour restored, SCRUB activates page scrolling; PAN page 3 = Volume view; F1 LED not script-addressable, toggle removed — bug log P9); `npm run tsc` 0, `npm run verify` 26/26. **Repo build 2026-12-27: `7338FFAE…6361737C` (439 152 bytes) — same mapping, only the activation log line changed (`Activating iCON QCon Pro X v1.11.0` + the real repo URL); reload scripts in Cubase to pick it up.** `npm run smoke` 3/3. **Repo build 2026-12-28: `0FFFE66C…143749B2` (443 018 bytes) — encoder-view buttons lit by default; the selected view's button blinks (`LedButton.setBlinkAlways`, see `docs/led-blink-findings.md`); hardware check pending. Deployed to the Cubase `Driver Scripts\Local\icon\qcon-pro-x\` folder 2026-12-28 (reload scripts in Cubase).** **Repo build 2026-12-28b: `BF5AC90F…BD4ED4BC` — blink fix (`applyBlinkPhase` treats `ledValue` as on; press/release no longer stops the blink); a fixed 500 ms blink was tried briefly (tempo sync removed) and reverted the same day. Repo build 2026-12-28c: `DB1E7726…87AE3940` (446 107 bytes) — tempo-synced blink restored + fader level transient (fader level on the top scribble row for 3 s — see NEXT STEP); deployed to the Cubase folder.** **Repo build 2026-12-28d: `676F4C96…66B30AAD` (446 286 bytes) — Track view: Low Cut Slope (XS 5) + High Cut Slope (XS 7) encoders added; deployed.** **Repo build 2026-12-28e: `E1E25A54…DE9F0986` (448 672 bytes) — encoder speed-based acceleration (shadow `RelativeSignedBitCCHandler` per encoder CC + extra `setProcessValue` steps; ×2/×4/×8 at <120/60/30 ms between CCs, slow turn unchanged; `[encoder-accel]` calibration log); deployed; hardware feel test + threshold tuning pending; `npm run verify` 27/27.** **Repo build 2026-12-28f: `70323EA1…AB492C1A` (448 613 bytes) — acceleration tuned down after the first feel test (was ×8/<30 ms, ×4/<60 ms, ×2/<120 ms — "can throw it from 0 to 127 too easily"): now ×4/<40 ms, ×2/<90 ms; deployed.** **Repo build 2026-12-28g: `2AFC308B…428A43D8` (448 615 bytes) — acceleration capped further after the second feel test (4x feels too fast, thresholds kept): ×2/<40 ms, ×1.5/<90 ms; deployed. CC121 script: the same speed-based acceleration added to all 12 knobs (same thresholds, `[cc121-accel]` log); `Steinberg_CC121.js` 24 344 bytes SHA `100957D1…87B6239A`, deployed; hardware test pending.** **2026-12-31: all of these are validated and accepted - encoder acceleration (Pro X + CC121) good as-is, Shift + Prev/Next markers confirmed, P8/P12/P14/P16 closed; no code change since `2AFC308B...428A43D8` (see NEXT STEP).**

(Note: the older sections below describe `main` up to the UI-scaling build, before this branch — this section is authoritative.)

- **LED blinking (2026-12-20):** the F8 LED dim-room (night) mode was removed by request — F8 is unassigned, and the force-on LED machinery is gone (`BlinkMode` `forceOnly`/`gateOrForce`, `setAllButtonLedsForcedOn`, `addLedForceListener`, `setForceExempt`, the Read/Write and transport-state-button blink registrations, `src/mapping/encoders/EncoderPageGroup.ts` force listener). Only the **recording blink** remains — transport Record button + per-channel record-enable LEDs, gate `mStart && mRecord` — and it is **tempo-synced**: beat position advanced by wall-clock dt × BPM/60 from `host.mTransport.mTimeDisplay.mOnChangeTempoBPM` (default 120 BPM, logs `[blink] tempo=… BPM`), one full 50 % blink per beat, both `page.mOnIdle` + `timerUtils` clocks (~20 Hz combined resolution). **Lingering Select LED bug FIXED:** `trackTitle.mOnTitleChange` assigned-branch re-sync now uses new `LedButton.applyHostLedValue()` (clears sticky `ledValue` override) instead of `setLedValue(1)` — old select/mute/solo/record LEDs no longer stick ON after banking. (2026-12-28: view buttons lit by default + selected blinks; tempo sync kept; fader level shown on the primary row for 3 s while moving a fader; see the 2026-12-28 NEXT STEP entries.)
- **Pan view (2026-12-21):** page 1 = pan; page 2 = per-channel Monitor / MIDI Thru toggle (`mMonitorEnable`, `pageConfigs.monitor`); page 3 = Volume (`pageConfigs.volume`) — encoders control the channel volume and the primary scribble row shows the live volume value (`ChannelTextManager.setMainRowShowsFaderValue`); the peak values keep showing on the second screen.
- **Flip mode:** fader title/display callbacks feed the primary scribble parameter name/value in flip mode + page activation calls `ChannelTextManager.refresh`, fixing the stale upper scribble when switching view pages in flip mode (`src/midi/index.ts`, `EncoderPage.ts`).
- **Track view:** single page — Quick Controls 1–8 on the main X, Channel input controls (Monitor/Input Gain/Phase/Low Cut Freq/Low Cut Slope/High Cut Freq/High Cut Slope) on XS 1–7 (slopes added 2026-12-28); per-unit banner labels (`Quick Controls` X / `Channel` XS); XS 8 empty.
- **Track-focused layouts elsewhere:** EQ/Sends/Cues/VST QC/strip effects converted (8 params on X, global/utility controls on XS); Cues page like Sends; VST QC auto-skips to Gate on non-instrument tracks via cached DirectAccess probe (also follows track changes; Instrument group shift-aware prev/next on activator buttons); Shift+view button = previous page.
- **Jog wheel (2026-12-20: default behaviour restored):** raw vs command outputs split (`JogWheel.ts`); host Jog/Nudge/Zoom now work on every view **unless the SCRUB button is activated** for wheel paging — SCRUB toggles wheel page scrolling on multi-page views and parameter-bank paging on the Plug-In page (LED mirrors the paging mode; the mode resets when leaving the view). While paging is active `src/mapping/jogWheelGate.ts` suppresses the host commands (`EncoderPageGroup.shouldSuppressJogCommands` = `pageScrollEnabled` || active page `jogWheelActive`); a second gate (`isScrubButtonOwnedByView`) keeps the global Scrub/Jog mode toggle from firing on views that own SCRUB. Gate strip-effect parameter-bank pages are NOT included in wheel scrolling yet (P8, left as-is).
- **SENDS button = general TAB:** `Show Next Tab` / Shift+SENDS `Show Previous Tab` via rotating 16-variable pulse pool; LED permanently lit (activation callback); host commands clamp at ends (no wrap — API limitation P7). Mouse value control mode removed (`bindMouseValueControl` deleted).
- **XS encoder 8 TAB:** dropped everywhere (Track/EQ/STRIP/VST QC XS 8 empty) — Cubase 16 Channel Settings window tabs do not respond to any command candidate tested (P7).
- **Empty-channel LED bug:** Mute/Solo/Record/Select LEDs cleared when a bank channel becomes unassigned and re-synced on assignment (`src/midi/index.ts` `trackTitle.mOnTitleChange`); hardware-confirmed good 2026-12-19.
- **F-buttons (F1–F8 / layer-2 F9–F16):** 2026-12-19, NO Shift variants: Layer 1 = F1 `Control Room / Switch: Folddown Select` (cycles downmix presets; F-button LEDs are not script-addressable — bug log P9, assumed for all F1—F16; the `mSelectNextDownmixPresetValue` display/title callbacks never fire either), F2 value binding on `mControlRoom.mMainChannel.mBypassInserts` (Redline Monitor in the Control Room, toggle), F3 `Edit / Ruler Display Format` (cycles the ruler notation: Bars+Beats → Seconds → Timecode → …; command pulsed via a hidden-variable pool), F4 `Edit / Snap On/Off (snap on/off toggle)`, F5 `Project / Folding: Toggle Tracks`, F6 `Project / Folding: Toggle Selected Track`, F7 `Automation / Show Automation`; F8 unassigned (LED dim-room / night mode removed 2026-12-20). Layer 2 = Mixer visibility toggles `Views: Channel Strip`, `Views: EQs`, `Views: Inserts`, `Views: Sends`, `Views: Quick Controls`, `Views: Routing`, `Views: Cue Sends` + `Expand: Channel Strip`.
- **Marker buttons (2026-12-21):** Prev / Next = `Transport / Locate Previous Marker` / `Locate Next Marker`; **Shift + Prev = `Marker / Insert Marker`** (position marker at the cursor), **Shift + Next = `Marker / Insert Cycle Marker`** (cycle marker on the active track); regular and shift bindings are sub-page-scoped like Undo/History; the hardware layer-2 "Add" note (89) is unbound (removed 2026-12-21 on request). (`Transport / Insert Marker` does not exist in Cubase 16 - the category fix landed in `938ee8f`.) **Caveat (2026-12-24):** if "Locate Previous/Next Marker" also moves both locators, that is the Cubase Transport preference "Cycle follows when locating to Markers" (`SetCycleOnLocateMarker` in `…\Cubase 16_64\Defaults.xml`) — not the script; see bug log P11. The `Marker` vs `Transport` category claim above is disputed: Cubase 16's key-command list has `Insert Marker` / `Insert Cycle Marker` under `Transport` (bug log P14, verify via the Script Console `[commands]` line).
- **Diagnostics round (2026-12-24, no code change, same `D9FB16E3…32D7` build):** three reported symptoms all resolved by one plain Cubase restart (2026-12-23 17:31) — logged as bug log **P11** (locate-to-marker sets both locators = Cubase preference `SetCycleOnLocateMarker`, now `0`), **P12** (jog wheel froze Cubase while playing = stale MIDI Remote state; no crash dump; **latent, unfixed**: the jog command outputs `mJogLeft/Right` + `mJogCommandLeft/Right` are set to `1` and never reset to `0`, and the command fires synchronously inside the wheel's MIDI-input callback) and **P13** (CC121 MIDI Remote device instance empty — script intact, duplicate `CC121` port names in `Port Setup.xml` + the legacy "Steinberg CC121" device holding `6 - Steinberg CC121-1`). Recover a device instance by removing + re-detecting it; a device's `…\MIDI Remote\User Settings\*_globalmappings.json` and `Defaults.xml` are only rewritten on exit, so copy them before restarting when chasing this class of issue. **Correction (2026-12-27):** the actually missing CC121 feature was the **legacy built-in "Steinberg CC121" device** — its Function1–4 key-command assignments (`Mixer / Meters: Reset`; `Window Zones / Show/Hide Left|Lower|Right Zone`) were factory-reset when Cubase replaced `Defaults.xml` on 2026-12-21 02:20 (old file preserved as `…\Cubase 16_64\Defaults (Trashed)`); restored into `Defaults.xml` on 2026-12-27 (backup `Defaults.xml.bak-20261227`). The MIDI Remote CC121 instance was fine (a pages-only `globalmappings.json` is normal — Doepfer/Kurzweil look the same); the duplicate CC121 port names were not the cause. Bug log P13. **Hardware-validated 2026-12-27 — F1–F4 all work** (user: "Everything is working correctly").
- **Docs:** HANDOFF, `docs/prox-bug-log.md` (P7/P8, sign-off), `docs/prox-functionality-checklist.md` (§2.4/§5/§9/§15/§16) and `docs/api-1.3-opportunities.md` updated 2026-12-19; bug log P9/P10, checklist and the marker/PAN/jog/F3/F4 notes updated 2026-12-21; bug log P11–P14 + 2026-12-24 validation row added 2026-12-24; P13 corrected + CC121 F1–F4 config restore recorded and hardware-validated 2026-12-27; README scope widened + repo-scope decision recorded 2026-12-27; smoke harness (`npm run smoke`, `scripts/mock-midi-remote-api.mjs`), authoring pitfalls/checklist and a `new:device` scaffold re-validation (simple + mcu) added 2026-12-27; 2026-12-27 repo soundness pass: README truth-up (encoder views / buttons / drawbacks), package.json metadata, activation-log product name + repo URL (repo build `7338FFAE…6361737C`; Cubase still holds `D9FB16E3…32D7`); 2026-12-28: CC121 MIDI Remote detection hardened to `.expectInputNameEndsWith('Steinberg CC121-1')` (tolerant of the Windows `N - ` number prefix; replaces `Contains('CC121')`) in both script copies — duplicate-instance hardening (bug log P13); 2026-12-28: encoder-view buttons lit by default + selected view blinks (`setBlinkAlways`, `EncoderPageGroup`, `makeHostMapping`); README/checklist/led-blink-findings updated (repo build `0FFFE66C…143749B2`); 2026-12-28b: blink fix — `logicalOn || ledValue` (press/release no longer stops the blink); a fixed 500 ms blink was tried and reverted (tempo sync kept); 2026-12-28c: fader level transient on the primary scribble row (3 s, cleared on encoder change) (repo build `DB1E7726…87AE3940`); 2026-12-28: bug log P15 — in-place script reload wedged the mapping on the initial `Pan` view; refreshing the remote device fixed it (no script bug) + deploy note in "How to build / test"; 2026-12-28 validation row added (build `DB1E7726…87AE3940`: view-button LEDs, blink fix, fader level transient — checklist items ticked); 2026-12-28d: Track view XS encoders 1–7 incl. Low Cut Slope / High Cut Slope (build `676F4C96…66B30AAD`).

## TL;DR status

- **Green:** `npm run tsc` = 0 errors (against API **1.3**) and `npm run build` = EXIT 0.
- **The global config is gone.** `src/config.ts`, the `CONFIGURATION` prepend and its
  `@ts-expect-error` workaround are deleted. All options live in the surface definition
  (`McuSurfaceOptions`) and are threaded through the engine explicitly.
- **One generic build path.** Every `src/surfaces/<slug>/definition.ts` compiles through
  `src/entry.ts`; `runSurface` dispatches on the definition's `engine` (`"mcu"` → MCU engine,
  otherwise simple). `proxConfig`, `src/index.ts` and the prepend logic are gone.
- **Behaviour preserved.** The emitted bundle's mapping structure is identical to the pre-migration
  build: `makeValueBinding` 28, `makeCommandBinding` 42, `makeActionBinding` 21, `makeSubPage` 19,
  `makeHostValueVariable` 8 — and no `CONFIGURATION` variable.
- **Bug-fix build (2026-12-14, `6DD0EE03…2C9B`):** S2 fixed (fader touch → `Meters: Reset`
  removed), S3 fixed (true-stereo main VU via `getVUChannelMeterByChannelIndex(0/1)`), C4 fixed
  (`maximumMeterValue` wired into the meter clamp); S1/S6 triaged as by-design / not a defect.
  Counts are now 28 / **40** / 21 / 19 / 8. **Hardware-validated 2026-12-14 (Cubase 16, main unit +
  QCon Pro XS extender): S2–S5 and C4 confirmed good; both surfaces work.**
- **Cut-over (2026-12-14, `59B70C56…DB82B`):** the definition moved to
  `src/surfaces/icon_qcon-pro-x/definition.ts` with `meta.device = "QCon Pro X"` (export
  `Local/icon/qcon-pro-x/icon_qcon-pro-x.js`). The old `Local/icon/qcon-pro-x-v2/` folder and the v2
  user-settings json were removed. Rename only — no binding changes (`npm run verify` 26/26 passes).
- **Deployed:** `Local/icon/qcon-pro-x/icon_qcon-pro-x.js` (device `iCON QCon Pro X`, build
  `683B3AC3…0536`, 370 757 bytes, from `feat/ui-scaling-control` on top of `main` `d21b400` — the
  validated Plug-In encoder page build `712A1B98…AEC5` + the UI scaling control; wait for the
  hardware validation below) is the only icon script
  installed. Previous deployed builds: `712A1B98…AEC5` (364 052 bytes, `main` `715836b`, recording
  blink + Plug-In encoder page round), `C8171EDA…D201` (349 804 bytes, `main` `3649db8`, recording
  blink) and `59B70C56…DB82B` (cut-over: rename only). The original pre-migration script is gone
  (`..\_baseline\prox-pre-migration.js`, `1DBE08E6…B9CC`, is its byte-identical copy). After the
  cut-over the device must be re-detected in Cubase (restart / reload scripts).
- **API 1.3 probe (2026-12-14, Cubase 16.0.5):** ran a temporary `[prox-probe]` build (local branch
  `probe/api13`, `src/engine/mcu/probe.ts`, not merged) via `page.mOnActivate(context, mapping)` and
  the Cubase Script Console (*Log Messages* tab). `canPerform()`, DirectAccess (object tree +
  parameters + process/plain conversion) and `mPluginManager` (insert `Slot` objects → `Default`
  collection, 269 plugins) all work — details in `docs/api-1.3-opportunities.md` § "Probe results".
  The clean build `59B70C56…DB82B` was re-deployed to Cubase afterwards.
- **Recording blink (2026-12-18, `C8171EDA…D201`):** the transport Record button and the
  per-channel record-enable LEDs blink (~4.6 Hz, uniform) **only while recording is actually
  happening** (`mStart && mRecord`), solid/off otherwise. `LedButton.setBlinkWhenOn` +
  `src/midi/ledBlink.ts` (`page.mOnIdle` toggle at ~9.1 Hz, `timerUtils` re-assert at ~11 Hz,
  duplicate sends, rotated send order — the XS occasionally ignored a single LED message for its
  strip-8 record LED). Hardware-validated by the user ("The current script runs very well");
  findings: `docs/led-blink-findings.md`.
- **Plug-In encoder page (2026-12-19, `feat/plugin-slot-switch` merged into `main`, deployed build
  `712A1B98…AEC5`, 364 052 bytes):** Plug-In button = next occupied insert slot, Shift+Plug-In =
  previous (empty slots skipped, wrap-around both ways); banner shows the plugin name and
  ` - Insert N`; XS encoders 1–3 = On/Bypass/Edit; X encoders = plugin parameters; Channel ◀ ▶
  page the parameter banks (host wraps; never `setWrapAround(false)` — bug log P5); Scrub (LED
  on) the jog wheel pages the banks and Jog/Nudge commands are disabled on that page ("Jog Wheel
  Overridden" sub page). No page counter — the API has no page count/index (bug log P1). Findings:
  `docs/api-1.3-opportunities.md` § "Plug-In encoder page findings", bug log P1–P5.
- **UI scaling control (`feat/ui-scaling-control`, 2026-12-19, build 11 `33C8884D…4EC3`,
  371 736 bytes):** on the Plug-In page the **XS encoder 8 (track 8)** adjusts Cubase's UI scaling.
  Cubase's key commands `Windows` / `User Interface Scaling: Increase` and `Decrease` are bound to
  hidden surface custom value variables (`uiScaleIncreaseTrigger` / `uiScaleDecreaseTrigger`) and
  pulsed from `focusedInsertEffect.enhanceMapping` (set 1 → reset 0 after 75 ms, 150 ms step
  spacing), because command bindings cannot be triggered programmatically (bug log P6) — the pulse
  is hardware-proven (Cubase scales). Input: a custom value variable (`uiScaleEncoderRaw`) bound
  **absolute** to the XS encoder 8's CC 23 on the extender input port; raw CC value decoded as
  `1..63 → +(raw)`, `65..127 → -(raw - 64)` (hardware sends CC 1 for CW and CC 65 for CCW) and one
  scaling pulse per CC unit. **Hardware fact (2026-12-19):** the Pro XS encoder sends **one CC
  message per two physical detents** — pan on that encoder also moves every two detents, and every
  binding on CC 23 sees the same messages (measured with probes). One step per physical detent is
  therefore impossible: build 10 tried `DETENTS_PER_CC = 2` (two pulses per CC unit) and the scale
  jumped two steps on the second detent; reverted in build 11 (one step per CC event, no double
  jumps). The Plug-In page keeps the normal dummy ("unassigned host value") binding for encoder 8,
  so it has no host side effect. Display: only a static `Scale` label in the primary strip; value
  popups for that channel are suppressed while the Plug-In page is active
  (`ChannelTextManager.setParameterValueDisplaySuppressed`), and the lower strip row shows the
  normal meter (the earlier `Scl+n` / popup counter was dropped — it did not reflect the real
  scaling; `setSupplementaryOverride` was removed again). Build history: `683B3AC3…0536` shadow
  variable + old 0→1 pulse (no effect); `C92883CD…4667` skipped the dummy binding → Pan binding of
  the previous page stayed active; `F91F36D9…CD92` read `mOnProcessValueChange` back → `DukValue is
  uninitialized`, aborted the mapping mid-way; `6B72A468…907E` host-bound `mEncoderValue` callback
  → only fired in bursts; `13C1477B…A738` / `64E800A9…E577` relative shadow handler → worked but
  every 2 detents; `F5661F06…E4AC` raw absolute decode → proved the 2-detents-per-CC hardware rate;
  `A1D976D6…7BEA` 2× pulse compensation → second detent jumped 2 scale steps (reverted). Logs:
  `[ui-scale] setup: …`, `[ui-scale] plugin page activated`, `[ui-scale] raw=… delta=… (active=…)`,
  `[ui-scale] pulse increase|decrease #n`. `Device.surface` is now exposed;
  `EncoderMappingDependencies` gained `devices`. **Hardware-validated (2026-12-19): working as
  expected** — one scale step per CC event (hardware sends one CC per two physical detents), no pan
  leak, static `Scale` label, no value popup, lower strip row = meter. Merged into `main` (build 11
  `33C8884D…4EC3`).
- **Hardware-validated 2026-12-09 (Cubase 16):** v2 == original in behaviour. Sign-off in
  `docs/prox-functionality-checklist.md` §16 and `docs/prox-bug-log.md`.

## Branch map

- **`main`** — current state: migration + bug fixes + verify harness + CI + cut-over merge +
  recording-blink feature + Plug-In encoder page round (`feat/plugin-slot-switch`) + UI scaling
  control (`feat/ui-scaling-control`) — all merged 2026-12-19 — **plus the track-layout / API 1.3
  round (`feat/api13-quick-controls` `d4521e1` + `feat/track-encoder-layout`), merged 2026-12-27 as
  a fast-forward from `e19f600` (31 commits, 32 files, +3466/−630). `main` is the source of the
  deployed `D9FB16E3…32D7` and of the 2026-12-27 rebuild `7338FFAE…6361737C` (activation-log text
  only).**
- Merged branches (`feat/unify-engine`, `feat/surface-factory`, `fix/restore-device-configs`, `NEXT`,
  `feat/led-blink-record`, `feat/blink-transport-gate`, `probe/blink-sync`, `feat/plugin-slot-switch`,
  `feat/ui-scaling-control`, `feat/api13-quick-controls`, `feat/track-encoder-layout`) were deleted
  after merging — all their commits are in `main`.
- `probe/api13` — temporary API 1.3 probe (local only, not pushed, not merged): commits `d1231d8`,
  `206ae2f`; adds `src/engine/mcu/probe.ts` + a temporary `enhanceMapping` hook in the Pro X
  definition. Keep for reference if more runtime probing is needed.
- `probe/lcd-invert` (`2d6ca14`, local only, not merged) — LCD inverted-text probe: F8 cycled 10 candidate display writes on the main unit's channel 1 (`[lcd-probe]` logs, `src/midi/managers/lcd/lcdInvertProbe.ts`); none inverted the text — the displays are plain-ASCII only (bug log P10). Kept for reference.
- `probe/led-dim` (`80b3438`..`8c7e97f`) and `probe/led-blink` (`a9260fc`..`da15c33`) — local-only
  LED velocity/blink probe prototypes (not merged). Findings + blink recipe:
  `docs/led-blink-findings.md`.
- Key files (all on `main`):
  - `docs/prox-functionality-checklist.md` — acceptance spec + recorded sign-off.
  - `docs/prox-bug-log.md` — bug/limitation/suspect log (S1–S7/C1–C5, hardware validation table).
  - `docs/api-1.3-opportunities.md` — verified 1.3 delta + deferred features.
  - `src/engine/core.ts` — shared runtime (driver/ports/detection/platform filter/page/state/timers).
  - `src/engine/index.ts` — `runSurface()` + `SurfaceDefinition` union (engine dispatch).
  - `src/engine/mcu/index.ts` — `runMcuSurface(api, definition)`.
  - `src/engine/mcu/options.ts` — `McuSurfaceOptions`, `ChannelVisibility`, `defaultMcuOptions`.
  - `src/surfaces/icon_qcon-pro-x/options.ts` — shared Pro X detection + options.
  - `src/surfaces/icon_qcon-pro-x/definition.ts` — the only buildable Pro X definition.

## What is DEFINITELY working (validated)

- `npx tsc --noEmit` → 0 errors, no output.
- `npm run build` → EXIT 0; builds every discovered definition through `src/entry.ts`
  (`dist/icon/qcon-pro-x/icon_qcon-pro-x.js` + two `cline-examples` bundles, not exported).
- Export: `[export] iCON QCon Pro X -> …\Local\icon\qcon-pro-x\icon_qcon-pro-x.js`.
- `node --check` parses the emitted ES5 bundle.
- `ONLY=<vendor>_<device>` / `ONLY=<device-folder>` selects one surface, MCU included
  (`ONLY=qcon-pro-x`).
- Binding-count parity against `..\_baseline\prox-pre-migration.js` (see TL;DR).
- `npm run verify` (after `npm run build`) — offline harness (`scripts/verify-bundle.mjs`): loads the
  Pro X bundle against a mock `midiremote_api_v1` and asserts 26 invariants (driver/detection, S1–S3,
  S6, C4 meter bytes). The pre-migration baseline fails 10 of them — negative control.
- Scaffolder: `npm run new:device -- "Acme" "MCU Test" mcu` produces a type-clean MCU definition.
- On hardware (Cubase 16, 2026-12-14): both surfaces (Pro X + QCon Pro XS extender) work; the
  bug-fix build `6DD0EE03…2C9B` was validated as equal to the original (v2) on 2026-12-09.

## Environment setup (fresh machine / fresh context)

1. `npm ci` (runs `patch-package`).
2. **SDK (API 1.3):** copy the Cubase **16** type definitions into the gitignored `./.api/v1`:
   ```
   C:\Program Files\Steinberg\Cubase 16\midiremote_factory_scripts\.api\v1\
     -> <repo>\.api\v1\{midiremote_api_v1.d.ts, midiremote_api_v1.js, package.json}
   ```
   `tsconfig.json` maps `midiremote_api_v1` to `./.api/v1/midiremote_api_v1` (**the file**, not the
   directory): Cubase 16's `package.json` has no `"types"` field, so a directory mapping silently
   resolves to nothing and every `MR_*` type goes missing.
3. **Export path:** `.env` is gitignored (see `.env.example`). This machine:
   `C:\Users\robin\Documents\Steinberg\Cubase\MIDI Remote\Driver Scripts` (contains `.api`, `Local`,
   `Public`; Documents is **not** OneDrive-redirected). `CUBASE_DRIVER_SCRIPTS_PATH` is commented out
   there on purpose — builds only export when it is set (inline or uncommented).
4. **A/B baseline:** `..\_baseline\prox-pre-migration.js` (SHA256 `1DBE08E6…B9CC`), byte-identical to
   the pre-migration script (no longer installed in `Local\icon\qcon_pro_x\`; removed at the cut-over
   2026-12-14).

## How to build / test

- Type-check: `npm run tsc` (expect 0 errors, no output).
- Build all: `npm run build`. Build one surface: `$env:ONLY="qcon-pro-x"; npm run build`
  (works for simple and `mcu` surfaces; accepts `<vendor>_<device>` or the device folder).
- Watch: `npm run dev`. Reload in Cubase: MIDI Remote panel → **Reload Scripts**.
- **Deploy:** builds only export when the path is set:
  `$env:CUBASE_DRIVER_SCRIPTS_PATH="C:\Users\robin\Documents\Steinberg\Cubase\MIDI Remote\Driver Scripts"; npm run build`
- **After deploying / reloading a script:** in Cubase, reload the scripts and — if the encoder views look dead
  (everything stuck on the initial `Pan` view) — **refresh the remote device(s) or restart Cubase** first.
  In-place reloads in a long-running session can leave the mapping wedged on the initial sub page
  (bug log P15, same class as S7/P4/P12/P13) — it is not a script bug.
- **Safe during dev:** `$env:CUBASE_DRIVER_SCRIPTS_PATH="$env:TEMP\cubase_export_test"; npm run build`
  (dotenv does not override an already-set env var).
- **Regression invariant (no hardware needed):** count `makeValueBinding` / `makeCommandBinding` /
  `makeActionBinding` / `makeSubPage` / `makeHostValueVariable` in
  `dist\icon\qcon-pro-x\icon_qcon-pro-x.js` and compare with
  `..\_baseline\prox-pre-migration.js`: migration parity was 28 / 42 / 21 / 19 / 8. After the S2 fix
  the expected counts are 28 / **40** / 21 / 19 / 8 (the two removed `makeCommandBinding` call sites
  are the fader-touch `Meters: Reset` bindings).
- **Offline verification (no hardware):** `npm run build` then `npm run verify` runs
  `scripts/verify-bundle.mjs`. It loads `dist\icon\qcon-pro-x\icon_qcon-pro-x.js` in a Node `vm`
  whose `midiremote_api_v1` is a recording mock (nested Proxy host stubs, so every host value has a
  traceable path such as `…makeMixerBankZone("Stereo Out")#1.…makeMixerBankChannel()#1.mValue`) and
  asserts the invariants: driver identity + port detection, S2 (no fader-touch command binding),
  S3 (distinct per-channel main VU meters), S6 (`Stereo Out` zone), C4 (meter clamp = segment 12 for
  `0xd`, exercised by driving the VU callback and checking the outgoing MIDI bytes), S1 (Channel L/R
  unscoped bank shift + non-Shift sub-page navigation). `node scripts/verify-bundle.mjs <bundle.js>`
  verifies any bundle; `..\_baseline\prox-pre-migration.js` is the negative control (10 checks fail,
  exit 1, runtime command bindings 62 vs 45 = the 17 removed `Meters: Reset` bindings). The mock's
  `mDefaults` return 8 send slots / 4 cue channels; the script does not need Cubase or the `.api`
  files.
- **Generic bundle smoke check (no hardware):** `npm run smoke` (`scripts/smoke-bundles.mjs`) loads
  every bundle in `dist/` against the same recording mock (`scripts/mock-midi-remote-api.mjs`,
  extracted from `verify-bundle.mjs` 2026-12-27) and fails if a bundle throws while building its
  mapping, creates no device driver, sets up no port detection, or binds nothing. Surface-agnostic
  (Pro X + the example surfaces) — the check for new custom surfaces;
  `node scripts/smoke-bundles.mjs <bundle.js>` checks specific bundles.
- **CI (`.github/workflows/build.yml`):** on push/PR runs `npm ci`, `npm run build`,
  `npm run verify --if-present` and `npm run smoke --if-present`, then uploads `dist/` as the `dist`
  artifact (Node 20, windows-latest, actions checkout/setup-node/upload-artifact v7). `npm run tsc`
  is not in CI (it needs the gitignored `.api/v1` SDK types).

## API 1.3 policy (decided with the user)

- **Compile against API 1.3, do not feature-guard.** Target is Cubase / Nuendo **16+**; documented in
  `docs/authoring.md` and `docs/api-1.3-opportunities.md`. 1.3 is purely additive over 1.2
  (192 insertions, 0 deletions in the `.d.ts`).
- In use: `DetectionSpec.platform` → `applyPlatformFilter()` in `src/engine/core.ts` (per detection
  unit — one unit covers main + all extenders). The Pro X sets none.
- Carried but unused: `enhanceMapping` and `configureEncoderMappings` hooks (no definition uses them
  yet). `maximumMeterValue` is now read by the meter clamp (bug-log C4, fixed).

## Architecture intent (decisions locked with the user)

- **One capability-driven engine** eventually (simple and MCU differ only by which blocks a definition
  declares). Two engines exist today, unified at the entry via `runSurface`.
- **Refactor-migrate, not clean-room rewrite:** the original (wonky) Pro X code is the spec.
- **No asymmetry:** options live in the definition; the "edit the built .js" workflow is gone.
- **v2 next to the old version** during validation; the original is retired afterwards (done
  2026-12-14: device renamed back to `iCON QCon Pro X`, original script removed).
- **Repo scope (decided 2026-12-27):** this repo stays the single home — the QCon Pro X (MCU) surface
  **plus** the generic surface scaffold (`src/surfaces/*` definitions discovered by `tsup.config.ts`,
  `simple` engine, `kit.ts`, `presets.ts`, `npm run new:device`, `docs/authoring.md`). A monorepo
  split or a fresh "multi-controller toolkit" project was considered and rejected for now: the
  reusable core is only ~10 % of the code (kit/types/simple engine/scripts), the MCU engine +
  encoder pages (~6.7k lines) don't transfer to non-MCU hardware, and the build/export harness
  already exists here. Revisit only when 3+ surfaces are actively developed. README widened to
  match (scope section + title). Non-MCU controllers with their own script (CC121) stay standalone —
  note the CC121 script (`D:\_THE LAB\Steinberg_CC121.js` + the Cubase Driver Scripts copy) is **not**
  under version control anywhere yet.

## What the migration changed

- `src/engine/mcu.ts` → `src/engine/mcu/index.ts`; new `src/engine/mcu/options.ts`.
- `src/config.ts` **deleted**; `proxConfig` and the `CONFIGURATION` prepend removed from
  `tsup.config.ts`; `prepend-file` devDependency removed.
- `McuSurfaceOptions` threaded through `src/state.ts` (`createGlobalState(flipDisplayRowsByDefault)`),
  `src/devices/{index,Device,MainDevice,ExtenderDevice}.ts`, `src/midi/index.ts`,
  `src/midi/managers/lcd/{LcdManager,ChannelTextManager}.ts`, `src/mapping/index.ts`,
  `src/mapping/control.ts`,
  `src/mapping/encoders/{index,EncoderMapper,EncoderPage,EncoderPageGroup,page-configs}.ts`.
- `page-configs.pan` became a **factory** `pan(resetPanOnEncoderPush)` (it used to read the global
  config at module scope — bug log C5).
- `src/surfaces/types.ts`: added `DetectionPlatform` + `DetectionSpec.platform` and the optional
  `engine?: "simple"` discriminator; `src/engine/core.ts` gained `applyPlatformFilter()` /
  `applyPortPairDetection()`.
- `src/engine/index.ts` dispatches per `engine`; `tsup.config.ts` builds all definitions generically.
- **Deleted** `src/index.ts` (legacy entry) and the second Pro X definition (it would have produced
  a second script for the same device name); at the cut-over (2026-12-14) the migrated definition
  moved back into `src/surfaces/icon_qcon-pro-x/definition.ts` and took over the device name
  `iCON QCon Pro X`.
- Dead config dropped: `hasIndividualScribbleStrips`, `getMouseValueModeButton`,
  `getSupplementaryShiftButtons`, `shallMouseValueModeMapAllEncoders` (bug log C1/C2).
- `scripts/new-device.mjs` gained an `mcu` template; `@swc/core` is now a declared devDependency
  (pinned `1.3.26`) because the ES5 target requires it.

## NEXT STEP (immediate)

**2026-12-31 - closeout (docs only, no code change; repo head `dbfd9e1`, deployed build `2AFC308B...428A43D8`).** User sign-off on the open 2026-12-28 items: (1) CC121 knob acceleration is "on point" (12 knobs, `Steinberg_CC121.js` SHA `100957D1...87B6239A`) and the Pro X acceleration table (x2 < 40 ms, x1.5 < 90 ms) is accepted as-is -> **P16 fixed**; (2) the missing hardware validation rows for the deployed builds `676F4C96...66B30AAD` (Track LC/HC slope encoders), `E1E25A54...DE9F0986`, `70323EA1...AB492C1A`, `2AFC308B...428A43D8` (encoder acceleration) are recorded in `docs/prox-bug-log.md` (2026-12-31 row) - no open issues; (3) **Shift + Prev / Shift + Next work perfectly** -> **P14 fixed** (the `Marker` category resolves; no switch to `Transport`); (5) the 2026-12-23 jog-wheel-during-playback freeze has not recurred -> **P12 closed** (not an issue; latent notes kept on record only); (6) jog-wheel page scrolling over the channel-strip effects works as intended (per-effect page paging via the PAGE button) -> **P8 scratched**. **No bug-log item is open any more** - only `wontfix` API/hardware rows remain. Remaining roadmap = the deferred API 1.3 candidates + the engine/toolkit items in REMAINING WORK (CC121 script still not under version control).

**2026-12-28 — acceleration capped again + CC121 knobs accelerated (deployed, hardware test pending).** After the second Pro X feel test ("4x feels too fast. Sensitivity might be okay.") the thresholds stay (40/90 ms) and only the factors are reduced: gap < 40 ms → ×2, < 90 ms → ×1.5, else ×1 (was ×4 / ×2). Pro X repo build `2AFC308B…428A43D8` (448 615 bytes), deployed. **CC121** (`D:\_THE LAB\Steinberg_CC121.js`, v1.5 + acceleration, now 24 344 bytes, SHA `100957D1…87B6239A`; backup `D:\_THE LAB\Steinberg_CC121.js.bak-20261228-before-accel`): the same speed-based acceleration added for all 12 knobs (Q1–Q4 = CC 0x20–0x23, F1–F4 = 0x30–0x33, G1–G4 = 0x40–0x43): per knob two shadow relative variables (`knobSpeed<cc>` / `knobSpeedPrev<cc>`) decode the CC (same recentre logic as the Pro X `RelativeSignedBitCCHandler`), measure the gap and add `(factor - 1) * diff / 127` to `knob.mSurfaceValue` via `setProcessValue` — same thresholds (×2 < 40 ms, ×1.5 < 90 ms). Log `[cc121-accel] cc=… gap=…ms diff=… factor=…` (accelerated CCs only). `node --check` OK; offline mock simulation (Q1 / CC 32): 10 fast CC → +10/127 (×2), ~50 ms gaps → +0.5/127 each (×1.5), slow CC untouched. `scripts/mock-midi-remote-api.mjs` gained `page.mAction.mActivate` (the real API has it; the CC121 script binds it). Deployed to `…\Driver Scripts\Local\Steinberg\CC121\Steinberg_CC121.js` (both script copies identical). `npm run verify` 27/27, `smoke` 3/3. **Next: hardware test of the new Pro X factors and of the CC121 knobs; then record the validation row + P16.** (Note: the CC121 script is still not under version control — only the backup + the two identical copies exist.) **User feedback 2026-12-28 (after testing the ×2/×1.5 build):** acceleration level is good — **left as is for now**. Flagged: the Pro X encoders registering only every second indent feels off-putting vs. the CC121, which steps per indent. Cause is hardware — the encoders emit one CC message per two physical detents (measured on the Pro XS encoder, P6; main unit feels the same), so the odd indent produces no MIDI event any script could react to. Only compensation available (not applied): base step of 2 units per CC (= 1/127 per physical detent, the CC121's resolution) — but the jump would land as 2 steps on every second indent, and the base speed would double vs. the tuned ×2/×1.5 table.

**2026-12-28 — encoder speed-based acceleration (Pro X, deployed, hardware feel test pending).** User asked whether the rotaries can change value faster. Findings: Cubase maps every relative CC unit to 1/127 of the parameter's normalized range (P6 probe `diff=1/127`), the hardware sends a fixed ±1 per CC (Pro XS: one CC per two detents), and the MIDI Remote API has no sensitivity/step setting for value bindings (`setValueRange` on the CC binding did not change the rate — P6 build 8) — so the speed-up can only come from the script. `LedPushEncoder.bindToMidi` now creates a shadow `RelativeSignedBitCCHandler` per encoder CC 16..23 (same mechanism as the jog wheel; 16 handlers = main + extender) and, when the gap between two CC messages drops below a threshold, adds `(factor - 1) * diff / 127` to `encoder.mEncoderValue` via `setProcessValue` (the direct binding still adds its own 1/127; both are deltas, so callback order does not matter). Thresholds (`ENCODER_ACCELERATION_THRESHOLDS_MS` in `LedPushEncoder.ts`): first build `< 30 ms → ×8, < 60 ms → ×4, < 120 ms → ×2, else ×1` — **tuned down after the first hardware feel test** (user: "a bit too fast … can throw it from 0 to 127 too easily") to **`< 40 ms → ×4, < 90 ms → ×2, else ×1`** (slow turns behave exactly as before; build `70323EA1…AB492C1A`, 448 613 bytes, deployed). The host-bound `mEncoderValue.mOnProcessValueChange` diff is NOT used as trigger (fires in host-echo bursts — P6 build 4). Calibration log `[encoder-accel] Main|XS ch=… gap=…ms diff=… factor=…` (every accelerated CC + a sparse sample of the rest). Offline: mock-API simulation — 10 fast CC → +70/127 on the encoder value, slow CC untouched; `npm run verify` gained invariant 27 (16 shadow handlers on CC 16..23 of both input ports). `npm run tsc` 0, `verify` 27/27, `smoke` 3/3; repo builds `E1E25A54…DE9F0986` (448 672 bytes) then `70323EA1…AB492C1A` (448 613 bytes), both deployed to the Cubase Driver Scripts folder. **Next: hardware feel test of the tuned thresholds (refresh the remote device), read the `[encoder-accel]` gaps in the Script Console if further tuning is needed; check toggle-type encoders (Monitor, send Pre/Post, plugin On/Bypass) and the Plug-In page XS 8 UI-scale encoder; then add the validation row + update bug log P16.**

**2026-12-28 — Track view: LC/HC slope encoders added (Pro X).** The Track page's extender (XS) encoders are now: 1 Monitor, 2 Input Gain, 3 Phase, 4 Low Cut Freq, 5 Low Cut Slope (`mPreFilter.mLowCutSlope`), 6 High Cut Freq, 7 High Cut Slope (`mPreFilter.mHighCutSlope`), 8 empty (were 1–5 + 3 empty). Slopes are plain rotary parameters (display mode Wrap, no push action; the LC/HC On toggles stay on the freq encoders' push). `src/mapping/encoders/track-page-configs.ts` `trackPage` extender array + doc comment; README/checklist updated. Offline mock check: Track 1 subpage XS slot order = mMonitorEnable, mGain, mPhaseSwitch, mLowCutFreq, mLowCutSlope, mHighCutFreq, mHighCutSlope, unassigned; X1–8 Quick Controls unchanged. `npm run tsc` 0, `verify` 26/26, `smoke` 3/3; repo build `676F4C96…66B30AAD` (446 286 bytes), deployed to the Cubase Driver Scripts folder. **Next: hardware check (refresh the remote device in Cubase).**

**2026-12-28 — blink fix, tempo sync kept, fader level transient (Pro X).** (a) Blink bug: `applyBlinkPhase` only checked `logicalOn`, which the physical press/release echo resets to 0 (`onSurfaceValueChange`) — pressing the selected view button stopped its blink (LED stuck solid); "on" is now `logicalOn || ledValue` (the sticky `setLedValue` override). (b) A fixed 500 ms blink (`BLINK_PERIOD_MS`) was built and tried briefly, then **reverted the same day** — tempo-synced blinking (one full blink per project-tempo beat, `mOnChangeTempoBPM`) is restored: no measurable responsiveness cost, user preference. Both blink features (view buttons + recording blink) share the ticker. (c) **Fader level transient:** while a fader is touched and its display value changes, the fader's parameter value (its level — not the meter — e.g. `-3.2`) is shown on the primary (top) scribble row in place of the encoder parameter (e.g. Pan) for 3 s; the timer restarts per change; cleared early when the encoder parameter value changes (turning Pan) or the parameter title changes (view switch). `ChannelTextManager`: `faderValueTransientActive` + `showFaderValueTransient` / `hideFaderValueTransient` / `clearFaderValueTransient`; only triggered while `isFaderTouched` (touch), so host / automation value changes don't pop up. Offline mock-API simulation: fader value `-3.2` appears on the primary row, reverts to `Pan` after the 3 s timeout (timerUtils tick), an encoder value change replaces it with the parameter value (`C`), untouched fader changes show nothing. `npm run tsc` 0, `verify` 26/26, `smoke` 3/3; repo build `DB1E7726…87AE3940` (446 107 bytes), deployed to the Cubase Driver Scripts folder. **Hardware-validated 2026-12-28** — user: fader level transient works "as intended (better even, because I wanted it only on the PAN view, but it's everywhere and that's handy)" and the view-button LEDs behave (lit / selected blinks / blink survives presses). Note the fader transient applies in **every** view (per-channel display logic, not view-scoped) — the user prefers it that way.

**2026-12-28 — encoder-view buttons lit by default, selected view blinks (Pro X).** `LedButton` gained a gate-independent blink mode (`setBlinkAlways`); the blink ticker (`src/midi/ledBlink.ts`) no longer short-circuits on the recording gate — the gate is passed into `applyBlinkPhase(context, phaseOn, recordingGateActive)` and each button decides (`setBlinkWhenOn` recording blink unchanged). `EncoderPageGroup.onActivated` blinks its activator button, `onDeactivated` clears the blink and re-sends a solid LED; `makeHostMapping` lights all six encoder-view buttons (Track, Send, Pan, Plug-In, EQ, Instrument) on activation (after the `bindLifecycleEvents` LED reset). Default view on activation = Pan (first group). Offline mock-API simulation: all six LED notes 40–45 on after activation, Pan (42) toggles 127↔0 on the tempo-synced ticker, pressing EQ restores 42 solid and blinks 44. `npm run tsc` 0, `verify` 26/26, `smoke` 3/3; repo build `0FFFE66C…143749B2` (443 018 bytes). **Hardware-validated 2026-12-28** (see the blink-fix entry below).

**2026-12-27 — CC121 F1–F4 restored (config only, no script change, same deployed build `D9FB16E3…32D7`, 439 149 bytes).** The CC121's missing piece was the **legacy built-in "Steinberg CC121" device** (Device Setup → Steinberg CC121 → "User Assignable" bank), not the MIDI Remote script. Its function-button key commands had been factory-reset (F1/F2 = Zoom Out/In, F3/F4 = Zoom Out/In Vertically) when Cubase replaced `Defaults.xml` on 2026-12-21 02:20 — the pre-reset file is still on disk as `…\Cubase 16_64\Defaults (Trashed)` and holds the user's values: Function1 = `Mixer / Meters: Reset`, Function2 = `Window Zones / Show/Hide Left Zone`, Function3 = `Window Zones / Show/Hide Lower Zone`, Function4 = `Window Zones / Show/Hide Right Zone`. Patched those four `Category`/`Command` strings in `…\Cubase 16_64\Defaults.xml` (group `Steinberg CC121`) on 2026-12-27 with Cubase closed — backup `Defaults.xml.bak-20261227`, all four command names verified in Cubase 16's `Key Commands.xml`; Foot SW (`Transport / Record`) and the working port selection (`Windows MIDI / Steinberg CC121-1`) left untouched. **Hardware-validated 2026-12-27** (user: "Everything is working correctly" — F1 Reset peaks, F2 left zone, F3 lower zone, F4 right zone all work). Next immediate steps: (1) check the Script Console `[commands] … unavailable: …` line for P14 and switch the two Insert bindings to `Transport` if unavailable, (2) decide on the P12 jog pulse/reset fix (needs hardware validation), (3) hardware validation of Shift+Prev/Shift+Next markers, PAN page 3 Volume view, F3/F4, jog + SCRUB page scrolling, (4) `feat/api13-quick-controls` + `feat/track-encoder-layout` **merged into `main` 2026-12-27** (fast-forward, 31 commits), (5) F8 unassigned / F1–F16 list, (6) optional P8, (7) `actual_surface.jpg` **gitignored 2026-12-27**.

**2026-12-24 (diagnostics only, no code change, same deployed build `D9FB16E3…32D7`, 439 149 bytes).** Three user-reported symptoms all disappeared after one plain Cubase restart (2026-12-23 17:31) — see bug log P11–P14 and the 2026-12-24 validation row: **P11** locate-to-marker moving both locators = Cubase Transport preference `SetCycleOnLocateMarker` (was `1` in `…\Cubase 16_64\Defaults.xml`, now `0`; global preference, only read at start / written on exit — hence "fixed by a restart"); **P12** jog wheel freezing Cubase while playing = stale MIDI Remote state, **latent and unfixed** (jog command outputs stay at `1`, command fired inside the wheel's MIDI-input callback); **P13** CC121 MIDI Remote device instance empty (script intact, duplicate `CC121` port names in `Port Setup.xml` + legacy "Steinberg CC121" device holding `6 - Steinberg CC121-1`); **P14** Shift+Prev / Shift+Next bound to category `Marker` while Cubase 16 lists those commands under `Transport` (verify). Next immediate steps: (1) CC121 recovery (clean duplicate MIDI ports, remove + re-detect the MIDI Remote device, bug log P13), (2) check the Script Console `[commands] … unavailable: …` line for P14 and switch the two Insert bindings to `Transport` if unavailable, (3) decide on the P12 jog pulse/reset fix (needs hardware validation), (4) rest of the 2026-12-21 list unchanged: hardware validation of Shift+Prev/Shift+Next markers, PAN page 3 Volume view, F3/F4, jog + SCRUB page scrolling, (5) merge decision for `feat/api13-quick-controls` + `feat/track-encoder-layout`, (6) F8 unassigned / F1–F16 list, (7) optional P8, (8) commit or gitignore `actual_surface.jpg`.

**2026-12-21 (end of day) — handoff.** Work is on branch `feat/track-encoder-layout` (pushed to origin 2026-12-21, not merged). Rounds since 2026-12-19: night-mode removal + tempo-synced recording blink only; F3 = `Edit / Ruler Display Format` (cycles the ruler notation, command pulsed via a hidden-variable pool); F4 = `Edit / Snap On/Off`; Shift + Prev = `Marker / Insert Marker` (position marker at the cursor) and Shift + Next = `Marker / Insert Cycle Marker` (cycle marker on the active track); layer-2 "Add" note (89) unbound; the old `Transport / Insert Marker` category does not exist in Cubase 16 (`Marker / Insert Marker` is the real one - fix in `938ee8f`); jog wheel default Jog/Nudge/Zoom restored (SCRUB activates wheel page scrolling on multi-page views / bank paging on the Plug-In page only - `jogWheelGate.ts`); PAN page 3 = Volume view (`pageConfigs.volume` - encoders = channel volume, the main scribble row shows live volume values); F-button LEDs are NOT script-addressable (F1 probe, bug log P9, assumed for all F1-F16); LCD inverted-text probe found nothing (bug log P10, local branch `probe/lcd-invert`, not merged). Deployed build `D9FB16E3…32D7` (439 149 bytes). Next immediate steps: (1) user hardware validation of the 2026-12-21 batch (Shift+Prev / Shift+Next markers, PAN page 3 Volume view, F3/F4, jog wheel + SCRUB page scrolling), (2) decide on merging `feat/api13-quick-controls` + `feat/track-encoder-layout` into `main`, (3) F8 is unassigned; F1-F16 fine-tuning still open to the user's list, (4) optional P8 (Gate strip-bank wheel paging) or remove the dead strip-bank helper, (5) commit or gitignore `actual_surface.jpg`.

**UI scaling control is done, merged into `main` and hardware-validated** (build 11
`33C8884D…4EC3`, deployed): raw CC 23 via absolute binding, one scaling pulse per CC unit (one
scale step per CC event; the Pro XS encoder sends one CC per two physical detents — hardware
limitation, pan behaves the same). Build 10's 2× compensation made the second detent jump two steps
and was reverted. Hardware-confirmed: works per CC event, no pan leak, static `Scale` label, no
value popup, lower strip row = normal meter, channel 8 pans normally on the Pan page. **Next up:
pick the first API 1.3 feature** (below).

The Plug-In encoder page round is done and merged (`feat/plugin-slot-switch`, 2026-12-19): insert
slot stepping from the controller, banner ` - Insert N`, scrub-wheel parameter-bank paging, bank
wrap disabled. API findings from that round: `docs/api-1.3-opportunities.md` § "Plug-In encoder page
findings" (incl. the `accessSlotAtIndex` hazard, bug log P4 — never create/index viewers inside
callbacks) and bug log P1–P5. UI scaling findings: bug log P6.

**No API 1.3 feature has been chosen yet — pick one** from the candidates below (all verified
feasible on Cubase 16.0.5):

1. **`canPerform()` gating** (small, quick win) — evaluate availability at mapping activation (probe:
   `Channel & Track Visibility/Channel and Rack Configuration 1` → false, others true), gate/skip
   unavailable commands; optionally add support to `mapCommands` in `src/mapping/presets.ts`.
2. **DirectAccess numeric readouts / filtering** (medium) — `convertParameterProcessValueToPlain()` +
   `getParameterDisplayUnits()` (e.g. selected-track `Volume` tag 1025 → `-4.20` dB), optionally
   `getParameterProcessValueType()` / `isParameterAutomatable()`.
3. **`mPluginManager` plugin browser** on the Plug-In encoder page (biggest; needs UX decisions) —
   browse the `Default` collection (269 entries) of the focused insert slot and load/reset via
   `trySetSlotPlugin(mapping, slotID, UID, dontAskDiscard)` / `resetSlotPlugin`. Note: the plugin's
   parameter pages come from the **Remote Control Editor** (not derivable from DirectAccess — bug
   log P1), and `accessSlotAtIndex()` must not be used (P4).

Start on a new branch off `main` (e.g. `feat/api13-…`). `probe/api13` stays local for reference.
The Cubase folder currently holds build `D9FB16E3…32D7` (`main`, device `iCON QCon Pro X`); `main` now builds `7338FFAE…6361737C` (activation-log text only — reload scripts to pick it up).
## REMAINING WORK

The migration, the S1–S7/C4 bug round, the cut-over (device name `iCON QCon Pro X`), the
recording-blink feature, the Plug-In page round (`feat/plugin-slot-switch`) and the UI scaling
control (`feat/ui-scaling-control`) are done, hardware-validated and merged into `main`. The 2026-12-20/21 rounds (on `feat/track-encoder-layout`) were **merged into `main` 2026-12-27** (fast-forward, 31 commits incl. `feat/api13-quick-controls`).

**Closed 2026-12-31:** bug-log P8 (Gate strip bank - not an issue, scratched), P12 (jog wheel during playback - not an issue), P14 (Shift marker bindings - hardware-verified, the `Marker` category works), P16 (encoder speed - acceleration accepted for Pro X and CC121). No bug-log item is open any more; the deferred API 1.3 candidates below are the only feature roadmap.

1. **Deferred API 1.3 features** — candidates: `canPerform` gating, DirectAccess numeric readouts,
   plugin browser (DECLINED 2026-12-19; see NEXT STEP; probe results and Plug-In page API findings in
   `docs/api-1.3-opportunities.md`). The temporary probe lives on local branch `probe/api13` (not
   merged).
2. **Deliberately not implemented (API)** — parameter-bank page counter for plugins (no page
   count/index; pages are Remote Control Editor pages — bug log P1). Optional future idea: a
   user-maintained per-plugin page-count table (e.g. `{"Frequency": 28}` from the RCE window) —
   cheap, zero walking.
3. **Housekeeping** — hidden `buttons.number` visibility-preset bindings in
   `src/mapping/control.ts` (invisible default buttons) remain candidates for `canPerform` gating /
   removal. Merged branches are deleted locally and on origin.
## Gotchas / notes

- **PowerShell `**` is not recursive.** Use `Get-ChildItem -Recurse -Filter *.ts` for greps.
- **`@swc/core` is required for the ES5 target** and is now declared (exact `1.3.26`, the version the
  committed lock always resolved). Without it, `npm run build` fails with
  `@swc/core is required for es5 target`.
- **Bundle hashes are toolchain-sensitive.** The validated artifact on disk (`D2A4EE2E…0A4C`) was
  built while an undeclared, newer `@swc/core` happened to be installed; a rebuild with the pinned
  1.3.26 (`88F158B4…A8E6`) differs *only* in SWC helper identifiers (`_array_like_to_array` →
  `_arrayLikeToArray`, …) — check with
  `git diff --no-index <live.js> dist/icon/qcon-pro-x/icon_qcon-pro-x.js`. Use the binding
  counts (migration parity 28/42/21/19/8; current 28/**40**/21/19/8 after the S2 fix), not the hash,
  as the regression invariant.
- **esbuild 0.19.5 rejects `const`→ES5** when invoked directly; `tsup` works fine with
  `target: "es5"` — always build via `npm run build`/`npx tsup`.
- `MR_CustomValueVariable`/`MR_Value` don't exist — the SDK type is `MR_SurfaceCustomValueVariable`.
- **Export path:** this repo exports `Local/icon/qcon-pro-x/icon_qcon-pro-x.js` (slugified, device
  `iCON QCon Pro X`). Older/pre-migration builds installed into `Local/icon/qcon_pro_x/` (underscore)
  with the same device name — never let two scripts declare the *same* device name.
- `detectionUnit.mPlatformFilter` is a **property** (not a method) and belongs to the detection
  *unit*, not the port pair.
- `.env`, `.api/`, `dist/`, `node_modules/` are gitignored — recreate `.env`/`.api` on a new machine.
- **Bug log S7 (extender input dead while feedback worked) was stale Cubase state, not a script bug:**
  resolved 2026-12-14 by clearing the qcon `*_globalmappings.json` user settings, removing/re-deploying
  the script, restarting Cubase and letting it re-detect the device. If it recurs, repeat that reset
  and check the port assignment (`Input 1 - Extender` ↔ `iCON QCON Pro XS1 V2.08`).
- **Hardware results (2026-12-14, Cubase 16):** S2–S5 and C4 confirmed good; both surfaces (Pro X +
  QCon Pro XS extender) work with the bug-fix build `6DD0EE03…2C9B` (v2 name). The cut-over build
  `59B70C56…DB82B` only renames the device to `iCON QCon Pro X` (no binding changes).
- **LED brightness is binary on the Pro X (probed 2026-12-18):** note-on velocity does not dim the
  LEDs — velocities 127, 96, 72, 64, 48, 32, 16 and 1 on notes 40-47 (encoder-assign row) all lit at
  full brightness. So no "half power" LED state via MIDI. Software blinking was also prototyped
  (`probe/led-blink`, `a9260fc`..`da15c33`): it works as a steady ~4.6 Hz blink via `page.mOnIdle`
  (~9.1 Hz; engine idle ~11 Hz; `makeRepeating()` fires once and never repeats on Cubase 16), but
  the clocks are too slow/jittery for a dim illusion. All measurements + the blink recipe:
  `docs/led-blink-findings.md`. Blinking is now used on `main` for the transport **Record** button
  and the per-channel **record-enable** buttons — both blink only while recording is actually
  happening (blink gate on `mStart && mRecord`; `LedButton.setBlinkWhenOn(true)` +
  `src/midi/ledBlink.ts`). The XS occasionally ignored one LED message for its strip-8 record LED
  (extender note 7) when 3+ LEDs blinked — mitigated by duplicate sends, rotated send order and a
  re-assert on the `timerUtils` idle tick (hardware-validated 2026-12-18). The velocity probe also
  showed that `devices[0]` is the **extender**
  (`options.devices = ["extender", "main"]`) — pick the main via `ports.isExtender`.
- **Cubase's Duktape is ES5:** `Array.prototype.find` (and other ES6 methods) do not exist at runtime
  (`TypeError: undefined not callable (property 'find' of [object Array])`) — use loops / `filter`.
- **API 1.3 probing quirks (learned 2026-12-14):** never *read* a host callback slot (`page.mOnActivate`)
  back — Cubase throws `Error: DukValue is uninitialized (line 112)` and aborts the script load; only
  assign it. `console.log` output shows in the Script Console's *Log Messages* tab (not *Error
  Messages*). Host version = `mDefaults.getAppName()` + `mDefaults.mAppVersion.getVersionString()`.
- **Side note (not yet done):** the visibility-preset bindings in `src/mapping/control.ts` use
  `buttons.number`, which on the Pro X are the hidden, un-MIDI-bound default buttons (and the probe
  showed `Channel and Rack Configuration 1` has `canPerform() === false`). Candidate cleanup /
  re-purpose.
- **User-mapping overrides beat the script (2026-12-19):** Cubase's MIDI Remote mapping editor saves
  per-device overrides into `…\Steinberg\Cubase\MIDI Remote\User Settings\icon_qcon-pro-x_<hash>_globalmappings.json` (a `UserMapping`/`HostBindings` entry). A stray manual binding of
  `Windows / User Interface Scaling: Decrease` to the XS encoder-8 value (SurfaceElementValue on the
  8th PushEncoder) there replaced the script's Pan binding for channel 8, and re-deploying the script
  does not remove it. Fix: with Cubase closed, delete that `*_globalmappings.json` (backup kept at
  `…\Steinberg\Cubase\icon_qcon-pro-x_globalmappings.broken-20261219.bak`) and reopen Cubase. Check
  that file first whenever a single control "stops working" after fiddling in the mapping editor.
- **UI scaling control (2026-12-19):** the Cubase key commands are `Windows` /
  `User Interface Scaling: Increase` and `Decrease`. `MR_CommandBinding` cannot be triggered from
  script code, so the commands are bound to hidden surface custom value variables on the shared
  `MR_DeviceSurface` (`Device.surface` now exposes it) and are pulsed with `setProcessValue(1)` →
  reset to `0` after 75 ms (150 ms step spacing) from `timerUtils` timers (proven on hardware).
  Input is a custom value variable (`uiScaleEncoderRaw`) bound **absolute** to the XS encoder 8's
  CC 23 on the extender input port; decode raw CC: `1..63 → +(raw)`, `65..127 → -(raw - 64)`.
  **Hardware fact:** the Pro XS encoder sends one CC message per TWO physical detents (CC 1 CW,
  CC 65 CCW; pan on that encoder also moves every two detents; all bindings on CC 23 see the same
  events — measured with probes). One pulse per CC unit (one scale step per CC event); do NOT
  multiply the pulses per CC (build 10 `DETENTS_PER_CC = 2` made the second detent jump two steps).
  The relative-signed-bit decode is a dead end (only fires every two CC units due to the hardware
  rate). **Do not** read or wrap `mEncoderValue.mOnProcessValueChange`
  (host callback slot: reading back throws `DukValue is uninitialized` and aborts the script load
  mid-way — build 3), and the host-bound dummy value gives no per-detent feedback on the Plug-In
  page (build 4: bursts, overshoot). Do **not** skip the Plug-In page's dummy ("unassigned") value
  binding for that encoder — on Cubase 16 the previously active subpage's binding (Pan) then stays
  active and encoder 8 keeps panning channel 8 (build 2). Display: static `Scale` label only;
  `ChannelTextManager.setParameterValueDisplaySuppressed(context, true)` while the page is active
  (suppresses host dummy value popups; the lower strip row is the normal meter). `npm run verify`
  throws if the bundle reads a surface callback slot while loading (mock models the DukValue error).
  Cubase does not expose the scaling value or a host value for it (bug log P6) — no value is shown.
  `[ui-scale]` stage logs go to the Script Console *Log Messages* tab.
- **Bug fixes changed the emitted mapping counts on purpose:** the fader-touch `Mixer » Meters: Reset`
  bindings are gone (2 fewer `makeCommandBinding`). Don't "restore parity" against the baseline.

- **Plug-In page / insert-effect API rules (2026-12-19):** never call
  `insertEffectsViewer.accessSlotAtIndex()` (or `getRuntimeID` on such viewers) inside host
  callbacks — it wedges the MIDI Remote mapping (bug log P4; needs a real Cubase restart).
  `viewer.mAction.mNext/mReset.trigger(mapping)` and
  `mParameterBankZone.mAction.mNextBank/mResetBank.trigger(mapping)` work **only from timer
  callbacks** (`timerUtils`), not from value-binding `mOnValueChange` handlers.
  `mOnEncoderValueTitleChange` gives `(title1, title2)` — title1 = group/plugin title, title2 =
  parameter name (`ChannelTextManager` default name builder `(t1, t2) => t2`).
  `mParameterBankZone` has no page count/index; the pages are the plugin's Remote Control Editor
  pages (Frequency = 28). **Never call `setWrapAround(false)`** — on Cubase 16 it switches the bank zone from the RCE pages to the raw parameter list (Frequency: 44 pages of odd parameters; bug log P5); default = wrap at the ends.
  `mJogLeftValue/mJogRightValue.mOnProcessValueChange` never fires for values the `JogWheel`
  decorator sets via `setProcessValue` — use `JogWheel.addJogCallback(cb)`. The "Jog Wheel" sub
  page area has a binding-less `Jog Wheel Overridden` sub page (switched in while the Plug-In page
  is active; `jogWheelSubPages` exported from `src/mapping/control.ts`); wheel bank paging is
  gated by a `Plugin Wheel Paging` sub page area (`On` only while the page is active AND Scrub is
  enabled). Channel/bank buttons 46–49 cannot be lit by the script (hardware, bug log P3).

- **Jog wheel / TAB / LEDs (2026-12-19 session 2):** `JogWheel` now exposes raw event outputs (`mJogLeftValue/mJogRightValue` — page callbacks & Plug-In bank-paging action bindings) and command outputs (`mJogCommandLeftValue/mJogCommandRightValue` — Jog/Nudge/Zoom command bindings in `control.ts`); `src/mapping/jogWheelGate.ts` suppresses the command outputs while a multi-page view or the Plug-In page (`usesJogWheel`) is active. Multi-page wheel page scrolling is gated by SCRUB (`EncoderPageGroup.pageScrollEnabled`); Shift+activator = previous page; the old `Jog Wheel Overridden` subpage / `jogWheelSubPages` export was removed. `bindMouseValueControl` was deleted: SENDS is now the general TAB (`Show Next Tab` / Shift+Sends `Show Previous Tab`, rotating 16-variable pulse pool, LED permanently lit via lifecycle activation callback). XS encoder 8 TAB removed (Channel Settings window tabs are not command-accessible — bug log P7). Empty-channel Mute/Solo/Record/Select LEDs are cleared on unassign (`src/midi/index.ts` `trackTitle.mOnTitleChange`).

## Key files

- Authoring: `docs/authoring.md`, `src/surfaces/{types,kit,index}.ts`, `src/mapping/presets.ts`,
  `src/midi/bindings.ts`, `src/engine/{core,simple,index}.ts`, `src/entry.ts`, `tsup.config.ts`,
  `scripts/new-device.mjs`, `scripts/smoke-bundles.mjs`, `scripts/mock-midi-remote-api.mjs`,
  `scripts/verify-bundle.mjs`.
- MCU engine: `src/engine/mcu/{index,options}.ts` → devices (`src/devices/*`), MIDI (`src/midi/*`),
  mapping (`src/mapping/*`), `src/state.ts`.
- Pro X: `src/surfaces/icon_qcon-pro-x/definition.ts` (the built one) and
  `src/surfaces/icon_qcon-pro-x/options.ts` (shared detection + options).
- Spec/logs: `docs/prox-functionality-checklist.md`, `docs/prox-bug-log.md`,
  `docs/api-1.3-opportunities.md`.
- Baseline for A/B: `..\_baseline\prox-pre-migration.js`.

## Suggested first command when resuming

```
git checkout main && git pull
npm ci
# re-create .api/v1 from Cubase 16 if missing (see Environment setup)
npm run tsc          # must be 0, no output
$env:CUBASE_DRIVER_SCRIPTS_PATH="$env:TEMP\cubase_export_test"; npm run build   # must be EXIT 0
npm run verify       # 26 checks
npm run smoke        # every bundle in dist (Pro X + examples)
```
Then see **REMAINING WORK** (deferred features / optional branch cleanup).
