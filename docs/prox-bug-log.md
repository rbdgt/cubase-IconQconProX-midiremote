# Pro X — Bug Log

Living list of known issues, suspect areas and API limitations for the Pro X. Use this to keep
**pre-existing bugs** separate from **migration regressions**. Add entries while migrating and
while testing on hardware.

Type: `API` = MIDI Remote API limitation (expected) · `suspect` = needs verification · `bug` =
confirmed defect · `cleanup` = dead/duplicated code, not a runtime bug.
Status: `open` · `verifying` · `fixed` (build/commit) · `wontfix` (API).

Target API: **1.3** (Cubase / Nuendo 16). See `docs/api-1.3-opportunities.md` for the 1.3 features
that are available but not yet used.

| ID | Area | Type | Description | Status | Notes |
| -- | ---- | ---- | ----------- | ------ | ----- |
| B1 | Punch | API | Punch button LED doesn't light when "Auto Punch In" is active — no host value exposed. | wontfix | Expected. |
| B2 | Solo Defeat | API | "Solo Defeat" button doesn't light when a channel is soloed — no host value. | wontfix | Expected. |
| B3 | Banking | API | Channel visibility presets don't retarget mixer-bank assignments (`setFollowVisibility` is a teaser). | wontfix | Expected. |
| B4 | Mouse value mode | API | Encoder LED ring not switched to single-dot in mouse value mode. | wontfix | Expected. |
| B5 | Assignments | API | Track lacks input/output bus pages; Send lacks bus page; Pan lacks vertical pan. | wontfix | Expected. |
| B6 | Master meters | API/HW | Master volume LEDs are mono only. | wontfix | Hardware. |
| S1 | Navigation buttons | wontfix | Same Channel L/R buttons are bound both to `mShiftLeft/mShiftRight` (bank shift, `mapping/control.ts`) and to `mPrevBank/mNextBank` on encoder/plugin sub-pages (`EncoderPageGroup`, `page-configs`). **Not a conflict:** the sub-page-scoped bindings are only active while their sub-page is active and take precedence over the unscoped bank-shift bindings. Both `EncoderPageGroup.bindEncoderPagesToChannelButtons` and `focusedInsertEffect.enhanceMapping` place them on the non-Shift sub-pages when `mapChannelButtonsToParameterPageNavigation` is set (upstream `c1a16a1`), so Shift + Channel L/R falls through to the unscoped bank shift. | wontfix (by design) | Triage 2026-12-14: explained by the sub-page design; matches upstream. No code change. Checklist §5/§7 `[?]` resolved. |
| S2 | Fader touch | bug | Fader touch (`mTouchedValue`) was bound to the command `Mixer » Meters: Reset` (channel + main), so touching any fader reset the peak hold of *every* MixConsole meter. Was a local workaround for a lingering peak display (`ab727c0`, `5e2ad29`), superseded by the peak refresh on banking (`c4fc74d`). | fixed (`6DD0EE03…2C9B`) | Both command bindings removed from `src/mapping/index.ts` (2 fewer `makeCommandBinding`: 42 → 40). Hardware (main unit, Cubase 16, 2026-12-14): **confirmed good** — peak display clears naturally without the forced reset. |
| S3 | Master VU | bug | Main VU L and R were both bound to the same (mono) `mainChannel.mValue.mVUMeter`. | fixed (`6DD0EE03…2C9B`) | Now bound to `mainChannel.mValue.getVUChannelMeterByChannelIndex(0)` / `(1)` in `src/mapping/index.ts`. Hardware (main unit, Cubase 16, 2026-12-14): **confirmed good** — stereo main VU. |
| S4 | Banking peaks | verifying | "Peak levels no longer lingering when banking" (commit c4fc74d). Confirm on hardware that peaks clear on bank change. | fixed (confirmed `6DD0EE03…2C9B`) | Logic unchanged (`src/midi/index.ts`, `ChannelTextManager.forceMeterPeakUpdate`). Hardware (main unit, Cubase 16, 2026-12-14): **confirmed good** — peaks clear on bank change. |
| S5 | Display positioning | verifying | Commit 1a7e4e1 "Fixed: Display positioning and switch issues". Confirm master display text lands in the correct segment/row. | fixed (confirmed `6DD0EE03…2C9B`) | Triage 2026-12-14: row math reviewed (`masterTextManager`, 6 chars wide, on the **secondary** display) — row 2 → index 50, row 3 → index 106, i.e. the right-most 6-char column after the 8 channel blocks (2…49). Hardware (main unit, Cubase 16, 2026-12-14): **confirmed good**. |
| S6 | Main channel source | wontfix | Main bus taken from a separate `makeMixerBankZone().includeOutputChannels().makeMixerBankChannel()` — confirm it consistently resolves the intended main output. | wontfix (not a defect) | Triage 2026-12-14: identical to the Cubase 16 factory idiom (`makeMixerBankZone('Stereo Out').includeOutputChannels().makeMixerBankChannel()`, cf. `akai_apc40mk2.js`, `novation_launchkey_mk3_*.js`) → first output channel = Stereo Out. Zone name `"Stereo Out"` added for clarity (no behaviour change). |
| S7 | Extender input | bug | On the Pro X + Pro XS setup the extender receives all feedback from Cubase (motor faders, scribble strips, button LEDs) but **none of its controls work** (faders, buttons, encoders): no MIDI input from the extender seems to reach its mappings. | fixed (no code change) | Found on hardware 2026-12-14 (Cubase 16, build `6DD0EE03…2C9B`). Script side verified symmetric: extender strips bind CC 16–23 / notes / pitch-bend / fader-touch to `Input 1 - Extender`; Cubase's saved model (`icon_qcon-pro-x-v2_…_globalmappings.json`) also referenced `Input 1 - Extender` for the extender strips (X 3.1…29.35) and `Input 2 - Main` for main; physical ports `iCON QCON Pro XS1 V2.08` / `iCON QCON Pro X V2.10` matched the detection strings. MIDI-OX check (Cubase closed, routing cleared): the XS sends its messages to Windows — both ports register. **Resolved 2026-12-14: not a script bug — stale Cubase MIDI Remote device/port state (the v2 device instance dated from 9 Dec). After clearing the qcon `*_globalmappings.json` user settings, removing/re-deploying the script clean and restarting Cubase for a fresh detection, both surfaces work as expected (user-confirmed).** If it recurs: clear `…\User Settings\icon_qcon-pro-x-v2_*` and re-detect the device. (Note: `Defaults.xml` also holds a leftover `Mackie HUI 2` default on `iCON QCON Pro XS1 V2.08` — worth checking Studio Setup → Remote Devices if a port conflict ever appears.) |
| C1 | Config | cleanup | `hasIndividualScribbleStrips` declared but unused. | fixed | Dropped with `src/config.ts` (slice 1). |
| C2 | Config | cleanup | `getSupplementaryShiftButtons`, `getMouseValueModeButton`, `shallMouseValueModeMapAllEncoders` declared but unused (leftovers from the generic upstream device config). | fixed | Dropped with `src/config.ts` (slice 1). |
| C3 | Config hack | cleanup | `CONFIGURATION` used-before-assigned workaround in `config.ts` (prepended block). Remove when config moves into the definition. | fixed | Slice 1: options live in the definition; `src/config.ts`, the prepend and `proxConfig`'s `prependFile` call are gone. |
| C4 | Meters | cleanup | `maximumMeterValue` was carried in `McuSurfaceOptions` but never read — the scaling in `midi/index.ts` hardcoded `Math.min(12, …)`. | fixed (`6DD0EE03…2C9B`) | Clamp now uses `maximumMeterValue - 1` (`0xd` → 12, behaviour-neutral for the Pro X); dead nested `triggerRefresh` in `bindVuMeter` removed. Hardware (main unit, 2026-12-14): **confirmed good**. |
| C5 | Encoders | bug (latent) | `page-configs.ts` read `config.resetPanOnEncoderPush` at **module scope**, i.e. before any engine could install per-definition options — it would have silently kept the default once config moved into the definition. | fixed | `pan()` is now a factory taking `resetPanOnEncoderPush` (slice 1). |

