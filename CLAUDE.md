# T2lesion

Static web page (vanilla JS, Vite) that segments chronic stroke lesions on T2-weighted MRI. Inference runs in the browser; images are not uploaded.

## Commands

Node 20.19+ or 22.12+ (Vite 8).

```bash
npm install
npm run dev      # dev server
npm run build    # writes dist/
npm run preview  # serve dist/
```

Pushing to `main` builds and deploys `dist/` to the `demo` branch (`.github/workflows/ghpages.yml`).

## Data flow

1. `main.js` loads `public/M2265_T2w.nii.gz`; `openDrop()` handles drops: NiiVue volume formats go to `nv1.loadFiles()`, anything else (pictures included, as DICOM exports contain them) through `@niivue/dcm2niix` (first series only).
2. Segment: `ensureConformed()` replaces volume 0 with a 256^3, 1 mm, uint8 version unless it already matches (the worker reads voxels as uint8).
3. `brainchop-webworker.js` runs the tfjs model (WebGL backend) and posts back `ui` (progress, errors) and `img` (labels) messages.
4. `callbackImg()` adds the labels as volume 1, a uint8 overlay.
5. Save writes volume 1 as `Custom.nii`, in conformed space, not the input's native grid.

## Files

- `main.js`: UI and NiiVue setup; `index.html`, `public/niivue.css`: page
- `brainchop-parameters.js`: options and model list (one model)
- `brainchop-webworker.js`, `tensor-utils.js`: inference
- `bwlabels.js`: connected components
- `brainchop-telemetry.js`: browser/GPU details for the diagnostics string
- `public/models/model_11ch_ACR/`: model weights and label colormap

`tensor-utils.js` and `bwlabels.js` match [niivue-brainchop](https://github.com/niivue/niivue-brainchop); `brainchop-webworker.js` adds only NVIDIA texture handling, log formatting and a `.catch` that reports failures to the page. Avoid restyling them, so they stay easy to diff.

## Gotchas

- `@niivue/niivue` and `@niivue/nv-ext-image-processing` are pinned exactly. Upgrade them together: the extension peer-depends on one exact niivue rc, and their own version numbers can differ.
- `conform` comes from that extension, not NiiVue core. It must be registered before `nv1.volumeTransform.conform()` works.
- NiiVue 1.x needs CSS to size the canvas (`width`/`height: 100%` in `niivue.css`); otherwise it stays 300x150.
- NiiVue 1.x has no `nv1.gl`. It defaults to WebGL2 but can use WebGPU, so `main.js` reads GPU details from its own WebGL2 context.
- The legend is on by default in NiiVue 1.x; `isLegendVisible: false` disables it here.
- NiiVue 1.x core does not read DICOM. `@niivue/dcm2niix` must stay in Vite's `optimizeDeps.exclude`, or the dev server loses its worker.
- Conform, inference and DICOM conversion are async, so the user can drop another scan meanwhile. Keep the `nv1.volumes[0]` identity checks in `ensureConformed()` and `callbackImg()` (without them a mask is saved with the wrong scan's geometry) and the `latestDrop` checks in `openDrop()` (without them an older drop can replace a newer one).
- `nv1.loadFiles()` logs read errors instead of throwing, so `openDrop()` checks that volume 0 changed.

## Checking changes

There is no test suite. Baseline: segment the bundled `M2265_T2w.nii.gz` and save; the result has 34407 nonzero voxels (Chromium on macOS, same with NiiVue 0.44.2 and 1.0.0-rc.365). Other browsers and platforms were not checked. Also drop a second scan while Segment runs: the mask must be discarded.

## Deferred

- Telemetry is dead code: `diagnosticsString` is never read, so `reportTelemetry()` and `brainchop-telemetry.js` could go. Keep the separate WebGL2 context (NVIDIA check).
- Unused `.dropdown*`, `.divider`, `.vertical-divider`, `.help-text`, `.slidecontainer` and `.loading-circle` styles, and the never-shown `#loadingCircle` element.
- DICOM drops with several series load only the first; there is no picker.
- `T2lesion.png` shows the pre-1.0 layout.
