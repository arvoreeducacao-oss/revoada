# Third-party notices

Revoada includes material from the projects below, under the licenses that follow. The npm, Swift and Python packages it installs carry their own licenses.

## Phosphor Icons

The app uses the `@phosphor-icons/react` package. Three files copy paths from it: `apps/desktop/src/renderer/styles.css`, `apps/desktop/src/renderer/lib/bar-icons.ts` and `apps/mac/Sources/Parrot/UI/IconPaths.swift`, which `apps/mac/scripts/generate-icons.mjs` writes.

Copyright (c) 2020 Phosphor Icons. [MIT License](#mit-license).

## DeepFilterNet

The noise filter of the microphone is DeepFilterNet3, by Hendrik Schröter: <https://github.com/Rikorose/DeepFilterNet>. `assets/deepfilternet3/v3/pkg/df_bg.wasm.br` is its WebAssembly build, taken from the npm package `deepfilternet3-noise-filter`, and `pnpm assets` downloads the model from the same package.

DeepFilterNet: Copyright (c) 2021 Hendrik Schröter. MIT or Apache License 2.0, at your option. It is used here under the [MIT License](#mit-license).

`deepfilternet3-noise-filter`: by phuvinh010701. MIT or Apache License 2.0, at your option. It is used here under the [MIT License](#mit-license).

## Twemoji

Emoji are drawn with Twemoji, loaded from a public CDN: <https://github.com/jdecked/twemoji>. No emoji image is stored in this repository.

Copyright 2019 Twitter, Inc and other contributors. The graphics are licensed under [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/). Revoada does not change them.

## Fonts

`apps/mac/Resources/Fonts/OpenSans.ttf` is Open Sans, Copyright 2020 The Open Sans Project Authors, under the SIL Open Font License 1.1. The full text is in `apps/mac/Resources/Fonts/OFL.txt`.

The builds of the desktop app and of the web app also include these fonts, from the Fontsource packages. Each package has the license of its font.

| Font | Copyright | License |
| --- | --- | --- |
| Figtree | 2022 The Figtree Project Authors | OFL 1.1 |
| Open Sans | 2020 The Open Sans Project Authors | OFL 1.1 |
| Bangers | 2010 The Bangers Project Authors | OFL 1.1 |
| Caveat | 2014 The Caveat Project Authors | OFL 1.1 |
| Cinzel | 2020 The Cinzel Project Authors | OFL 1.1 |
| Fredoka | 2016 The Fredoka Project Authors | OFL 1.1 |
| Lobster | 2010 The Lobster Project Authors, with Reserved Font Name "Lobster" | OFL 1.1 |
| Monoton | 2011 Vernon Adams, with Reserved Font Name "Monoton" | OFL 1.1 |
| Orbitron | 2018 The Orbitron Project Authors | OFL 1.1 |
| Pacifico | 2018 The Pacifico Project Authors | OFL 1.1 |
| Permanent Marker | 2010 Font Diner, Inc | Apache 2.0 |
| Press Start 2P | 2012 The Press Start 2P Project Authors, with Reserved Font Name "Press Start 2P" | OFL 1.1 |

## Sounds

Every file in `apps/desktop/src/renderer/public/ui-sounds` is made by `scripts/sounds/build.py` from two recordings in the public domain ([CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)):

- the Kenyan kalimba of the Versilian Community Sample Library: <https://github.com/sgossner/VCSL>;
- a beehive recorded by Felix Blume: <https://freesound.org/s/568553/>. `scripts/sounds/hive.mp3` is a 1.3 second cut of it.

## MIT License

```text
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
