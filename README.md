# Lantern Quay

**Walk into a picture. Light the three lanterns. Send someone the last two seconds of your walk.**

[**Play in your browser**](https://kylelloyd63-star.github.io/lantern-quay/) · [Download for offline play](https://github.com/kylelloyd63-star/lantern-quay/releases/latest/download/Lantern-Quay-Offline.zip) · [Release notes](https://github.com/kylelloyd63-star/lantern-quay/releases/latest)

[![Walk into Market Lane under the bunting, facing the lighthouse](docs/previews/market.jpg)](https://kylelloyd63-star.github.io/lantern-quay/?walk=market)

[**Market Lane →**](https://kylelloyd63-star.github.io/lantern-quay/?walk=market) · Start here. Follow the arrow to each turquoise lantern. A lantern lights when you walk close enough. After the third, look out to sea.

[![Step onto the pier by the last lantern, looking toward the lighthouse](docs/previews/pier.jpg)](https://kylelloyd63-star.github.io/lantern-quay/?walk=pier)

[**Pier Walk →**](https://kylelloyd63-star.github.io/lantern-quay/?walk=pier) · One lantern left. Walk forward for a quick ending, then turn around to see the market across the water.

## Make a postcard

1. Walk somewhere you like. Choose **Save PNG** while walking. Allow the download if prompted.
2. Send the unchanged PNG with [this player link](https://kylelloyd63-star.github.io/lantern-quay/). An animated PNG viewer shows the clip. Sending it as a file helps keep the walk intact.
3. Your friend can choose **Open PNG** or drop the file on the player. The last frame opens first. Pick any frame, choose **Step inside** and take a different path.

**Want a smaller file?** Choose **? → New postcard → Compact → Continue**. Compact records 480 × 270 instead of 640 × 360. Both keep the same movement data and 24 views in two seconds. The postcard is always wide, even if you play in portrait. A very short walk repeats its first view.

## Controls

| Action | Keyboard and mouse | Touch |
| --- | --- | --- |
| Walk | WASD or up and down arrows | Hold the stick to walk forward or drag it to steer |
| Look around | Drag the scene or turn with left and right arrows. Tilt with Page Up and Page Down. | Swipe the scene |
| Run | Hold Shift or toggle Sprint | Toggle Sprint |
| Return to the clip | Esc or Picture | Picture |
| Change walks or recording size | ? | ? |

In **Picture**, scrub through the clip or press Play. **Resume walk** returns to an unsaved walk. **Step inside** starts from the selected frame and asks before replacing progress. Save before reloading or closing the tab. If graphics are interrupted, give the browser time to restore the scene before you reload.

**Save PNG** in Picture keeps the current file unchanged. Use it to retry a download. Online, you can download either original from Picture. Offline, extract the ZIP and open `docs/index.html` with its neighboring folders intact. Look in [docs/cards](docs/cards/) for the two originals.

## How the picture works

The player rebuilds the harbor in 3D. The PNG stores an animation and six numbers per frame for position, viewing direction, time and which lanterns are lit. The walk can continue beyond what you see in the picture. The two pictures on this page link directly to frame 17 of Market Lane and frame 10 of Pier Walk.

The player reads data from a postcard and runs no code from it. It checks file structure, checksums, field ranges and walkable positions. With DecompressionStream it also checks the image scanlines and filter types. Otherwise it flags the unverified image. These checks cannot prove who made a file or whether the picture matches the walk.

Imports and exports stay on your device. The player has no analytics or account system. Screenshots, image editors and messaging apps that re-encode the image can erase the walk. Only postcards for this harbor work here.

## Run the checks

Playing requires JavaScript and WebGL 2. Recording requires CompressionStream and access to canvas pixels. The player has no build step, server requirement or runtime dependencies.

| Command | Coverage |
| --- | --- |
| `node verify.mjs` | Original cards, starting frames, movement, collision, recording, timing, content policy and damaged files using a simulated browser |
| `node tests/browser.mjs` | Real Chromium, direct files and loopback HTTPS, all three lanterns, animated pixels, multi-touch emulation, downloads, fresh-tab reopen and graphics recovery |
| `node tests/accessibility.mjs` | Five interface states with axe-core, focus, control names, forced colors and HUD contrast |

Use Node 20.15+ on 20.x, 22.2+ on 22.x, or a supported newer release with [zlib.crc32](https://nodejs.org/api/zlib.html#zlibcrc32data-value). The browser suite uses Playwright 1.62.1, Chromium and OpenSSL. The accessibility suite also uses axe-core 4.14.1. See the [workflow](.github/workflows/checks.yml) and [results](https://github.com/kylelloyd63-star/lantern-quay/actions/workflows/checks.yml).

Use `PLAYWRIGHT_PATH`, `CHROME_PATH`, `OPENSSL` or `AXE_PATH` to select local tools. Set `QUAY_SOFTWARE=1` for software rendering or `QUAY_TEST_OUTPUT` to a fresh directory for evidence. The browser checks enforce the player’s content policy. The accessibility pass allows a local copy of axe-core in an isolated context. Physical touch devices and screen readers still need human testing.

Made by **Dripstatic Studios**. Free to play. Share your own walks as PNGs.

© 2026 Dripstatic Studios LLC. All rights reserved. [Rights and credits](NOTICE.md)
