# Desktop runtime notices

JAM AI Prompt Library uses the unmodified Windows x64 runtime from [Electron 45.6.1](https://github.com/electron/electron/releases/tag/v45.6.1). After desktop setup, see `desktop/runtime/LICENSE` for Electron's MIT license and `desktop/runtime/LICENSES.chromium.html` for Chromium, Node.js, FFmpeg and other component notices.

Electron includes a separate `ffmpeg.dll` from the [FFmpeg project](https://ffmpeg.org/legal.html). The runtime notices include the GNU Lesser General Public License version 2.1. No additional restrictions on modifying the library or debugging those modifications are imposed by this application.

## Source references

- [Electron's dependency list](https://github.com/electron/electron/blob/v45.6.1/DEPS) selects Chromium 156.0.8078.129 and Node.js 24.23.0.
- [Chromium's dependency list](https://github.com/chromium/chromium/blob/156.0.8078.129/DEPS) selects [this FFmpeg source revision](https://chromium.googlesource.com/chromium/third_party/ffmpeg/+/9db86ce5b5b454dfc96c435f9f0723012980c37f).
- [Electron's source archive](https://codeload.github.com/electron/electron/zip/refs/tags/v45.6.1) includes the FFmpeg changes in `patches/ffmpeg`. The `.patches` file lists them in order. See [release build settings](https://github.com/electron/electron/blob/v45.6.1/build/args/release.gn) and the accompanying `all.gn`.
