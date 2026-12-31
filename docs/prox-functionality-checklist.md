# Pro X — Functionality Checklist (migration spec)

Purpose: capture **everything the current Pro X script does**, so the unified engine + a Pro X
definition can be validated against it. This is the acceptance spec for the `feat/unify-engine`
migration. It describes *required behavior*, independent of how it is implemented.

Legend: `[ ]` to verify on hardware · `[API]` = limited by the MIDI Remote API (not a bug) ·
`[?]` = suspicious / known problem area (see `prox-bug-log.md`).

Target hardware: **iCON QCon Pro X** (main) + optional **QCon Pro XS** extenders, MCU protocol.

---

## 1. Driver, ports & devices

- [ ] One device driver: vendor `iCON`, device `QCon Pro X` — the migration build uses the distinct
  device name `QCon Pro X v2` so both scripts can be installed side by side (§16). Target API 1.3
  (Cubase / Nuendo 16).
- [ ] MIDI input + output port per physical device.
- [ ] Port auto-detection by name:
  - main: input/output name starts with `iCON QCON Pro X `
  - extender N: input/output name starts with `iCON QCON XS{N}`
- [ ] Config `devices` selects which units are present (e.g. `["extender","main"]`); each unit
  owns 8 mixer channels; channel index continues across units.
- [ ] Supports single main unit and main + N extenders.

## 2. Channel strips (8 per device)

### 2.1 Push encoders
- [ ] Encoder rotation drives the current encoder-assignment parameter (value binding).
- [ ] LED ring reflects value; ring display mode follows the active assignment
  (single-dot / boost-cut / wrap / spread).
- [ ] Encoder push: toggles the assignment's push parameter (e.g. EQ band on/off, send on/off),
  or runs an assignment-specific push action; shift+push resets to a known default where defined.
- [ ] LED ring reset when the channel becomes unassigned.
- [ ] Encoder assignment page changes update the encoder value bindings (see §5).

### 2.2 Scribble strip (dual-row LCD per channel)
- [ ] Row shows **track name** (lower row by default because `flipDisplayRowsByDefault`).
- [ ] Shows **parameter name** and, while a value changes, the **parameter value** (timed revert).
- [ ] Shows **push parameter value** briefly when an encoder is pushed.
- [x] Moving a fader (touched) shows the **fader's parameter value (its level, not the meter)** on
  the primary name/value row in place of the encoder parameter (e.g. `Pan`) for 3 s — the timer
  restarts per value change; cleared early when the encoder parameter value changes or the page
  changes (2026-12-28, `ChannelTextManager` fader value transient). **Hardware-validated
  2026-12-28** (build `DB1E7726…87AE3940`) — works in **every** view (not only `Pan`; the user
  prefers it that way).
- [ ] Secondary row shows **meter peak level**, or **fader parameter name/value** while the fader
  is touched (when `hasSecondaryScribbleStrips`).
- [ ] Names abbreviated/centered/padded to the display width; non-ASCII stripped.
- [ ] Display rows can be **flipped** (Shift + Display Name/Value).
- [ ] Unassigned channel => display cleared.

### 2.3 VU meter (per channel)
- [ ] Meter level from host VU, scaled to the hardware's 12-segment range, with peak.
- [ ] Meter refresh keeps LEDs from dimming (periodic resend).
- [ ] Cleared when channel unassigned by banking.
- [ ] Channel-meter enable/disable and overload-clear respected.

### 2.4 Channel buttons
- [ ] Record / Solo / Mute / Select: value bindings with LEDs (toggle).
- [ ] Record-enable LED blinks while the track is record-enabled **and** recording is actually
  happening (blink gate on `mStart && mRecord`; tempo-synced — one full blink per project-tempo
  beat via the `src/midi/ledBlink.ts` ticker, see
  `docs/led-blink-findings.md`). Solid while armed but not recording / stopped.
- [ ] LED turns off when the channel becomes unassigned.
- [ ] Solo Defeat LED reflects solo state `[API/HW]` — no host value, and the button LED is not MIDI-controllable (bug log B2).

