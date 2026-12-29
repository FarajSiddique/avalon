import { vi } from "vitest";

function blankContext() {
  return new Proxy(
    {},
    {
      get: (_, key) =>
        key === "createImageData"
          ? (width: number, height: number) => ({
              data: new Uint8ClampedArray(width * height * 4),
            })
          : () => undefined,
      set: () => true,
    },
  );
}

function blankCanvas() {
  return { width: 0, height: 0, getContext: () => blankContext() };
}

export function stubCanvasGlobals(): void {
  vi.stubGlobal("document", { createElement: blankCanvas });
  vi.stubGlobal(
    "Path2D",
    class {
      constructor() {
        return new Proxy(this, { get: () => () => undefined });
      }
    },
  );
}
