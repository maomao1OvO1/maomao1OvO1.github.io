# Third-party notices — Web KaTrain snapshot

This directory contains a built snapshot of **Web KaTrain 0.0.0**, identified by
`version.json` as gitHash `7a0a487` (commitDate 2026-07-02, buildDate
2026-08-04), from <https://github.com/Sir-Teo/web-katrain>.

## Web KaTrain

- Copyright (c) 2026 Web KatRain Contributors
- License: MIT — full text in [LICENSE](./LICENSE) (copied from the upstream
  `LICENSE` at commit `7a0a487`). The local LICENSE folder also contains the
  generic MIT text used for its bundled dependencies.
- Source: <https://github.com/Sir-Teo/web-katrain/tree/7a0a487>

## KataGo test network

`models/katago-small.bin.gz` is the small test network fetched by the upstream
build script `scripts/fetch-katago-small-model.mjs` from:

<https://github.com/lightvector/KataGo/blob/master/cpp/tests/models/g170-b6c96-s175395328-d26788732.bin.gz>

KataGo is Copyright David J. Wu ("lightvector") and contributors, under the
MIT license: <https://github.com/lightvector/KataGo/blob/master/LICENSE>.
The network is part of the KataGo repository; no separate additional terms
were found for this test file. It is included under the repository's MIT
license; if upstream adds model-specific terms, those upstream terms apply.

## Board themes, images and PWA assets

`katrain/`, `themes/`, `pwa/` and the other PNG/SVG images in this snapshot
are part of the Web KaTrain build. Web KaTrain is released under the MIT
license above; those assets are included under that license. The upstream
project's current third-party notice does not list separate licenses for these
board/theme assets. The original KaTrain project is MIT and lists third-party
icon/font exceptions in its own LICENSE; those exceptions are not asserted here
as covering any file absent from this snapshot.

## Bundled JavaScript dependencies

The upstream `package.json` at commit `7a0a487` lists the packages below. The
built JavaScript in `assets/` includes these components; their license
notices are retained in the packages, and are summarized here with upstream
links. MIT terms are in [`LICENSES/MIT.txt`](./LICENSES/MIT.txt); Apache-2.0
terms are in [`LICENSES/Apache-2.0.txt`](./LICENSES/Apache-2.0.txt).

| Package | Declared / detected version | License | Copyright / upstream |
|---|---|---|---|
| `@tensorflow/tfjs` | 4.22.0 (declared `^4.22.0`) | Apache-2.0 | TensorFlow.js Authors / Google; <https://github.com/tensorflow/tfjs> |
| `@tensorflow/tfjs-backend-wasm` | 4.22.0 (declared `^4.22.0`) | Apache-2.0 | TensorFlow.js Authors / Google; <https://github.com/tensorflow/tfjs> |
| `@tensorflow/tfjs-backend-webgpu` | declared `^4.22.0` | Apache-2.0 | TensorFlow.js Authors / Google; <https://github.com/tensorflow/tfjs> |
| `jszip` | declared `^3.10.1` | MIT (dual MIT/GPLv3; used under MIT) | Copyright (c) 2009-2016 Stuart Knightley, David Duponchel, Franz Buchinger, António Afonso; <https://github.com/Stuk/jszip> |
| `pako` | declared `^2.1.0` | MIT | Copyright (C) 2014-2017 Vitaly Puzrin and Andrei Tuputcyn; <https://github.com/nodeca/pako> |
| `react` | 19.2.3 (declared `^19.2.0`) | MIT | Copyright (c) Meta Platforms, Inc. and affiliates; <https://github.com/facebook/react> |
| `react-dom` | 19.2.3 (declared `^19.2.0`) | MIT | Copyright (c) Meta Platforms, Inc. and affiliates; <https://github.com/facebook/react> |
| `react-icons` | 5.5.3 (declared `^5.5.0`) | MIT (package); individual icon sets retain their own upstream licenses | Copyright 2018 kamijin_fanta; <https://github.com/react-icons/react-icons> |
| `use-sync-external-store` | declared `^1.6.0` | MIT | Copyright (c) Meta Platforms, Inc. and affiliates; <https://github.com/facebook/react> |
| `zustand` | declared `^5.0.9` | MIT | Copyright (c) 2019 Paul Henschel; <https://github.com/pmndrs/zustand> |

No local third-party font file is present in this snapshot. The upstream
project later added an Inter webfont under SIL OFL 1.1; that font is not in
this snapshot and is not claimed here.

## Site integration modifications

The site adds its own `/site-config.js`, shared CSS and back-home link to the
snapshot's `index.html`. Those site additions are original site code and do not
change the upstream license of the Web KaTrain files.
