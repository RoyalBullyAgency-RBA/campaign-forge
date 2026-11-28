// imagescript fetches its WebAssembly codecs from deno.land when it is
// imported, and tests have no network permission. `withImagescriptCodecs`
// runs an import with fetch answering those requests: the codecs
// prepareMetaImage runs (jpeg, png, zlib) come from testdata/imagescript-1.2.17,
// the ones it never runs (gif, svg, font, tiff) get an empty module. Once
// imported, imagescript stays cached, so later imports of a module that uses
// it, such as a function's index.ts through the harness, fetch nothing.

const CODEC_URL = /^https:\/\/deno\.land\/x\/imagescript@1\.2\.17\/utils\/wasm\/(\w+)\.wasm$/;
const CODECS_RUN = ["jpeg", "png", "zlib"];
const EMPTY_WASM = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);

async function answerCodec(input: string | URL | Request): Promise<Response> {
  const url = input instanceof Request ? input.url : String(input);
  const name = CODEC_URL.exec(url)?.[1];
  if (!name) throw new Error(`unexpected fetch while importing: ${url}`);
  const bytes = CODECS_RUN.includes(name)
    ? await Deno.readFile(new URL(`../testdata/imagescript-1.2.17/${name}.wasm`, import.meta.url))
    : EMPTY_WASM;
  return new Response(bytes);
}

/** Runs `load` with fetch answering only imagescript's codec requests, then puts fetch back. */
export async function withImagescriptCodecs<T>(load: () => Promise<T>): Promise<T> {
  const original = globalThis.fetch;
  globalThis.fetch = answerCodec;
  try {
    return await load();
  } finally {
    globalThis.fetch = original;
  }
}
