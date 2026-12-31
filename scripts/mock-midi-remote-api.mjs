/**
 * Recording mock of the Cubase MIDI Remote API - shared offline harness module.
 *
 * Used by `verify-bundle.mjs` (the Pro X invariant assertions) and by `smoke-bundles.mjs`
 * (the generic per-bundle smoke check). Host objects (channels, values, bank zones, ...) are
 * auto-stubbed with nested Proxies: property access appends to the path, calls append
 * `(...)#<call ordinal>` so repeated calls stay distinguishable. That makes every host value
 * traceable, e.g.
 *   page.mHostAccess.mMixConsole.makeMixerBankZone("Stereo Out")#1
 *     .includeOutputChannels()#1.makeMixerBankChannel()#1.mValue.getVUChannelMeterByChannelIndex(0)#1
 *
 * `createMockApi()` returns `{ state, module }`: `state` records every driver, detection unit,
 * binding, sub page, host call and outgoing MIDI message; `module` is what a bundle receives as
 * `require("midiremote_api_v1")`.
 */

/** Host defaults as used by the Pro X (8 send slots, 4 control-room cue channels). */
const SEND_SLOTS = 8;
const CUE_CHANNELS = 4;

/**
 * A recording mock of the Cubase MIDI Remote API. Host objects (channels, values, bank zones, …)
 * are auto-stubbed with nested Proxies: property access appends to the path, calls append
 * `(...)#<call ordinal>` so repeated calls stay distinguishable. That makes every host value
 * traceable, e.g.
 *   page.mHostAccess.mMixConsole.makeMixerBankZone("Stereo Out")#1
 *     .includeOutputChannels()#1.makeMixerBankChannel()#1.mValue.getVUChannelMeterByChannelIndex(0)#1
 */
