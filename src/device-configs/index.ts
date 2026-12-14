import { Except, SetRequired } from "type-fest";
import type { JogWheel } from "/decorators/surface-elements/JogWheel";
import type { Lamp } from "/decorators/surface-elements/Lamp";
import type { LedButton } from "/decorators/surface-elements/LedButton";
import type { LedPushEncoder } from "/decorators/surface-elements/LedPushEncoder";
import type { TouchSensitiveMotorFader } from "/decorators/surface-elements/TouchSensitiveFader";

/**
 * Type-only definitions of the surface element structures shared by the device classes and the
 * mapping layer.
 *
 * This module was lost during the "Stripped down and cleaned" refactoring, even though several
 * modules still import these types. It is intentionally free of runtime code and of any
 * dependencies on device-specific configuration (that now lives in the surface definition, see
 * `src/engine/mcu/options.ts`), so it only describes the shapes that
 * `MainDevice`/`ExtenderDevice` produce and that the MIDI and mapping layers consume.
 */

type SurfaceElement = LedButton | TouchSensitiveMotorFader | Lamp | JogWheel | MR_Knob;

/**
 * Given a (nested) surface elements object, sets all properties containing a surface element to
 * required.
 */
type RequireAllElements<T> = T extends SurfaceElement
  ? T
  : {
      [K in keyof T]-?: RequireAllElements<T[K]>;
    };

/**
 * Given a (nested) surface elements object, infers an object containing a default element factory
 * function for each optional property.
 */
type DefaultElementsFactory<T> = T extends SurfaceElement | SurfaceElement[]
  ? () => T
  : Except<
      {
        [K in keyof T]-?: DefaultElementsFactory<T[K]>;
      },
      {
        [K in keyof T]: undefined extends T[K] ? never : K;
      }[keyof T]
    >;

export interface DeviceSurface {
  width: number;
  channelElements: ChannelSurfaceElements[];
}

export interface ChannelSurfaceElements {
  index: number;
  encoder: LedPushEncoder;
  scribbleStrip: {
    trackTitle: MR_SurfaceCustomValueVariable;

    /**
     * A custom value variable to show meter peak levels on devices with secondary scribble
     * strips. Every device in this script (Pro X / Pro XS) provides one, and `midi/index.ts`
     * reads it unguarded, so it is required here.
     */
    meterPeakLevel: MR_SurfaceCustomValueVariable;
  };
  vuMeter: MR_SurfaceCustomValueVariable;
  buttons: {
    record: LedButton;
    solo: LedButton;
    mute: LedButton;
    select: LedButton;
  };
  fader: TouchSensitiveMotorFader;
}

export interface PartialControlSectionButtons {
  display?: LedButton;
  timeMode?: LedButton;
  edit?: LedButton;
  flip?: LedButton;
  scrub?: LedButton;

  encoderAssign?: {
    track?: LedButton;
    pan?: LedButton;
    eq?: LedButton;
    send?: LedButton;
    plugin?: LedButton;
    instrument?: LedButton;
  };

  number?: LedButton[];
  function?: LedButton[];

  modify?: {
    undo?: LedButton;
    redo?: LedButton;
    save?: LedButton;
    revert?: LedButton;
  };
  automation?: {
    read?: LedButton;
    write?: LedButton;
    sends?: LedButton;
    project?: LedButton;
    mixer?: LedButton;
    motor?: LedButton;
  };
  utility?: {
    instrument?: LedButton;
    main?: LedButton;
    soloDefeat?: LedButton;
    shift?: LedButton;
  };

  transport?: {
    left?: LedButton;
    right?: LedButton;
    cycle?: LedButton;
    punch?: LedButton;

    markers?: {
      previous?: LedButton;
      add?: LedButton;
      next?: LedButton;
    };

    rewind?: LedButton;
    forward?: LedButton;
    stop?: LedButton;
    play?: LedButton;
    record?: LedButton;
  };

  navigation?: {
    bank?: {
      left?: LedButton;
      right?: LedButton;
    };
    channel?: {
      left?: LedButton;
      right?: LedButton;
    };
    directions?: {
      left?: LedButton;
      right?: LedButton;
      up?: LedButton;
      center?: LedButton;
      down?: LedButton;
    };
  };
}

export type ControlSectionButtons = RequireAllElements<PartialControlSectionButtons>;

interface PartialDisplayLeds {
  smpte?: Lamp;
  beats?: Lamp;
  solo?: Lamp;
}

export interface PartialControlSectionSurfaceElements {
  mainFader: TouchSensitiveMotorFader;
  mainVuMeters?: {
    left: MR_SurfaceCustomValueVariable;
    right: MR_SurfaceCustomValueVariable;
  };

  jogWheel: JogWheel;
  buttons?: PartialControlSectionButtons;

  displayLeds?: PartialDisplayLeds;

  expressionPedal?: MR_Knob;
  footSwitch1?: MR_Button;
  footSwitch2?: MR_Button;
}

export interface ControlSectionSurfaceElements
  extends SetRequired<
    PartialControlSectionSurfaceElements,
    "expressionPedal" | "footSwitch1" | "footSwitch2"
  > {
  buttons: RequireAllElements<PartialControlSectionButtons>;
  displayLeds: RequireAllElements<PartialDisplayLeds>;
}

export type ControlSectionSurfaceElementsDefaultsFactory = DefaultElementsFactory<
  Except<PartialControlSectionSurfaceElements, "mainVuMeters">
>;
