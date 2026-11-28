// The parts of https://deno.land/x/imagescript@1.2.17/mod.ts the functions and their tests use,
// as TypeScript infers them from that file's JavaScript.

export declare class Image {
  static decode(data: Uint8Array): Promise<Image>;
  constructor(width: number, height: number);
  get width(): number;
  get height(): number;
  bitmap: Uint8ClampedArray;
  fill(color: number | ((x: number, y: number) => number)): Image;
  rotate(angle: number, resize?: boolean): Image;
  resize(width: number, height: number, mode?: string): Image;
  composite(source: Image, x?: number, y?: number): Image;
  encodeJPEG(quality?: number): Promise<Uint8Array>;
  encode(compression?: number): Promise<Uint8Array>;
}