### 2.5 Faders
- [ ] Motorized fader bound to channel volume; host drives motor.
- [ ] Touch sensitivity; moving a touched fader writes automation; motor respects touch.
- [ ] Fader movement tone-down (no duplicate motor messages).
- [ ] Fader goes down/clears when channel unassigned.

## 3. Master section (main unit only)

- [ ] **Main fader**: selected by config — either the main mix bus volume, or the Control Room
  main level (`mapMainFaderToControlRoom`). Motorized + touch.
- [ ] **Master display**: shows `MASTER`, meter peak, and fader parameter name/value on touch.
- [ ] **Main VU meters** L/R driven by the main channel VU (true stereo, per-channel meter —
  bug log S3).
- [ ] **Jog wheel**: Jog vs Scrub mode (Scrub button toggles), jog left/right via Transport
  commands; in Zoom mode can zoom (`disableJogWheelZoom` turns this off). On the **Plug-In** encoder
  page the wheel is overridden: while the Scrub mode is enabled (Scrub button LED on) it pages the
  plugin's parameter banks instead (no Jog/Nudge commands fire there).
- [ ] **Display LEDs**: SMPTE / Beats reflect the active time format; Solo LED.

## 4. Function buttons (F1–F16)

- [x] 16 function buttons across **two layers** (F1–F8 notes 54–61, F9–F16 layer-2 notes 62–69), NO Shift variants (implemented 2026-12-19, build `A93B0F42…65305`): Layer 1 = F1 `Control Room / Switch: Folddown Select` (downmix preset cycle; F-button LEDs not script-addressable — bug log P9), F2 Redline Monitor (`mControlRoom.mMainChannel.mBypassInserts` value binding, toggle), F3 `Edit / Ruler Display Format` (cycles the ruler notation: Bars+Beats → Seconds → Timecode → …), F4 `Edit / Snap On/Off (snap on/off toggle)`, F5 `Project / Folding: Toggle Tracks`, F6 `Project / Folding: Toggle Selected Track`, F7 `Automation / Show Automation`, F8 unassigned (LED dim-room / night mode removed 2026-12-20); Layer 2 = Mixer visibility toggles + unfold (F9 Views: Channel Strip, F10 Views: EQs, F11 Views: Inserts, F12 Views: Sends, F13 Views: Quick Controls, F14 Views: Routing, F15 Views: Cue Sends, F16 Expand: Channel Strip).
- [x] Default command mapping as above (replaces unassigned state; command bindings have no LED state).
- [ ] Both layers surface as individual buttons in the editor.

## 5. Encoder assignments

Assignment buttons: `Track`, `Send`, `Pan`, `Plug-In`, `EQ`, `Instrument`. Selecting one activates
its page group; page number shows on the segment display (Assignment display); single-page
assignments leave it blank.

- [x] **Encoder-view (assign) buttons:** all six are **lit by default**; the **selected** view's
  button **blinks** (tempo-synced via `LedButton.setBlinkAlways` + the `/midi/ledBlink` ticker,
  2026-12-28). The default view on activation is `Pan` (first group). Blinking survives pressing
  the button. **Hardware-validated 2026-12-28** (build `DB1E7726…87AE3940`).

- [ ] **Track**: Monitor, Pre-Gain, Phase, Low-Cut (freq/enable), High-Cut (freq/enable), Selected
  Track Quick Controls.
- [ ] **Send**: Send levels/enable (8), Send Pre/Post, Cue 1–4 send level/enable (if host supports).
- [ ] **Pan**: page 1 = pan per channel; push resets pan (`resetPanOnEncoderPush`) instead of
  toggling monitor, when configured. Page 2 = Monitor / MIDI Thru (`mMonitorEnable`). Page 3 =
  Volume view — encoders control the channel volume, the primary scribble row shows the
  live volume value (`ChannelTextManager.setMainRowShowsFaderValue`), peaks keep showing on the
  second screen.
