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

## Candidates (not started)

1. **`MR_CommandBinding.canPerform()`** — Cubase edition dependent commands (e.g.
   `Edit » Deactivate All Solo`, `Edit » Unmute All`, cue sends) could be skipped instead of bound
   blindly, and a binding's availability could drive the corresponding LED. Relates to bug-log
   B1/B2/B5 (`[API]` items) and to `mapCommands` in `src/mapping/presets.ts`.
2. **DirectAccess parameter introspection** — `convertParameterProcessValueToPlain()` would allow
   real numeric readouts (e.g. pan `-100…+100`, gain in dB) instead of relying on host display
   strings; `getParameterProcessValueType()` / `isParameterAutomatable()` could filter encoder
   assignments per parameter. Affects `ChannelTextManager` and `mapping/encoders/page-configs.ts`.
3. **`mPluginManager`** — browse/assign plugins on an insert slot from the surface (Page group
   “Plug-In”), or show the plugin collection of the focused slot.
4. **`getObjectTypeName()`** — runtime self-checks/logging when a mapping target is unexpected.

## Compatibility statement

The repository targets **API 1.3 (Cubase / Nuendo 16 and newer)** and does not guard 1.3 calls.
Running a 1.3-targeted build on Cubase 13/14 would fail where a 1.3 member is touched (platform
filters; DirectAccess methods are only reached if a definition opts in). If older hosts must be
supported, guard the call sites the way `src/util/timer.ts` guards `mOnIdle`
(`if (unit.mPlatformFilter && unit.mPlatformFilter.expectPlatformWindows) …`).
