import type { DetectionSpec } from "/surfaces/types";

/**
 * The options of an MCU surface. These were previously the global `src/config.ts` module (and,
 * before that, a `CONFIGURATION` block prepended to the built script at build time). They now live
 * in the surface definition and are threaded through the engine explicitly.
 *
 * Target API: MIDI Remote API 1.3 (Cubase / Nuendo 16). See `docs/authoring.md`.
 */

/** Which channel types appear in the mixer bank. */
export interface ChannelVisibility {
  audio: boolean;
  instrument: boolean;
  sampler: boolean;
  midi: boolean;
  fx: boolean;
  group: boolean;
  vca: boolean;
  input: boolean;
  output: boolean;
}

/** A physical unit of a multi-unit MCU surface. Each unit owns eight mixer channels. */
export type McuDeviceKind = "main" | "extender";

/** How the individual units are detected: the main unit, and extender number `index` (1-based). */
export interface McuDetectionSpecs {
  main: DetectionSpec;
  extender: (index: number) => DetectionSpec;
}

export interface McuSurfaceOptions {
  /** The physical units present, in the order their MIDI ports are allocated. */
  devices: McuDeviceKind[];

  /** Select the mixer channel when a fader is touched. */
  enableAutoSelect: boolean;

  /** Drive the Control Room main level instead of the main mix bus volume with the main fader. */
  mapMainFaderToControlRoom: boolean;

  /** Reset pan to center when a pan encoder is pushed (instead of toggling monitor). */
  resetPanOnEncoderPush: boolean;

  /** Which channel types are part of the mixer bank. */
  channelVisibility: ChannelVisibility;

  /** Initial scribble-strip row order (true = value row on top). */
  flipDisplayRowsByDefault: boolean;

  /** Disable zooming with the jog wheel while the direction pad is in zoom mode. */
  disableJogWheelZoom: boolean;

  /**
   * Channel Left/Right buttons navigate encoder parameter pages instead of shifting the fader
   * bank by one channel.
   */
  mapChannelButtonsToParameterPageNavigation: boolean;

  /** The hardware has a second (lower) scribble strip row per channel. */
  hasSecondaryScribbleStrips: boolean;

  /**
   * Upper bound of the hardware meter scale (`0xd` = 13 steps, i.e. segments 0–12).
   *
   * Currently carried but unused: the meter scaling in `midi/index.ts` hardcodes 12 segments.
   * See `docs/prox-bug-log.md` (C4) — wiring it up is a deliberate follow-up, not part of the
   * config-to-definition migration.
   */
  maximumMeterValue: number;

  /**
   * Lets a surface rewrite the encoder assignment configuration before it is applied. Receives the
   * default `EncoderMappingConfig[]` and the mapping page; returns the configs to use.
   */
  configureEncoderMappings?: (configs: any[], page: MR_FactoryMappingPage) => any[];
}

/** The Pro X defaults, as previously declared in `src/config.ts` / `CONFIGURATION`. */
export const defaultMcuOptions: McuSurfaceOptions = {
  devices: ["extender", "main"],
  enableAutoSelect: false,
  mapMainFaderToControlRoom: false,
  resetPanOnEncoderPush: true,
  channelVisibility: {
    audio: true,
    instrument: true,
    sampler: true,
    midi: false,
    fx: true,
    group: true,
    vca: true,
    input: false,
    output: false,
  },
  flipDisplayRowsByDefault: true,
  disableJogWheelZoom: true,
  mapChannelButtonsToParameterPageNavigation: true,
  hasSecondaryScribbleStrips: true,
  maximumMeterValue: 0xd,
};
