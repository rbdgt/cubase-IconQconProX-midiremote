# API 1.3 opportunities (deferred)

The project now compiles against the **MIDI Remote API 1.3** type definitions shipped with
Cubase / Nuendo 16 (`.api/v1`, vendored from
`C:\Program Files\Steinberg\Cubase 16\midiremote_factory_scripts\.api\v1`). The migration itself
deliberately changes **no behaviour** (the emitted Pro X bundle has an identical mapping structure
to the pre-migration build), so the 1.3 features below are logged here instead of being used yet.

## Verified delta between the Cubase 14 (1.2) and Cubase 16 (1.3) type definitions

`git diff --no-index` on the two `midiremote_api_v1.d.ts` files: **192 insertions, 0 deletions** —
1.3 is purely additive, so bumping the vendored SDK cannot break existing scripts.

New API surface:

| Owner | Addition |
| --- | --- |
| `MR_DeviceDetectionUnit` | `mPlatformFilter` |
| `MR_DetectionUnitPlatformFilter` | `expectPlatformMacOS()`, `expectPlatformNotMacOS()`, `expectPlatformWindows()`, `expectPlatformNotWindows()` |
| `MR_HostObjectDirectAccess` | `getObjectTypeName()`, `getParameterProcessValueType()`, `isParameterAutomatable()`, `convertParameterProcessValueToPlain()`, `convertParameterPlainToProcessValue()`, `mPluginManager` |
| `MR_HostObjectDirectAccessPluginManager` | `getNumberOfPluginCollections()`, `getPluginCollectionByIndex()`, `getIndexOfDefaultPluginCollection()`, `getIndexOfActivePluginCollection()`, `trySetSlotPlugin()`, `resetSlotPlugin()` |
| `MR_HostObjectDirectAccessPluginCollection` / `…Entry` | collection name/entries; plugin name/vendor/UID/collection path |
| `MR_CommandBinding` | `canPerform(activeMapping)` |

Note: the release-notes page also lists `setDisplayValue` / `getDisplayValue` as new in 1.3, but
those already exist in Cubase 14's 1.2 type definitions (same line numbers), i.e. they are *not*
1.3-only.

## In use

- **Platform filters** — `DetectionSpec.platform` (`"windows" | "macos" | "notWindows" | "notMacos"`)
  applied in `src/engine/core.ts` (`applyPlatformFilter`) and used by every engine. The Pro X
  definitions don't set one (the hardware exists on both platforms).

## Probe results (2026-12-14, Cubase 16.0.5, Pro X + Pro XS)

A temporary probe (branch `probe/api13`, `src/engine/mcu/probe.ts`; not merged) logged `[prox-probe]`
lines to the Cubase Script Console from `page.mOnActivate = (context, mapping) => …` on real hardware:

- **`MR_CommandBinding.canPerform(mapping)`** works. Results:
  `Edit/Deactivate All Solo` → true, `Edit/Unmute All` → true, `Transport/Auto Punch In` → true,
  `MixConsole History/Undo MixConsole Step` → true, `Zoom/Zoom In` → true, but
  **`Channel & Track Visibility/Channel and Rack Configuration 1` → false** (the visibility-preset
  commands — a real example of a command that can be unavailable).
- **`MR_HostObjectDirectAccess`** works on `page.mHostAccess.mTrackSelection.mMixerChannel`:
  `makeDirectAccess(obj)` + `activate(mapping)`; `getBaseObjectID(mapping)` equals the object's
  `getRuntimeID(mapping)` (3327 for the selected track). The base object (`type=AudioChannel`,
  title/uniqueName/uniqueIDString) has **9 child objects** (`Quick Controls`, `InputFilter`,
  `Panner`, `Inserts`, `Modulators`, `Strips`, `Sends`, `Foldbacks`, `DirectRouting`) and **40
  parameters**: `getParameterTagByIndex` → tag, `getParameterTitle`, `getParameterDisplayValue`,
  `getParameterDisplayUnits`, `getParameterProcessValueType` (`continuous`/`discrete`),
  `isParameterAutomatable`, `getParameterProcessValue` (0..1) and
  `convertParameterProcessValueToPlain`. Example: tag 1025 `Volume` → display `-4.20`, units `dB`,
  continuous, automatable. `convertParameterPlainToProcessValue` round-trips (0→0, 0.5→0.5, 1→1 on
  the probed parameter).