- [ ] **Plug-In** (remote insert-slot stepping on the Plug-In button, `feat/plugin-slot-switch`):
  Plug-In = next occupied insert slot of the selected track, Shift+Plug-In = previous; empty slots
  skipped (`followPluginWindowInFocus().excludeEmptySlots()`); wrap-around at both ends (forward via
  the viewer's `mReset`, backward via the DA slot list + `mNext`). Banner shows the plugin name and
  ` - Insert N` (slot number from the viewer title). XS encoders 1–3 = plugin On / Bypass / Edit,
  X encoders = the plugin's Remote Control Editor parameter pages; Channel ◀ ▶ page the
  parameter banks (host wraps at the ends — do **not** call `setWrapAround(false)`,
  bug log P5); with Scrub enabled the jog wheel also pages the banks. No page
  count/index is shown — the API doesn't expose one (bug log P1).
- [ ] **EQ**: EQ bands 1&2 then 3&4; push toggles band enable (gain push inverts gain).
- [ ] **Instrument**: page 1 = VST quick controls; then channel-strip Gate/Compressor/Tools/
  Saturation/Limiter (push last encoder toggles effect bypass).
- [ ] Channel Left/Right navigate encoder **parameter pages** (`mapChannelButtonsToParameterPageNavigation`)
  — on the Plug-In page they page the plugin's parameter banks (clamped at first/last page);
  Shift + Channel Left/Right move the **fader bank** by one (binding overlap triaged in bug log
  S1: sub-page-scoped bindings take precedence over the unscoped shift bindings — by design)

### Track-focused views (2026-12-19, branch `feat/track-encoder-layout`)
- **Track** (single page): Quick Controls 1–8 on X; Monitor / Input Gain / Phase / Low Cut Freq / Low Cut Slope / High Cut Freq / High Cut Slope on XS 1–7 (XS 8 empty; slopes added 2026-12-28). Banner right labels per unit: `Quick Controls` (X), `Channel` (XS).
- **Equalizer 1/2, Sends 1/2, Cues, VST Quick Controls, Gate/Compressor/Tools/Saturator/Limiter:** 8 params on X, global controls (band/send/bypass On toggles, On/Bypass/Edit, etc.) on XS; Channel ◀ ▶ page parameter banks on VST QC/strip effects; Shift+view button (activator) = previous page; VST QC is skipped on non-instrument tracks (cached DirectAccess probe → Gate, follows track changes).
- **Jog wheel (2026-12-20):** the wheel keeps its default host behaviour (Jog / Nudge / Zoom per the Jog Wheel sub page and zoom mode) on every view; only while SCRUB is activated for wheel paging (multi-page views: page scrolling; Plug-In page: parameter-bank paging) are the host Jog/Nudge/Zoom commands suppressed (`jogWheelGate`) and the wheel rolls through the pages instead. The SCRUB LED mirrors the active paging mode; the mode resets when leaving the view. Gate strip bank page: closed 2026-12-31 - jog-wheel page scrolling over the channel-strip effects works as intended (per-effect page paging via the PAGE button; P8 scratched). **P12 closed 2026-12-31 (not an issue any more; the latent notes on the non-reset wheel command outputs stay on record only):** spinning the wheel while playing once hung Cubase until a restart (2026-12-23); not observed since.
- **XS encoder 8 TAB:** removed (Cubase 16 Channel Settings window tabs are not command-accessible — bug log P7; all command candidates tested).

## 6. Transport & locators

- [ ] Rewind / Forward (Shift => Return to Zero / Go to End).
- [ ] Stop / Play / Record (toggle states).
- [ ] Record LED blinks while recording is active — only while recording is actually happening
  (blink gate on `mStart && mRecord`; `LedButton.setBlinkWhenOn` + `src/midi/ledBlink.ts` ticker,
  tempo-synced: one full blink per project-tempo beat; see `docs/led-blink-findings.md`).
- [ ] Cycle toggle; Punch (Auto Punch In) `[API]` LED.
- [x] Markers: Prev / Next = `Transport / Locate Previous Marker` / `Locate Next Marker`; **Shift + Prev = `Marker / Insert Marker`** (position marker at cursor), **Shift + Next = `Marker / Insert Cycle Marker`** (cycle marker on the active track); the hardware layer-2 "Add" note 89 is unbound (removed 2026-12-21). If Prev/Next also moves **both locators**, the Cubase Transport preference "Cycle follows when locating to Markers" is on (`SetCycleOnLocateMarker` in `…\Cubase 16_64\Defaults.xml`) — a host preference, not the script (bug log P11). **Resolved 2026-12-31 (hardware-validated): Shift + Prev / Shift + Next work perfectly, so `Marker` is the correct category - the `Transport` naming in Cubase 16's key-command list does not apply to the MIDI Remote catalogue (bug log P14 fixed).**
- [ ] Locators: left / right (Shift => set left / set right locator).
- [ ] Time display (primary locator) mirrored to the segment display.

## 7. Navigation

- [ ] Bank Left / Right (Shift+Bank Left => reset to first bank).
- [ ] Channel Left / Right (see encoder page nav above).
- [ ] Direction pad: Navigate Up/Down/Left/Right; center toggles Zoom mode (Zoom out/in).
- [ ] Shift+Display flips scribble rows.

## 8. Automation / utility / modify buttons

- [ ] Automation Read / Write toggles (selected track).
- [x] "Sends" button => **general TAB** (2026-12-19): press = `Window Zones / Show Next Tab`, Shift+SENDS = `Show Previous Tab`; LED permanently lit. Mouse value control mode removed (`bindMouseValueControl` deleted).
- [ ] Project (bring to front), Mixer (open), Motor (enable/disable fader motors).
- [ ] Modify: Undo / Redo (Shift+Undo => History), Save (Shift => Save New Version), Revert.
- [ ] Utility: Instrument/Main => MixConsole history undo/redo; Solo Defeat (Shift => Unmute All) `[API/HW]` — the button's LED is not MIDI-controllable (hardware, bug log B2).
- [ ] Edit: Edit Channel Settings (Shift => Close All Plug-in Windows).

## 9. TAB button (SENDS) — replaces mouse value control

- [ ] "Sends" button toggles a sub-page where the **jog wheel + rightmost encoder** control the
  value currently **under the mouse cursor** (CC121 "AI knob" style).
- [ ] LED indicates active mode; encoder LED ring single-dot in this mode `[API]`.

## 10. Shift behavior (sub-pages)

- [ ] Holding Shift switches a "Control Buttons" sub-page (alt commands) and lights shiftable LEDs.
- [ ] All Shift-modified behaviors in §6–§8 verified.

## 11. Foot controls

- [ ] Foot switch 1 (note 0x66) and foot switch 2 (note 0x67) mapped/exposed.
- [ ] Expression pedal (CC 0x2E, absolute) exposed.

## 12. Segment display

- [ ] Time display: shows transport time, grouped/padded per the display.
- [ ] Assignment display: shows current encoder parameter page number (blank if single page).
- [ ] Cleared on deactivation.

## 13. Configuration options (script config)

- [ ] `devices` — which units are present.
- [ ] `enableAutoSelect` — auto-select channel on fader/encoder touch (used in EncoderPage).
- [ ] `mapMainFaderToControlRoom` — main fader drives Control Room level.
- [ ] `resetPanOnEncoderPush` — pan push resets pan.
- [ ] `channelVisibility` — which channel types appear in the mixer bank.
- [ ] `flipDisplayRowsByDefault` — initial scribble row order.
- [ ] `disableJogWheelZoom` — disable jog zoom in zoom mode.
- [ ] `mapChannelButtonsToParameterPageNavigation` — channel buttons navigate encoder pages.
- [ ] `deviceConfig`: `hasSecondaryScribbleStrips`, `maximumMeterValue`.
- [API] `setFollowVisibility(true)` is set, but visibility presets do not retarget the mixer bank.

## 14. Lifecycle

- [ ] On activation: reset all LEDs; (motors enabled).
- [ ] On deactivation: clear displays, send faders down, reset LEDs and encoder rings.

## 15. Known MIDI Remote API limitations (expected, not regressions)

- [ ] Punch LED on Auto Punch In — no host value.
- [ ] Solo Defeat LED in solo mode — no host value; the button LED is local press feedback only (not MIDI-controllable, bug log B2).
- [ ] Channel visibility presets don't retarget bank assignments.
- [ ] Mouse value mode: encoder LED ring not single-dot.
- [ ] "Track" assignment lacks input/output bus pages; "Send" lacks bus page; Pan lacks vertical pan.
- [ ] Master volume LEDs mono only (hardware).
- [ ] Plug-In parameter-bank page count/index: the API has no page count/index (`mParameterBankZone`
  only offers `mPrevBank/mNextBank/mResetBank`; the pages are Cubase's **Remote Control Editor**
  pages, e.g. 28 for Frequency — not derivable from DirectAccess). No page counter is shown
  (bug log P1).
- [ ] Button LEDs are binary (hardware): note-on velocity is only on/off — any velocity >= 1 lights
  the LED at full brightness. Probed 2026-12-18 on notes 40-47 with velocities 127, 96, 72, 64, 48,
  32, 16, 1 (all fully lit, same as 127). No dimmed/"half power" LED state is possible via MIDI;
  software blinking was prototyped too — it works as a plain blink (steady ~4.6 Hz via
  `page.mOnIdle`), but Cubase's idle clocks are too slow for a dim illusion. Full write-up +
  blinking recipe: `docs/led-blink-findings.md`.
- [ ] UI scaling has no value display: Cubase only exposes the `Windows` /
  `User Interface Scaling: Increase` / `Decrease` commands (no host value, no current scaling
  readable from scripts — bug log P6). On the Plug-In page the XS encoder 8 (track 8) turns the
  scaling: raw CC 23 decoded via an absolute binding (`1..63` CW, `65..127` CCW), one 1→0 command
  pulse per CC unit. The Pro XS encoder emits one CC message per TWO physical detents (pan behaves
  the same; hardware limitation — build 10's 2× compensation made the second detent jump two
  steps), so the scale steps once per CC event. The strip shows a static `Scale` label only; value
  popups are suppressed for that channel while the page is active and the lower strip row keeps
  showing the normal meter. **Confirmed usable on hardware** (build 11 `33C8884D…4EC3`): one scale
  step per CC event, no pan leak, no value display, lower strip row = meter.

- [ ] Channel Settings window tabs (Channel Strip / Equalizer) cannot be switched by ANY key command; `Window Zones` Show Next/Previous Tab works in other tabbed zones but clamps at the ends and `canPerform()` does not report the boundary (no active-tab/focus state in the API — bug log P7).
- [x] Gate strip-effect parameter-bank page 2 not reached by jog-wheel page scrolling (P8 scratched 2026-12-31 - jog-wheel scrolling over the channel-strip effects works as intended; per-effect page paging via the PAGE button).

## 16. Sign-off procedure (hardware)

When the unit is available, for the migrated Pro X vs the current build:
1. Load each script in turn (Reload Scripts). Confirm the device is detected (ports).
2. Walk §1–§14 above; tick items that match the current build.
3. Log any `[?]` divergence and any *new* bug in `prox-bug-log.md` with: area, expected (current
   build), actual (new build), repro steps.
4. Fix regressions on the new base first; only then investigate pre-existing bugs.
5. Cut over to the new build once §1–§14 pass (limitations in §15 accepted).

### Recorded sign-off

| Date | Build | Result |
| --- | --- | --- |
| 2026-12-09 | Pro X v2 — `iCON QCon Pro X v2`, `Local/icon/qcon-pro-x-v2/`, SHA256 `D2A4EE2E…0A4C`, Cubase 16 | **Passed.** The v2 behaves exactly like the original script, including the pre-existing issues (same bugs, no new ones). No migration regressions. The pre-existing bugs become the next work item; the original `Local/icon/qcon_pro_x/` can be retired when convenient. |
| 2026-12-14 | Pro X v2, SHA256 `6DD0EE03…2C9B` (bug-fix build: S2–S5, C4) | **Passed on hardware** (Cubase 16): S2–S5/C4 confirmed good; both surfaces (Pro X + QCon Pro XS extender) work. The extender-input scare (bug log S7) was stale Cubase MIDI Remote state, resolved by a clean re-detect (no code change). Cut-over: device renamed back to `iCON QCon Pro X` (build `59B70C56…DB82B`, rename only), exported to `Local/icon/qcon-pro-x/` — see `docs/prox-bug-log.md` hardware validation table. |
| 2026-12-18 | `main` `3649db8`, SHA256 `C8171EDA…D201` (recording-blink feature: Record + record-enable LEDs) | **Passed on hardware** (Cubase 16, Pro X + QCon Pro XS): Record button and armed record-enable LEDs blink only while recording is actually happening (`mStart && mRecord`), solid/off otherwise; XS strip-8 record LED quirk mitigated (duplicate sends + rotated order + timerUtils re-assert). User: "The current script runs very well." |
| 2026-12-19 | `main` `715836b`, SHA256 `712A1B98…AEC5` (Plug-In page: insert-slot stepping, banner ` - Insert N`, scrub-wheel bank paging) | **Validated iteratively on hardware** (Cubase 16, Pro X + Pro XS): Plug-In/Shift+Plug-In step through occupied insert slots with wrap-around both ways; banner shows plugin name + ` - Insert N`; XS encoders 1–3 ON/BYPASS/EDIT, X encoders plugin parameters; Channel ◀ ▶ page the banks (host wrap at the ends — `setWrapAround(false)` removed, bug log P5); Scrub enabled → jog wheel pages the banks (Nudge/Jog disabled on the page). Page counter/page-count display dropped by decision (API exposes none; blocked in the Remote Control Editor — bug log P1). Final cleanup build awaiting the post-cleanup reload sanity check. |
| 2026-12-19 | `feat/ui-scaling-control`, SHA256 `683B3AC3…0536` (UI scaling on XS encoder 8 of the Plug-In page) | **Awaiting hardware validation** — see `docs/prox-bug-log.md` hardware table (turn direction, command pulse, plugin-window scaling, supplementary row placement). |
| 2026-12-19 | `feat/track-encoder-layout` (end of day), SHA256 `090FA697…6BA4` | **Iterative hardware validation / sign-off for the session:** empty-channel Mute/Solo/Record/Select LED fix confirmed good; track view + track-focused view behaviours accepted; jog wheel page scrolling gated by SCRUB with no host scrubbing accepted; SENDS TAB steps forward/back in other tabbed zones but does not wrap and does not work in Channel Settings window (API limitation P7); XS8 TAB dropped; mouse value control removed; SENDS LED permanently lit (pending final reload check); F1–F16 unassigned awaiting user list. `npm run tsc` 0, `npm run verify` 26/26. |
| 2026-12-31 | `main` `dbfd9e1` (docs only), deployed build `2AFC308B...428A43D8` + earlier builds `676F4C96...66B30AAD` (Track LC/HC slopes), `E1E25A54...DE9F0986` / `70323EA1...AB492C1A` (encoder acceleration), CC121 knob acceleration | **Closeout sign-off (user, 2026-12-31), no code change:** encoder acceleration accepted as-is (Pro X + CC121), Shift + Prev / Shift + Next markers "work perfectly" (P14 fixed), jog-wheel page scrolling over the strip effects works as intended (P8 scratched), the 2026-12-23 jog-wheel-during-playback freeze has not recurred (P12 closed). All deployed builds since the 2026-12-28 row are confirmed working - no open issues. See the `docs/prox-bug-log.md` 2026-12-31 validation row. |

## 17. Migration notes (implementation hints, not requirements)

- Current implementation maps each surface element to fixed MCU notes/CCs; the migrated definition
  must preserve the exact mapping (see `src/midi/index.ts` binding tables).
- Encoder pages live in `src/mapping/encoders/page-configs.ts`; keep them as reusable configs.
- The `CONFIGURATION` prepend is dropped in the migration; these options move into the Pro X
  definition's `options`.


