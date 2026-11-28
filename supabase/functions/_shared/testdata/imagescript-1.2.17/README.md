# imagescript 1.2.17 codecs

The JPEG, PNG and zlib WebAssembly files of imagescript 1.2.17, byte for byte as
`https://deno.land/x/imagescript@1.2.17/utils/wasm/<name>.wasm` serves them.
imagescript fetches these at import time, so `prepareMetaImage.test.ts` answers
those fetches from here and the test runs without network access. Used under
imagescript's MIT license (`LICENSE.MIT`; imagescript is AGPL-3.0-or-later OR MIT).

SHA-256:

- `jpeg.wasm` 019bcef4d864045e9b2df7e39ef6e7f3227d80b08a33742e1438441f2ddc2368
- `png.wasm` 3687bebda95af7572626ab02c09c60a79f160385abad979dbb494f6b17cda2cf
- `zlib.wasm` a9d289c84dad1cbbbc15f3bad6d83b64ea3056598227cca1241e2debc13613c0
