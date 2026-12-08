// Polyfills
// organize-imports-ignore
import "core-js/actual/array/iterator";
import "core-js/actual/array/at";
import "core-js/actual/array/from";
import "core-js/actual/array/includes";
import "core-js/actual/array/reverse";
import "core-js/actual/array/flat-map";
import "core-js/actual/string/pad-start";
import "core-js/actual/string/replace-all";
import "core-js/actual/object/entries";
import "core-js/actual/reflect/construct";

// @ts-ignore Workaround because the core-js polyfill doesn't play nice with SWC:
Reflect.get = undefined;

import midiremoteApi from "midiremote_api_v1";
import { runMcuSurface } from "/engine/mcu";
import proXDefinition from "/surfaces/icon_qcon-pro-x/definition";

// The Pro X is now composed from the engine + its definition. Behavior is unchanged; the
// definition carries the device identity and (next step) the configuration.
runMcuSurface(midiremoteApi, proXDefinition);

