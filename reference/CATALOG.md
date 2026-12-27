# F30 reference image catalog

Fetched: 2026-12-25. Raw files are in `reference/raw/` and are not in git.
Each file passed `tools/check_f30_exif.py` (FUJIFILM, FinePix F30,
native size, exposure fields present, baseline JPEG).

## Sources

1. PhotographyBLOG, Fujifilm Finepix F30 sample page (review 2006-08-07).
   Says the files are 6M Fine mode and not altered:
   https://www.photographyblog.com/pages/reviews/reviews_fujifilm_finepix_f30_4.php
   Image URL pattern: https://img.photographyblog.com/reviews/fujifilm_finepix_f30/sample_images/fujifilm_finepix_f30_<NN>.jpg
2. Imaging Resource, F30 test gallery. Download page says:
   "Images are (c) The Imaging Resource; you may download them for
   personal evaluation. Please don't republish them without permission."
   Download pages: https://old.imaging-resource.com/PRODS/F30/FULLRES/<name>.HTM
   Image files: https://old.imaging-resource.com/PRODS/F30/FULLRES/<name>.jpg

All images stay under the publisher's copyright. Do not publish them.

| file | source | scene class | note | WxH | bytes | ISO | exposure | f | focal | date | sha256 (first 12) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| f30_ir_FAR2848.jpg | Imaging Resource | studio far-field poster, daylight | foliage and house poster, ISO 100 | 2848x2136 | 3249118 | 100 | 0.002381 s | 3.7 | 14.1 mm | 2006:05:25 01:38:53 | 32d9e041ca45 |
| f30_ir_HOUSE.jpg | Imaging Resource | studio house poster, daylight | high-contrast house scene, ISO 100 | 2848x2136 | 3246904 | 100 | 0.02381 s | 3.7 | 14.1 mm | 2006:07:10 14:25:43 | 70392591d114 |
| f30_ir_MULTI2848F.jpg | Imaging Resource | studio target: colour chart + gray ramps, Fine quality | full Macbeth chart, gray steps, resolution wedge, ISO 100 | 2848x2136 | 3039280 | 100 | 0.01724 s | 3.7 | 14.1 mm | 2006:07:10 14:16:27 | 9d7aca681550 |
| f30_ir_MULTI2848N.jpg | Imaging Resource | studio target: colour chart + gray ramps, Normal quality | same scene as MULTI2848F, Normal quality | 2848x2136 | 1482350 | 100 | 0.01724 s | 3.7 | 14.1 mm | 2006:07:10 14:16:41 | 7ec0f2dbfeeb |
| f30_ir_SLI0100.jpg | Imaging Resource | studio still life, ISO series, ISO 100 | same still life scene at ISO 100 | 2848x2136 | 3081937 | 100 | 0.05 s | 4.7 | 20.1 mm | 2006:07:10 14:46:34 | 99b2d4eddc5d |
| f30_ir_SLI0200.jpg | Imaging Resource | studio still life, ISO series, ISO 200 |  | 2848x2136 | 3100026 | 200 | 0.02381 s | 4.7 | 20.1 mm | 2006:07:10 14:46:42 | 5c95a78889c7 |
| f30_ir_SLI0400.jpg | Imaging Resource | studio still life, ISO series, ISO 400 |  | 2848x2136 | 3023705 | 400 | 0.01176 s | 4.7 | 20.1 mm | 2006:07:10 14:46:50 | 8ad3483614fd |
| f30_ir_SLI0800.jpg | Imaging Resource | studio still life, ISO series, ISO 800 |  | 2848x2136 | 2948861 | 800 | 0.005882 s | 4.7 | 20.1 mm | 2006:07:10 14:46:57 | c021ab788d25 |
| f30_ir_SLI1600.jpg | Imaging Resource | studio still life, ISO series, ISO 1600 |  | 2848x2136 | 3041217 | 1600 | 0.002941 s | 4.7 | 20.1 mm | 2006:07:10 14:47:05 | 2e54749d2ba5 |
| f30_ir_SLI3200.jpg | Imaging Resource | studio still life, ISO series, ISO 3200 |  | 2848x2136 | 3028593 | 3200 | 0.002857 s | 6.4 | 20.1 mm | 2006:07:10 14:47:12 | b861b4d89cc5 |
| f30_pb_01.jpg | PhotographyBLOG | daylight, architecture, high contrast | museum columns, bright sky | 2136x2848 | 3082840 | 100 | 0.01667 s | 8.0 | 8.0 mm | 2006:07:25 14:22:21 | ed90e5552527 |
| f30_pb_03.jpg | PhotographyBLOG | daylight, architecture | theatre front, stone facade | 2848x2136 | 2972110 | 100 | 0.009524 s | 5.0 | 10.4 mm | 2006:07:25 14:23:26 | 94af1b030254 |
| f30_pb_04.jpg | PhotographyBLOG | daylight, saturated colour | flower wall, shade plus sun | 2848x2136 | 3128512 | 100 | 0.01111 s | 5.0 | 8.0 mm | 2006:07:25 14:25:47 | 5ec2896761e9 |
| f30_pb_05.jpg | PhotographyBLOG | daylight, street, people | street, moving people | 2848x2136 | 3079446 | 200 | 0.004 s | 2.8 | 8.0 mm | 2006:07:25 14:47:55 | 1973f36f9b65 |
| f30_pb_08.jpg | PhotographyBLOG | daylight, saturated colour, high contrast | red telephone box | 2848x2136 | 3119597 | 100 | 0.002222 s | 2.8 | 8.0 mm | 2006:07:25 14:49:16 | 7bfcc8b82f20 |
| f30_pb_11.jpg | PhotographyBLOG | daylight, street, people | market street, mixed shade | 2848x2136 | 3165503 | 100 | 0.0025 s | 5.0 | 8.0 mm | 2006:07:25 14:50:11 | 08a1cb41c8a7 |
| f30_pb_15.jpg | PhotographyBLOG | daylight, people, tele | corridor, group of people, 24 mm | 2848x2136 | 3155927 | 200 | 0.004167 s | 5.0 | 24.0 mm | 2006:07:25 14:52:34 | 7238dbc4f66a |
| f30_pb_16.jpg | PhotographyBLOG | indoor, shop | shop front, shade | 2136x2848 | 2875134 | 200 | 0.003571 s | 4.3 | 18.1 mm | 2006:07:25 14:52:51 | e850dea7577f |
| f30_pb_22.jpg | PhotographyBLOG | daylight, people, indoor edge | market stall, people | 2848x2136 | 3049189 | 400 | 0.00625 s | 5.0 | 24.0 mm | 2006:07:25 14:57:22 | efe9b547b393 |
| f30_pb_24.jpg | PhotographyBLOG | indoor, saturated colour | market shelf, goods in rows | 2848x2136 | 3024126 | 200 | 0.004545 s | 2.8 | 8.0 mm | 2006:07:25 14:58:01 | f1038f908bbf |
| f30_pb_26.jpg | PhotographyBLOG | low light, stage | dark concert scene, lit singer | 2136x2848 | 3048585 | 200 | 0.0025 s | 5.0 | 24.0 mm | 2006:07:14 08:24:17 | ea612e407ab4 |
| f30_pb_28.jpg | PhotographyBLOG | low light, stage | dark concert scene, red stage light | 2136x2848 | 2834413 | 400 | 0.002 s | 5.0 | 24.0 mm | 2006:07:14 08:26:20 | fc5a9603e71f |
| f30_pb_30.jpg | PhotographyBLOG | low light, crowd, flash (unverified) | crowd, strong blue-cyan cast | 2848x2136 | 3026349 | 3200 | 0.02941 s | 5.0 | 8.0 mm | 2006:07:14 09:45:03 | 1a2f61deb724 |
| f30_pb_32.jpg | PhotographyBLOG | low light, stage | stage, spot lights | 2136x2848 | 2846836 | 3200 | 0.006667 s | 5.0 | 24.0 mm | 2006:07:14 09:46:11 | 3baf5e49d882 |
| f30_pb_36.jpg | PhotographyBLOG | low light, stage, wide | stage wide view with crowd | 2848x2136 | 2936379 | 800 | 0.008333 s | 5.0 | 24.0 mm | 2006:07:14 09:01:27 | f955ec158ce2 |

Full source URL per file: see the `describe()` table in `tools/make_catalog.py`.
