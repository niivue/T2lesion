import NiiVue, { DRAG_MODE, SHOW_RENDER, nii2volume } from "@niivue/niivue"
import { convert, filesFromDataTransfer } from "@niivue/dcm2niix"
import { conform } from "@niivue/nv-ext-image-processing"
import { inferenceModelsList, brainChopOpts } from "./brainchop-parameters.js"
import { localSystemDetails } from "./brainchop-telemetry.js"
import MyWorker from "./brainchop-webworker.js?worker"

async function main() {
  aboutBtn.onclick = function () {
    const url = "https://github.com/niivue/T2lesion";
    window.open(url, '_blank');
  }
  opacitySlider0.oninput = function () {
    nv1.setVolume(0, { opacity: opacitySlider0.value / 255 })
  }
  opacitySlider1.oninput = function () {
    nv1.setVolume(1, { opacity: opacitySlider1.value / 255 })
  }
  // Returns the conformed background, or nothing if another image was loaded meanwhile
  async function ensureConformed() {
    const nii = nv1.volumes[0]
    const { dims, pixDims, datatypeCode } = nii.hdr
    const isConformed = [1, 2, 3].every((i) => dims[i] === 256 && Math.abs(pixDims[i] - 1) < 0.001) &&
      datatypeCode === 2 && // the worker reads voxels as uint8
      nii.permRAS[0] === -1 && nii.permRAS[1] === 3 && nii.permRAS[2] === -2
    if (isConformed)
      return nii
    const nii2 = await nv1.volumeTransform.conform(nii)
    if (nv1.volumes[0] !== nii)
      return
    await nv1.removeVolume(0)
    if (nv1.volumes.length > 0)
      return
    return nv1.addVolume(nii2)
  }
  async function closeAllOverlays() {
    while (nv1.volumes.length > 1) {
      await nv1.removeVolume(1)
    }
  }
  segmentBtn.onclick = async function () {
    if (typeof(chopWorker) !== "undefined") {
      console.log('Unable to start new segmentation: previous call has not completed')
      return
    }
    if (nv1.volumes.length < 1)
      return
    let source
    segmentBtn.disabled = true
    try {
      await closeAllOverlays()
      source = await ensureConformed()
    } finally {
      segmentBtn.disabled = false
    }
    if (!source)
      return
    let model = inferenceModelsList[0]
    model.isNvidia = false
    const rendererInfo = gl?.getExtension('WEBGL_debug_renderer_info')
    if (rendererInfo) {
      model.isNvidia = gl.getParameter(rendererInfo.UNMASKED_RENDERER_WEBGL).includes('NVIDIA')
      
    }
    
    let opts = brainChopOpts
    opts.rootURL = location.href
    const isLocalhost = Boolean(
      window.location.hostname === 'localhost' ||
      // [::1] is the IPv6 localhost address.
      window.location.hostname === '[::1]' ||
      // 127.0.0.1/8 is considered localhost for IPv4.
      window.location.hostname.match(
          /^127(?:\.(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)){3}$/
      )
    )
    if (isLocalhost)
      opts.rootURL = location.protocol + '//' + location.host
    if (true) { //use web worker
      chopWorker = await new MyWorker({ type: "module" })
      let hdr = {datatypeCode: source.hdr.datatypeCode, dims: source.hdr.dims}
      let msg = {opts:opts, modelEntry: model, niftiHeader: hdr, niftiImage: source.img}
      chopWorker.postMessage(msg)
      chopWorker.onmessage = function(event) {
        let cmd = event.data.cmd
        if (cmd === 'ui') {
            if (event.data.modalMessage !== "") {
              chopWorker.terminate()
              chopWorker = undefined
            }
            callbackUI(event.data.message, event.data.progressFrac, event.data.modalMessage, event.data.statData)
        }
        if (cmd === 'img') {
            chopWorker.terminate()
            chopWorker = undefined
            callbackImg(event.data.img, source, event.data.modelEntry)
        }
      }
    } else {
      console.log('Only provided with webworker code, see main brainchop github repository for main thread code')
      // runInference(opts, model, nv1.volumes[0].hdr, nv1.volumes[0].img, callbackImg, callbackUI)
    }
  }
  saveBtn.onclick = function () {
    nv1.saveVolume({ filename: "Custom.nii", volumeByIndex: 1 })
  }
  clipCheck.onchange = function () {
    if (clipCheck.checked) {
      nv1.setClipPlane([0, 0, 90])
    } else {
      nv1.setClipPlane([2, 0, 90])
    }
  }
  async function callbackImg(img, source, modelEntry) {
    await nv1.addColormapFromUrl(modelEntry.colormapPath, modelEntry.modelName)
    // The mask only fits the image that was segmented
    if (nv1.volumes[0] !== source) {
      callbackUI("Image changed: segmentation discarded")
      return
    }
    const hdr = {
      ...source.hdr,
      datatypeCode: 2, // DT_UINT8
      numBitsPerVoxel: 8,
      scl_inter: 0,
      scl_slope: 1,
      cal_min: 0,
      cal_max: 0,
      intent_code: 1002 // NIFTI_INTENT_LABEL
    }
    const overlayVolume = nii2volume(hdr, new Uint8Array(img), modelEntry.modelName)
    overlayVolume.colormap = modelEntry.modelName
    overlayVolume.opacity = opacitySlider1.value / 255
    await nv1.addVolume(overlayVolume)
  }
  let latestDrop = 0
  async function openDrop(items) {
    const drop = ++latestDrop
    try {
      const files = await filesFromDataTransfer(items)
      if (files.length < 1 || drop !== latestDrop)
        return
      // DICOM exports often include pictures, which NiiVue would open instead of the scan
      const isPicture = /\.(png|bmp|gif|jpe?g|tiff?|lsm)$/i
      if (files.some((f) => !isPicture.test(f.name) && nv1.volumeExtensions.some((ext) => f.name.toUpperCase().endsWith('.' + ext)))) {
        const previous = nv1.volumes[0]
        await nv1.loadFiles(files)
        // loadFiles only logs read errors
        if (nv1.volumes[0] === previous)
          throw new Error('No readable image, the previous one is still shown')
        if (drop === latestDrop)
          callbackUI(nv1.volumes[0].name)
        return
      }
      callbackUI(`Converting ${files.length} file(s) with dcm2niix`)
      const { series, log } = await convert(files)
      if (drop !== latestDrop)
        return
      if (series.length < 1)
        throw new Error(`No image found. ${log.at(-1) ?? ''}`)
      await nv1.loadVolumes([{ url: series[0].image }])
      if (drop === latestDrop)
        callbackUI(`${series[0].stem} (series 1 of ${series.length})`)
    } catch (err) {
      if (drop === latestDrop)
        callbackUI(err.message, -1, `Unable to open the dropped files: ${err.message}`)
    }
  }
  async function reportTelemetry(statData) {
    if (typeof statData === 'string' || statData instanceof String) {
      function strToArray(str) {
        const list = JSON.parse(str)
        const array = []
        for (const key in list) {
            array[key] = list[key]
        }
        return array
      }
      statData = strToArray(statData)
    }
    statData = await localSystemDetails(statData, gl)
    diagnosticsString = ':: Diagnostics can help resolve issues https://github.com/neuroneural/brainchop/issues ::\n'
    for (var key in statData){
      diagnosticsString +=  key + ': ' + statData[key]+'\n'
    }
  }
  function callbackUI(message = "", progressFrac = -1, modalMessage = "", statData = []) {
    if (message !== "") {
      console.log(message)
      document.getElementById("location").textContent = message
    }
    if (isNaN(progressFrac)) { //memory issue
      memstatus.style.color = "red"
      memstatus.innerHTML = "Memory Issue"
    } else if (progressFrac >= 0) {
      modelProgress.value = progressFrac * modelProgress.max
    }
    if (modalMessage !== "") {
      window.alert(modalMessage)
    }
    if (Object.keys(statData).length > 0) {
      reportTelemetry(statData)
    }
  }
  var diagnosticsString = ''
  var chopWorker
  // NiiVue does not expose its context, so query GPU details from a separate one
  const gl = document.createElement('canvas').getContext('webgl2')
  const nv1 = new NiiVue({
    backgroundColor: [0.4, 0.4, 0.4, 1],
    secondaryDragMode: DRAG_MODE.pan,
    showRender: SHOW_RENDER.ALWAYS,
    isYoked3DTo2DZoom: true,
    crosshairGap: 11,
    isLegendVisible: false,
    isDragDropEnabled: false, // openDrop also handles DICOM
  })
  nv1.registerVolumeTransform(conform)
  nv1.addEventListener('locationChange', (e) => {
    document.getElementById("location").textContent = e.detail.string
  })
  gl1.addEventListener('drop', (e) => {
    if (e.dataTransfer.types.includes('Files'))
      openDrop(e.dataTransfer.items)
  })
  await nv1.attachToCanvas(gl1)
  await nv1.loadVolumes([{ url: "./M2265_T2w.nii.gz" }])
  nv1.addEventListener('volumeLoaded', opacitySlider0.oninput)
}

main()
