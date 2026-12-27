# Camera controls

This folder holds no raster images on purpose.

The controls (ISO dial, F30 key, A key, viewfinder window, power slide,
gallery key, function key, nav pad, "+" shutter, zoom rocker) are built as
HTML buttons and CSS shapes in `prototype/f30-camera.html`. They use the shared
material textures from `../camera-body/` for their surfaces.

Reason (engineering assumption): shaped CSS controls keep the DOM roles,
labels, focus rings, press motion on the first frame, and the `--turn`,
`--p`, `--rot`, and `--pos` variables that the page JavaScript drives. A flat
PNG per control could not rotate, press, or show the live ISO value.

If a control image is added later, put it here and reference it from the CSS
in `prototype/f30-camera.html` and from the service-worker `SHELL` list in
`prototype/sw.js`.
