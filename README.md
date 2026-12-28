# T2lesion

T2lesion is a web page that uses AI to identify chronic stroke lesions observed on T2-weighted MRI scans. Users can drag-and-drop T2-scans in NIfTI format, for example from the [Aphasia Recovery Cohort](https://openneuro.org/datasets/ds004884). Images are processed in your browser and are not uploaded.

![image of web page](T2lesion.png)

## Usage

1. Open the [live demo](https://niivue.github.io/T2lesion).
2. **Option 1** The web page automatically loads with a default T2 MRI scan. If you want to use this scan, go to step 5.
3. **Option 2** If your T2 MRI scan is in NIfTI format, drag and drop the file onto the web page.
4. **Option 3** If your image is in DICOM format, drag and drop the files or folder of a single series. If this fails, convert your images with [dcm2niix](https://github.com/rordenlab/dcm2niix).
5. Press the `Segment` button to identify the lesion.
6. If you are happy with the result, press the `Save Image` button to save the lesion map (`Custom.nii`). It is saved at 256×256×256, 1 mm resolution, not on the original scan's grid.

### Developers - Running a Local Live Demo

This hot-reloadable live demo will refresh the web page each time you modify the code. Requires Node.js 20.19+ or 22.12+.

```bash
git clone git@github.com:niivue/T2lesion.git
cd T2lesion
npm install
npm run dev
```


### Developers - Building the Web Page

```bash
npm run build
```

## References

### Our group's open source software used in this application

- [brainchop](https://github.com/neuroneural/brainchop)
- [niivue](https://github.com/niivue/niivue)
- [dcm2niix](https://github.com/rordenlab/dcm2niix)
- [niimath](https://github.com/rordenlab/niimath)


