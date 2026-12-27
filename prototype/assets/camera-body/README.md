# Camera body material textures

These three JPEG files are material textures for the camera-back UI in
`prototype/f30-camera.html`. They are **generated images** (AI image
generator), not photos of a real camera. They are used only as surfaces; the
controls, text, and screen are built in HTML and CSS on top of them.

| File | Size | Used for | CSS variable |
| --- | --- | --- | --- |
| `metal-top-plate.jpg` | 1400 x 460 | Brushed silver top plate (`.topdeck`, camera chooser badge) | `--metal` |
| `leatherette.jpg` | 1024 x 1024 | Black pebbled leatherette body (`.body`), tiles at 320 px | `--leather` |
| `rubber-grain.jpg` | 1024 x 1024 | Matte rubber grain (control deck, screen bezel, nav pad), tiles at 200-220 px | `--rubber` |

## Processing (experimental observation)

- `metal-top-plate.jpg`: the bright band at the top of the raw image was
  cropped away, the light falloff was flattened, saturation was lowered by
  28 %, and the image was brightened. The result is a mostly even brushed
  silver surface; the light and shadow now come from CSS gradients.
- `leatherette.jpg` and `rubber-grain.jpg`: rebuilt with
  `tools/fix_material_textures.py` (E42). The raw images were four 512 px
  patches with different brightness and grain, so the tile showed a visible
  checkerboard grid on a bright phone screen. The tool removes every shape
  larger than about 100 px (wrap-around low-pass), takes one clean 512 px
  patch, cross-fades its opposite edges so the patch tiles without a cut, and
  lays it 2 x 2 into the 1024 px tile. No mirror tiling is used (mirror tiling
  made a kaleidoscope pattern on the leather).
- JPEG quality: 86 (metal), 84 (leather), 84 (rubber).

## Limits

- Both tiling textures repeat their 512 px patch twice in the 1024 px tile
  (160 px on screen for the leather at 320 px, 110 px for the rubber at
  220 px). On the leather the pebbles repeat at that distance; the pebble
  field looks even, so no seam or grid is visible.
- The 140 px (leather) and 64 px (rubber) edge bands are cross-faded, so a
  very close look at high brightness shows slight double pebbles in a band,
  not a line.
- The textures carry no live data and no text. All live values come from the
  page JavaScript.