## Hardware validation

| Date | Build | Result |
| --- | --- | --- |
| 2026-12-09 | Pro X v2 (`iCON QCon Pro X v2`, SHA256 `D2A4EE2E…0A4C`), Cubase 16 | Behaves identically to the pre-migration script — **same pre-existing bugs, no migration regressions**. The issues above are therefore *pre-existing*, not introduced by the engine migration. |
| 2026-12-14 | Pro X v2, SHA256 `6DD0EE03…2C9B`, Cubase 16 (main unit + QCon Pro XS extender) | **S2/S3/S4/S5/C4 confirmed fixed on hardware** (user: "S2–S5 look good, C4 looks good"). Offline: `npm run tsc` 0, `npm run build` 0, `node --check` OK, binding counts 28 / **40** / 21 / 19 / 8; all 26 `npm run verify` checks pass. **Extender (QCon Pro XS):** feedback worked from the start; extender input was initially dead (S7) — root cause was stale Cubase MIDI Remote device state; after clearing the qcon user settings + re-deploying the script clean + fresh detection, **both surfaces work as expected**. |
| 2026-12-18 | `main` `3649db8`, SHA256 `C8171EDA…D201` (recording-blink feature), Cubase 16 (Pro X + Pro XS) | **Recording blink validated on hardware**: Record button + armed record-enable LEDs blink only while recording is happening (gate `mStart && mRecord`), solid/off otherwise. XS strip-8 record LED occasionally ignored one LED message when 3+ LEDs blinked (the script sent in lockstep per logs) — mitigated via duplicate sends, rotated send order and a `timerUtils` idle re-assert next to the `page.mOnIdle` toggle (~9.1 Hz). `npm run verify` 26/26. |

**Offline check (no hardware):** `npm run verify` (`scripts/verify-bundle.mjs`, build
`6DD0EE03…2C9B`) runs the bundle against a mock MIDI Remote API — all 26 assertions pass on the Pro X
bundle. Negative control: the pre-migration baseline fails 10 of them (17 `Meters: Reset` bindings,
mono `mVUMeter` on both main VU sides, unnamed main zone, hardcoded meter clamp, old device name).
This covers the script side of S1–S3, S6 and C4; the hardware-only parts (S4/S5, meters lighting,
display placement) were confirmed on the main unit on 2026-12-14.

## Adding an entry

```
| <ID> | <area> | API|suspect|bug|cleanup | <description> | open|verifying|fixed|wontfix | <file/commit> |
```

When found on hardware, record: expected (current build), actual (migrated build), steps to
reproduce, and whether it is a **regression** (migration) or **pre-existing**.