- **`mPluginManager`** works on the `Slot` objects (children of the `Inserts` child object, titles
  "1".."8"): `getNumberOfPluginCollections` = 1, `getPluginCollectionByIndex(0)` = `"Default"` with
  **269 entries** (`mPluginName`, `mPluginVendor`, `mPluginUID`, `mCollectionPath`),
  `getIndexOfDefaultPluginCollection`/`getIndexOfActivePluginCollection` = 0.
- **Gotchas learned:**
  - `page.mOnActivate = (context, mapping) => …` works and fires on mapping activation, **but
    reading `page.mOnActivate` back throws `Error: DukValue is uninitialized (line 112)`** (the
    engine aborts the script load there) — never read host callback slots back.
  - The Script Console ("Script Messages") has tabs *All Messages / Error Messages / Log Messages*;
    `console.log` output appears under *Log Messages*.
  - Host version: `mDefaults.getAppName()` + `mDefaults.mAppVersion.getVersionString()` (there is
    no `mDefaults.getVersionString()`).

## Session status (2026-12-19, branch `feat/track-encoder-layout`)

- **`canPerform()` command availability report — IN USE** (`feat/api13-quick-controls`, included in the track branch): `src/mapping/commandAvailability.ts` tracks every command binding and logs `[commands] N/M command bindings performable; unavailable: …` on mapping activation (`page.mOnActivate`). `canPerform()` is only a static availability check — it does NOT reflect UI context (e.g. it always returns true for `Show Next Tab` / `Show Previous Tab` at first/last tab boundaries; bug log P7).
- **DirectAccess — IN USE (filters / probes):** Quick Controls filter/type (`getParameterTitle`, `getParameterProcessValueType`, `isParameterAutomatable`), strip-effect parameter count probe, instrument-slot presence probe for the VST QC → Gate skip. Numeric readouts (`convertParameterProcessValueToPlain` etc.) remain candidates.
- **`mPluginManager` plugin browser — declined by user (2026-12-19)**, dropped from the roadmap.
- **`setValueRange` / UI scaling probes** — see bug log P6 (no host value for UI scaling).

## Candidates (verified feasible by the probe; status 2026-12-19: #1 canPerform report in use; #2 partially in use (DA filters/probes), numeric readouts open; #3 plugin browser declined)


1. **`MR_CommandBinding.canPerform()`** — gate/skip unavailable commands at runtime (probe showed
   `Channel and Rack Configuration 1` can be false), e.g. via a `mapCommands` option in
   `src/mapping/presets.ts`; relates to bug-log B1/B2/B5 (`[API]` items). Small.
2. **DirectAccess parameter introspection** — numeric readouts via
   `convertParameterProcessValueToPlain()` / `getParameterDisplayUnits()`, and possibly
   `getParameterProcessValueType()` / `isParameterAutomatable()` to tailor encoder pages. Affects
   `ChannelTextManager` and `mapping/encoders/page-configs.ts`. Medium.
3. **`mPluginManager`** — browse the plugin collections (`Default`, 269 entries) of the insert slots
   (`Slot` objects under the `Inserts` child) on the Plug-In encoder page and load/reset a plugin via
   `trySetSlotPlugin(…, pluginUID, dontAskDiscard)` / `resetSlotPlugin`. Larger; needs UX decisions.
4. **`getObjectTypeName()`** — runtime self-checks/logging when a mapping target is unexpected;
   the probe showed type names like `AudioChannel`, `Inserts`, `Slot`. Tiny.

## Compatibility statement

