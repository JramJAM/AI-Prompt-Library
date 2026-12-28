#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 JramJAM
# SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
set -euo pipefail
out=$(mktemp -d "$RUNNER_TEMP/jam.XXXXXXXX")
python3 -IB tools/build-linux.py "$out" --reviewed-head "$GITHUB_SHA"
archive="$out/JAM Prompt Library-Linux.tar.gz"
tar -xzf "$archive" -C "$out"
package="$out/JAM Prompt Library"
test -x "$package/jam-prompt-library"
export XDG_RUNTIME_DIR="$out/runtime"
mkdir -m 700 "$XDG_RUNTIME_DIR"
XDG_DATA_HOME="$out/data" HOME="$out" "$package/jam-prompt-library" --install
export JAM_TEST_APP="$package/app"
export LIBGL_ALWAYS_SOFTWARE=1
GDK_BACKEND=x11 dbus-run-session -- xvfb-run -a /usr/bin/python3 -IB tests/linux_desktop.py
export WAYLAND_DISPLAY=jam-test
weston --backend=headless-backend.so --socket="$WAYLAND_DISPLAY" --idle-time=0 --width=1600 --height=1000 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
for _ in {1..50}; do
  if [[ -S "$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY" ]]; then break; fi
  sleep 0.1
done
GDK_BACKEND=wayland dbus-run-session -- /usr/bin/python3 -IB tests/linux_desktop.py
digest=$(gzip -dc "$archive" | sha256sum)
echo "payload=${digest%% *}" >> "$GITHUB_OUTPUT"
