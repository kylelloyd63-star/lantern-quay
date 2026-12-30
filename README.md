# Lantern Quay · A playable PNG

**Click either picture to walk into it.** No install, download or sign-in needed.

Use **WASD** and drag to look, or use the **stick** and swipe on your phone. Walk up to the three turquoise lanterns to light them. Then look out over the water.

[![Walk into Market Lane under the bunting and find all three lanterns](docs/previews/market.jpg)](https://kylelloyd63-star.github.io/lantern-quay/?walk=market)

[**Walk into Market Lane →**](https://kylelloyd63-star.github.io/lantern-quay/?walk=market) · Frame 17 · All three lanterns are waiting.

[![Step onto the pier by the last lantern, looking toward the lighthouse](docs/previews/pier.jpg)](https://kylelloyd63-star.github.io/lantern-quay/?walk=pier)

[**Step onto the pier →**](https://kylelloyd63-star.github.io/lantern-quay/?walk=pier) · Frame 10 · One lantern left.

## Take a walk

| Action | Desktop | Touch |
| --- | --- | --- |
| Walk | WASD or up and down arrows | Drag the left stick |
| Look | Drag the view or turn with left and right arrows | Swipe the view |
| Run | Hold Shift or toggle Sprint | Toggle Sprint |
| Return to your starting clip | Esc or Picture | Picture |

Choose **?** to switch walks. Choose **Picture** to scrub through a clip and **Step inside** to enter another frame. Save your walk before switching or returning to the clip.

## Send a playable picture

1. Walk somewhere new and choose **Save PNG**. The player records your last two seconds in an animated PNG. If prompted, allow the download. If a download does not appear, press **Save PNG** again in picture mode.
2. Send the unchanged file and [the player link](https://kylelloyd63-star.github.io/lantern-quay/). A regular animated PNG viewer can play the clip. Screenshots and recompressed copies can lose the walk.
3. In the player, choose **Open PNG** or drop the file on the page. The last frame opens first. Pick any moment and choose **Step inside**.

To keep an original instead, choose **Picture** on a fresh walk and then **Save PNG**. Both originals are also in the [cards folder](docs/cards/).

## How it works

Each postcard contains 24 animation frames and six numbers per frame. Those numbers track ground position, view angles, scene time and the lit lanterns. The player builds the same 3D harbor from each viewpoint, including streets outside the picture. Only postcards made for this scene work here.

The small player includes both sets of positions, so the walk starts without fetching the full PNGs. The two linked images above are stills from the corresponding frames. A wider or taller window changes how much of the scene you see.

The player checks chunk checksums, layout, record size, field ranges and walkable positions. It never executes code from a PNG. These checks cannot authenticate a sender or establish that a picture matches its position record. Imported files and exported walks stay on your device.

## Run offline

Open **docs/index.html** with its neighboring folders intact. The player needs JavaScript and WebGL 2. Exporting a new walk also needs the browser's CompressionStream API. No build or local server is required.

Run `node verify.mjs` with Node.js 22.15 or newer to check both original PNGs, the two linked entry frames, movement, saving, reopening and damage rejection. This offline test uses a simulated document and image buffer. It does not exercise a browser, GPU or download permissions.

Made by Dripstatic Studios. Free to play. Share your walks as PNGs.

© 2026 Dripstatic Studios LLC. All rights reserved. The shader hash credit and its license appear in [the player](docs/index.html).