export function createMockApi() {
  const state = {
    drivers: [],
    detection: [],
    valueBindings: [],
    commandBindings: [],
    actionBindings: [],
    subPages: [],
    hostValueVariables: [],
    surfaceValues: [],
    hostCalls: [],
    hostAssignments: [],
    midiOut: [],
    /** True while the bundle builds its mapping (host callback slots must not be read back). */
    loading: false,
  };

  const callCounters = new Map();
  const nextCallIndex = (key) => {
    const index = (callCounters.get(key) ?? 0) + 1;
    callCounters.set(key, index);
    return index;
  };

  const describeValue = (value) => {
    if (value === null) return "null";
    if (value === undefined) return "undefined";
    if (typeof value === "string") return JSON.stringify(value);
    if (typeof value === "number" || typeof value === "boolean") return String(value);
    if (typeof value === "object" || typeof value === "function") {
      if (value.__hostPath) return value.__hostPath;
      if (value.__label) return value.__label;
    }
    return "[object]";
  };

  const hostStub = (path) => {
    const target = function hostStubTarget() {};
    return new Proxy(target, {
      get(_target, prop) {
        if (prop === "__hostPath") return path;
        if (prop === "then" || typeof prop === "symbol") return undefined;
        return hostStub(`${path}.${String(prop)}`);
      },
      apply(_target, _thisArg, args) {
        const callKey = `${path}(${args.map(describeValue).join(", ")})`;
        const callPath = `${callKey}#${nextCallIndex(callKey)}`;
        state.hostCalls.push(callPath);
        return hostStub(callPath);
      },
      set(_target, prop, value) {
        state.hostAssignments.push({ target: `${path}.${String(prop)}`, value });
        return true;
      },
    });
  };

  const makeMidiBinding = () => {
    const binding = { calls: [] };
    for (const method of [
      "setInputPort",
      "setOutputPort",
      "bindToNote",
      "bindToControlChange",
      "bindToPitchBend",
      "setValueRange",
      "setTypeAbsolute",
      "setTypeRelativeSignedBit",
      "setTypeRelativeTwosComplement",
      "setTypeRelativeBinaryOffset",
    ]) {
      binding[method] = (...args) => {
        binding.calls.push({ method, args });
        return binding;
      };
    }
    return binding;
  };

  const makeSurfaceValue = (kind, name) => {
    let processValueCallback;
    const surfaceValue = {
      __kind: "surfaceValue",
      __label: `surfaceValue(${name || kind})`,
      name,
      kind,
      value: 0,
      mMidiBinding: makeMidiBinding(),
      mOnDisplayValueChange: undefined,
      mOnTitleChange: undefined,
      getProcessValue: () => surfaceValue.value,
      setProcessValue: (_context, value) => {
        surfaceValue.value = value;
      },
      getDisplayValue: () => "",
    };
    // Cubase throws `Error: DukValue is uninitialized` when a script *reads* a host callback slot
    // back (e.g. `page.mOnActivate` or `surfaceValue.mOnProcessValueChange`) during script load and
    // aborts the mapping. Model that: reads while the bundle is loading throw, writes are fine;
    // after loading the recorded callback can be invoked by the assertions below.
    Object.defineProperty(surfaceValue, "mOnProcessValueChange", {
      enumerable: true,
      configurable: true,
      get() {
        if (state.loading) {
          throw new Error(
            "host callback slot read back during script load (mOnProcessValueChange): " +
              "Cubase throws DukValue is uninitialized and aborts the script",
          );
        }
        return processValueCallback;
      },
      set(callback) {
        processValueCallback = callback;
      },
    });
    state.surfaceValues.push(surfaceValue);
    return surfaceValue;
  };

  const chainable = (element) => {
    for (const method of [
      "setControlLayer",
      "setShapeCircle",
      "setShapeRectangle",
      "setTypePush",
      "setTypeToggle",
    ]) {
      element[method] = () => element;
    }
    return element;
  };

  const surface = {
    makeCustomValueVariable: (name) => makeSurfaceValue("custom", name),
    makeFader: () => chainable({ __kind: "fader", mSurfaceValue: makeSurfaceValue("fader") }),
    makeButton: () => chainable({ __kind: "button", mSurfaceValue: makeSurfaceValue("button") }),
    makeKnob: () => chainable({ __kind: "knob", mSurfaceValue: makeSurfaceValue("knob") }),
    makeLamp: () => chainable({ __kind: "lamp", mSurfaceValue: makeSurfaceValue("lamp") }),
    makePushEncoder: () =>
      chainable({
        __kind: "pushEncoder",
        mEncoderValue: makeSurfaceValue("encoderValue"),
        mPushValue: makeSurfaceValue("encoderPush"),
      }),
    makeLabelField: () => {
      const labelField = { relateTo: () => labelField };
      return labelField;
    },
    makeBlindPanel: () => ({}),
  };

  const makeMidiInput = (name) => ({ __kind: "midiInput", name });
  const makeMidiOutput = (name) => ({
    __kind: "midiOutput",
    name,
    sendMidi: (_context, message) => {
      state.midiOut.push({ port: name, message: Array.from(message) });
    },
  });

  const makeDetectionUnit = () => {
    const unit = {
      mPlatformFilter: {
        expectPlatformMacOS: () => unit.mPlatformFilter,
        expectPlatformNotMacOS: () => unit.mPlatformFilter,
        expectPlatformWindows: () => unit.mPlatformFilter,
        expectPlatformNotWindows: () => unit.mPlatformFilter,
      },
      detectPortPair(input, output) {
        const portPair = { __kind: "portPair", input, output, expectations: [] };
        for (const method of [
          "expectInputNameEquals",
          "expectOutputNameEquals",
          "expectInputNameStartsWith",
          "expectOutputNameStartsWith",
          "expectInputNameEndsWith",
          "expectOutputNameEndsWith",
          "expectInputNameContains",
          "expectOutputNameContains",
        ]) {
          portPair[method] = (value) => {
            portPair.expectations.push([method, value]);
            return portPair;
          };
        }
        state.detection.push(portPair);
        return portPair;
      },
      detectSingleInput(input) {
        const entry = { __kind: "singleInput", input, expectations: [] };
        for (const method of [
          "expectInputNameEquals",
          "expectInputNameStartsWith",
          "expectInputNameEndsWith",
          "expectInputNameContains",
        ]) {
          entry[method] = (value) => {
            entry.expectations.push([method, value]);
            return entry;
          };
        }
        state.detection.push(entry);
        return entry;
      },
    };
    return unit;
  };

  const makeSubPage = (area, name) => {
    const subPage = {
      __kind: "subPage",
      __label: `subPage(${name})`,
      name,
      area,
      mOnActivate: undefined,
      mOnDeactivate: undefined,
      mAction: {
        mActivate: {
          __kind: "subPageAction",
          __label: `subPage(${name}).mAction.mActivate`,
          trigger: () => {},
        },
      },
    };
    state.subPages.push(subPage);
    return subPage;
  };

  const makeSubPageArea = (name) => {
    const area = {
      __kind: "subPageArea",
      name,
      makeSubPage: (subPageName) => makeSubPage(area, subPageName),
      mAction: {
        mNext: {
          __kind: "subPageAreaAction",
          __label: `subPageArea(${name}).mAction.mNext`,
          trigger: () => {},
        },
        mPrev: {
          __kind: "subPageAreaAction",
          __label: `subPageArea(${name}).mAction.mPrev`,
          trigger: () => {},
        },
      },
    };
    return area;
  };

  const addBindingMethods = (binding) => {
    binding.setSubPage = (subPage) => {
      binding.subPage = subPage;
      return binding;
    };
    binding.filterByValue = (value) => {
      binding.filters.push({ kind: "value", value });
      return binding;
    };
    binding.filterByValueRange = (from, to) => {
      binding.filters.push({ kind: "range", from, to });
      return binding;
    };
    binding.mapToValue = (value) => {
      binding.mappedValue = value;
      return binding;
    };
    binding.mapToValueRange = (from, to) => {
      binding.mappedRange = [from, to];
      return binding;
    };
    binding.setTypeToggle = () => {
      binding.typeToggle = true;
      return binding;
    };
    binding.setValueTakeOverModeScaled = () => binding;
    binding.makeRepeating = () => ({ __kind: "repeating" });
    return binding;
  };

  const makeValueBinding = (surfaceValue, hostValue) => {
    const binding = addBindingMethods({
      __type: "valueBinding",
      surfaceValue,
      hostValue,
      subPage: undefined,
      filters: [],
      mOnValueChange: undefined,
    });
    state.valueBindings.push(binding);
    return binding;
  };

  const makeCommandBinding = (surfaceValue, category, command) => {
    const binding = addBindingMethods({
      __type: "commandBinding",
      surfaceValue,
      category,
      command,
      subPage: undefined,
      filters: [],
      mOnValueChange: undefined,
    });
    state.commandBindings.push(binding);
    return binding;
  };

  const makeActionBinding = (surfaceValue, hostAction) => {
    const binding = addBindingMethods({
      __type: "actionBinding",
      surfaceValue,
      hostAction,
      subPage: undefined,
      filters: [],
      mOnValueChange: undefined,
    });
    state.actionBindings.push(binding);
    return binding;
  };

  const makePage = (name) => ({
    __kind: "page",
    name,
    mHostAccess: hostStub("page.mHostAccess"),
    mCustom: {
      makeHostValueVariable: (variableName) => {
        const callKey = `page.mCustom.makeHostValueVariable(${JSON.stringify(variableName)})`;
        const variable = hostStub(`${callKey}#${nextCallIndex(callKey)}`);
        state.hostValueVariables.push({ name: variableName, hostValue: variable });
        return variable;
      },
    },
    makeSubPageArea,
    makeValueBinding,
    makeCommandBinding,
    makeActionBinding,
    mAction: {
      mActivate: {
        __kind: "pageAction",
        __label: `page(${name}).mAction.mActivate`,
        trigger: () => {},
      },
    },
    mOnActivate: undefined,
    mOnDeactivate: undefined,
  });

  const makeDeviceDriver = (vendorName, deviceName, createdBy) => {
    const driver = {
      __kind: "driver",
      vendorName,
      deviceName,
      createdBy,
      mPorts: { makeMidiInput, makeMidiOutput },
      mSurface: surface,
      mMapping: { makePage },
      makeDetectionUnit,
      mOnActivate: undefined,
      mOnDeactivate: undefined,
      mOnIdle: undefined,
    };
    state.drivers.push(driver);
    return driver;
  };

  return {
    state,
    module: {
      mDefaults: {
        getNumberOfSendSlots: () => SEND_SLOTS,
        getMaxControlRoomCueChannels: () => CUE_CHANNELS,
      },
      makeDeviceDriver,
    },
  };
}

export { SEND_SLOTS, CUE_CHANNELS };