The repository targets **API 1.3 (Cubase / Nuendo 16 and newer)** and does not guard 1.3 calls.
Running a 1.3-targeted build on Cubase 13/14 would fail where a 1.3 member is touched (platform
filters; DirectAccess methods are only reached if a definition opts in). If older hosts must be
supported, guard the call sites the way `src/util/timer.ts` guards `mOnIdle`
(`if (unit.mPlatformFilter && unit.mPlatformFilter.expectPlatformWindows) …`).

## Plug-In encoder page findings (2026-12-18/19, Cubase 16, Pro X + XS)

Hard-won behaviours of `mInsertAndStripEffects`, `MR_HostInsertEffectViewer` and
`MR_HostPluginParameterBankZone` (verified on hardware; see also `docs/prox-bug-log.md` P1–P4 and
`docs/prox-functionality-checklist.md` §3/§5):

- **Viewer chaining**: `.followPluginWindowInFocus().excludeEmptySlots()` works — the viewer follows
  the focused plugin window and `mNext/mPrev` skip empty insert slots. `mReset` jumps to the first
  occupied slot.
- **Viewer actions**: binding `mNext/mPrev/mReset` to a surface button (action binding) works.
  `trigger(mapping)` from a value-binding `mOnValueChange` handler does NOT move the viewer, but
  **works from timer callbacks** (`timerUtils`): a burst of `mNext.trigger()` calls wraps forward to
  the last occupied slot; a burst + title polling also works.
- **Viewer callbacks**: `mOnTitleChange(context, mapping, title)` → `title` = insert slot number as
  a string (`"1"`..`"16"`), not the plugin name; `mOnChangePluginIdentity(context, mapping, name,
  vendor, version, format)` = plugin identity. Both also fire on host refreshes (compare values).
  `mOn` / `mBypass` / `mEdit` are toggleable host values (XS encoders 1–3).
- **Parameter bank zone** (`mParameterBankZone`): `makeParameterValue()` is 8-wide (one call per
  main encoder). `mAction.mPrevBank/mNextBank/mResetBank` page the banks and **can be triggered
  programmatically from timer callbacks** (verified 2026-12-19) — an automatic page-count walk is
  technically possible (mReset → mNext steps until the page content returns), but was rejected by
  the user (slow, visible). **Do NOT call `setWrapAround(false)`**: on Cubase 16 it makes the bank zone fall back to the raw parameter list (Frequency: 44 pages of odd parameters) instead of the Remote Control Editor pages; the default wraps at the ends.
  `mOnTitleChange` reports the plugin/page-group name, not a page number; **the API exposes no page
  count or page index**. Pages are Cubase's **Remote Control Editor** pages for the plugin
  (configurable there; Frequency = 28 pages × 8 = 224 params) — not derivable from DirectAccess
  (Frequency: 345 params / 244 automatable) nor from encoder titles (`mOnTitleChange` gives
  `(title1, title2)`: title1 = group/plugin title, title2 = parameter name — cf.
  `ChannelTextManager` default builder `(t1, t2) => t2`; names repeat, e.g. `"1 Freq"`, `"7GnDyn2"`).
- **DirectAccess**: `makeDirectAccess(page.mHostAccess.mTrackSelection.mMixerChannel)` +
  `activate(mapping)` works from timer callbacks. The `Inserts` child has one child per slot
  (`getObjectTitle` = slot number; `getNumberOfChildObjects > 0` = occupied). The slot's child is
  the plugin object (`getNumberOfParameters` = 345 for Frequency; `getParameterTagByIndex` /
  `getParameterTitle` / `isParameterAutomatable` work) — used for the reverse-wrap slot list.
- **Hazards (hard rules)**:
  - `insertEffectsViewer.accessSlotAtIndex(k)` / `getRuntimeID()` inside host callbacks (or
    `mReset.trigger` on such freshly created viewers) **wedges the MIDI Remote mapping** — the unit
    goes unresponsive and needs a real Cubase restart (`7fb1a07` reverted in `2909e30`).
  - Never read host callback slots back (`page.mOnActivate` throws).
  - `mJogLeftValue/mJogRightValue.mOnProcessValueChange` never fires for values the `JogWheel`
    decorator sets via `setProcessValue` — `JogWheel.addJogCallback(cb)` was added for that.