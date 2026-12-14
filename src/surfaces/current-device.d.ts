// Ambient declaration for the virtual module that the build resolves (via an esbuild plugin) to the
// surface definition currently being built. Only used for type-checking; at runtime the plugin
// swaps in the real definition file.
declare module "current-device" {
  const definition: any;
  export default definition;
}
