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
| S1 | Navigation buttons | suspect | Same Channel L/R buttons are bound both to `mShiftLeft/mShiftRight` (bank shift, `mapping/control.ts`) and to `mPrevBank/mNextBank` on encoder/plugin sub-pages (`EncoderPageGroup`, `page-configs`). Multiple sub-page areas binding the same buttons — verify intended semantics & no conflicts. | verifying | Checklist §5/§7 `[?]`. |
| S2 | Fader touch | suspect | Fader touch (`mTouchedValue`) is bound to the command `Mixer » Meters: Reset` (channel + main). Semantically odd; may be a meter-refresh hack. Verify it doesn't cause unwanted meter resets. | verifying | `mapping/index.ts`. |
| S3 | Master VU | suspect | Main VU L and R are both bound to the same `mainChannel.mValue.mVUMeter` (identical values). Verify whether true stereo is possible/desired. | verifying | `mapping/index.ts`. |
| S4 | Banking peaks | verifying | "Peak levels no longer lingering when banking" (commit c4fc74d). Confirm on hardware that peaks clear on bank change. | verifying | Recent fix. |
| S5 | Display positioning | verifying | Commit 1a7e4e1 "Fixed: Display positioning and switch issues". Confirm master display text lands in the correct segment/row. | verifying | `masterTextManager` row math. |
| S6 | Main channel source | suspect | Main bus taken from a separate `makeMixerBankZone().includeOutputChannels().makeMixerBankChannel()` — confirm it consistently resolves the intended main output. | verifying | `mapping/index.ts`. |
| C1 | Config | cleanup | `hasIndividualScribbleStrips` declared but unused. | fixed | Dropped with `src/config.ts` (slice 1). |
| C2 | Config | cleanup | `getSupplementaryShiftButtons`, `getMouseValueModeButton`, `shallMouseValueModeMapAllEncoders` declared but unused (leftovers from the generic upstream device config). | fixed | Dropped with `src/config.ts` (slice 1). |
| C3 | Config hack | cleanup | `CONFIGURATION` used-before-assigned workaround in `config.ts` (prepended block). Remove when config moves into the definition. | fixed | Slice 1: options live in the definition; `src/config.ts`, the prepend and `proxConfig`'s `prependFile` call are gone. |
| C4 | Meters | cleanup | `maximumMeterValue` is carried in `McuSurfaceOptions` but never read — the 12-segment scaling in `midi/index.ts` hardcodes `Math.min(12, …)`. | open | Carried deliberately to keep the migration behaviour-neutral (`src/engine/mcu/options.ts`). |
| C5 | Encoders | bug (latent) | `page-configs.ts` read `config.resetPanOnEncoderPush` at **module scope**, i.e. before any engine could install per-definition options — it would have silently kept the default once config moved into the definition. | fixed | `pan()` is now a factory taking `resetPanOnEncoderPush` (slice 1). |

## Hardware validation

| Date | Build | Result |
| --- | --- | --- |
| 2026-12-09 | Pro X v2 (`iCON QCon Pro X v2`, SHA256 `D2A4EE2E…0A4C`), Cubase 16 | Behaves identically to the pre-migration script — **same pre-existing bugs, no migration regressions**. The issues above are therefore *pre-existing*, not introduced by the engine migration. |

## Adding an entry

```
| <ID> | <area> | API|suspect|bug|cleanup | <description> | open|verifying|fixed|wontfix | <file/commit> |
```

When found on hardware, record: expected (current build), actual (migrated build), steps to
reproduce, and whether it is a **regression** (migration) or **pre-existing**.
