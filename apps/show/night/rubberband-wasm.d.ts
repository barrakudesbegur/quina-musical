// @echogarden/rubberband-wasm 0.2.0 ships no types: its default export is the Emscripten factory. The module's shape is
// engine/src/audio/stretch/rbcore.ts's RubberBandModule (checked where the factory is passed to loadRubberBand).
declare module '@echogarden/rubberband-wasm' {
  const createRubberBand: (options: {
    instantiateWasm(imports: WebAssembly.Imports, done: (instance: WebAssembly.Instance, module: WebAssembly.Module) => void): object;
  }) => Promise<{
    readonly HEAPF32: Float32Array;
    readonly HEAPU32: Uint32Array;
    _malloc(bytes: number): number;
    _free(pointer: number): void;
    _rubberband_set_default_debug_level(level: number): void;
    _rubberband_new(sampleRate: number, channels: number, options: number, timeRatio: number, pitchScale: number): number;
    _rubberband_delete(state: number): void;
    _rubberband_set_expected_input_duration(state: number, samples: number): void;
    _rubberband_set_max_process_size(state: number, samples: number): void;
    _rubberband_set_key_frame_map(state: number, count: number, from: number, to: number): void;
    _rubberband_study(state: number, input: number, samples: number, final: number): void;
    _rubberband_process(state: number, input: number, samples: number, final: number): void;
    _rubberband_available(state: number): number;
    _rubberband_retrieve(state: number, output: number, samples: number): number;
  }>;
  export default createRubberBand;
}
