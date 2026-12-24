# Third-party notices — Web KaTrain snapshot

This directory contains a built snapshot of **Web KaTrain 0.0.0**, identified by
`version.json` as gitHash `7a0a487` (commitDate 2026-07-02, buildDate
2026-08-04), from <https://github.com/Sir-Teo/web-katrain>.

## Web KaTrain

- Copyright (c) 2026 Web KatRain Contributors
- License: MIT — full text in [LICENSE](./LICENSE) (copied from the upstream
  `LICENSE` at commit `7a0a487`).
- Source: <https://github.com/Sir-Teo/web-katrain/tree/7a0a487>

## KataGo test network

`models/katago-small.bin.gz` is the small test network fetched by the upstream
build script `scripts/fetch-katago-small-model.mjs` from:

<https://github.com/lightvector/KataGo/blob/master/cpp/tests/models/g170-b6c96-s175395328-d26788732.bin.gz>

KataGo is Copyright David J. Wu ("lightvector") and contributors, under the
MIT license: <https://github.com/lightvector/KataGo/blob/master/LICENSE>.
No separate license statement for this test network was found in the upstream
snapshot; any model-specific terms remain to be confirmed with upstream.

## Original KaTrain project

Web KaTrain is inspired by KaTrain (<https://github.com/sanderland/katrain>).
KaTrain's license is MIT but its `LICENSE` separately lists third-party icon
and font notices. Some images under `katrain/` and board themes in this
snapshot may originate from KaTrain/Web KaTrain; the per-file provenance and
required third-party notices for those assets have not been individually
confirmed in this snapshot.

## Bundled JavaScript dependencies

The upstream `package.json` at commit `7a0a487` lists, among others,
`@tensorflow/tfjs`, `@tensorflow/tfjs-backend-wasm`,
`@tensorflow/tfjs-backend-webgpu`, `jszip`, `pako`, `react`, `react-dom`,
`react-icons`, `use-sync-external-store`, and `zustand`. The upstream snapshot
does not ship a complete third-party notice file for these bundled assets.
They remain under their respective upstream licenses; complete notices for the
built assets in this directory are pending alignment with upstream.

Web KaTrain's current upstream third-party notice file (for a later version;
not included in this snapshot) is:
<https://github.com/Sir-Teo/web-katrain/blob/main/THIRD_PARTY_NOTICES.md>

## Site integration modifications

The site adds its own `/site-config.js`, shared CSS and back-home link to the
snapshot's `index.html`. Those site additions are original site code and do not
change the upstream license of the Web KaTrain files.
