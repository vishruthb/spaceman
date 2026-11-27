#!/bin/sh
# Builds target/Spaceman.app and signs it with a Developer ID identity
# (SPACEMAN_CODESIGN_IDENTITY, or the first one in the keychain). For a local
# build without one, SPACEMAN_CODESIGN_IDENTITY may be - (ad hoc) or an Apple
# Development identity; neither can be notarized or released.
# SPACEMAN_RELEASE_UNSIGNED=1 skips signing: the Release workflow's build job
# makes the bundle that way and its sign job signs it (.github/release/).
# With it, SPACEMAN_RELEASE_CHANNEL (stable or dev) and SPACEMAN_RELEASE_VERSION
# stamp the channel and version the workflow publishes this build as
# (src/updater/stamp.rs); set both or neither.
# SPACEMAN_BUILD_ARCH (arm64 or x86_64) builds for that architecture instead of
# the host's: the Release workflow makes the Apple silicon and the Intel bundle
# on one runner. The bundle is target/Spaceman.app either way.
set -eu

root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
bundle="$root/target/Spaceman.app"
icon_output="$root/target/AppIcon.assets"
icon_info="$root/target/AppIcon-info.plist"
identity=${SPACEMAN_CODESIGN_IDENTITY:-}
unsigned=${SPACEMAN_RELEASE_UNSIGNED:-}
deployment_target=$(/usr/bin/plutil -extract LSMinimumSystemVersion raw "$root/app/Info.plist")
sdk_version=$(/usr/bin/xcrun --sdk macosx --show-sdk-version)
cargo_bin=${CARGO:-}

if [ -z "$cargo_bin" ]; then
  cargo_bin=$(command -v cargo 2>/dev/null || true)
fi
if [ -z "$cargo_bin" ] && [ -x "$HOME/.cargo/bin/cargo" ]; then
  cargo_bin="$HOME/.cargo/bin/cargo"
fi
if [ -z "$cargo_bin" ] || ! command -v "$cargo_bin" >/dev/null 2>&1; then
  echo "cargo was not found; install Rust 1.100.0 or set CARGO to its absolute path." >&2
  exit 1
fi

# The Rust target to cross-compile for, empty for the host's own.
case "${SPACEMAN_BUILD_ARCH:-}" in
  '') build_target= ;;
  arm64) build_target=aarch64-apple-darwin ;;
  x86_64) build_target=x86_64-apple-darwin ;;
  *)
    echo "SPACEMAN_BUILD_ARCH must be arm64, x86_64 or unset, not '$SPACEMAN_BUILD_ARCH'." >&2
    exit 1
    ;;
esac
release_dir="$root/target/${build_target:+$build_target/}release"

case "$unsigned" in
  ''|1) ;;
  *)
    echo "SPACEMAN_RELEASE_UNSIGNED must be 1 or unset, not '$unsigned'." >&2
    exit 1
    ;;
esac
if [ -z "$unsigned" ]; then
  if [ -z "$identity" ]; then
    identity=$(security find-identity -v -p codesigning \
      | sed -n 's/.*"\(Developer ID Application:[^"]*\)".*/\1/p' \
      | head -1)
  fi
  if [ -z "$identity" ]; then
    echo "No Developer ID Application identity found; set SPACEMAN_CODESIGN_IDENTITY." >&2
    exit 1
  fi
  # Only a Developer ID signature gets a secure timestamp: notarization needs one.
  case "$identity" in
    "Developer ID Application:"*) timestamp=--timestamp ;;
    -|"Apple Development:"*) timestamp=--timestamp=none ;;
    *)
      echo "SPACEMAN_CODESIGN_IDENTITY must be a Developer ID Application or Apple Development identity, or - for ad hoc, not '$identity'." >&2
      exit 1
      ;;
  esac
fi

release_channel=${SPACEMAN_RELEASE_CHANNEL:-}
release_version=${SPACEMAN_RELEASE_VERSION:-}
case "$release_channel" in
  ''|stable|dev) ;;
  *)
    echo "SPACEMAN_RELEASE_CHANNEL must be stable, dev or unset, not '$release_channel'." >&2
    exit 1
    ;;
esac
case "$release_version" in
  '') ;;
  .*|*[!A-Za-z0-9.+_-]*)
    echo "SPACEMAN_RELEASE_VERSION must be a version name, not '$release_version'." >&2
    exit 1
    ;;
esac
if { [ -n "$release_channel" ] && [ -z "$release_version" ]; } ||
  { [ -z "$release_channel" ] && [ -n "$release_version" ]; }; then
  echo "Set both SPACEMAN_RELEASE_CHANNEL and SPACEMAN_RELEASE_VERSION, or neither." >&2
  exit 1
fi

# Only the Release workflow builds unsigned, and only its builds update themselves from
# anoma.ly/release (src/updater.rs); every other build is a source build that never checks.
if [ -n "$unsigned" ]; then
  export SPACEMAN_RELEASE_BUILD=1
  if [ -n "$release_channel" ]; then
    export SPACEMAN_RELEASE_CHANNEL="$release_channel" SPACEMAN_RELEASE_VERSION="$release_version"
  fi
else
  unset SPACEMAN_RELEASE_BUILD SPACEMAN_RELEASE_CHANNEL SPACEMAN_RELEASE_VERSION
fi
CARGO_TARGET_DIR="$root/target" \
  "$cargo_bin" build --manifest-path "$root/Cargo.toml" --release --locked --workspace --bins \
  ${build_target:+--target "$build_target"}
# A global MACOSX_DEPLOYMENT_TARGET also applies to host-side proc-macro
# dylibs, which must remain loadable by the build host. Set the deployment
# command only on the final app executables before they are signed.
for executable in spaceman-agent spaceman; do
  path="$release_dir/$executable"
  patched="$path.deployment-target"
  /usr/bin/vtool -set-build-version macos "$deployment_target" "$sdk_version" \
    -replace -output "$patched" "$path"
  /bin/chmod 755 "$patched"
  /bin/mv "$patched" "$path"
done
rm -rf "$bundle"
mkdir -p "$bundle/Contents/MacOS" "$bundle/Contents/Resources"
cp "$release_dir/spaceman-agent" "$bundle/Contents/MacOS/spaceman-agent"
cp "$release_dir/spaceman" "$bundle/Contents/MacOS/spaceman"
cp "$root/app/Info.plist" "$bundle/Contents/Info.plist"
rm -rf "$icon_output"
mkdir -p "$icon_output"
xcrun actool "$root/app/AppIcon.icon" \
  --compile "$icon_output" \
  --platform macosx \
  --minimum-deployment-target "$deployment_target" \
  --app-icon AppIcon \
  --standalone-icon-behavior all \
  --output-partial-info-plist "$icon_info" \
  --output-format human-readable-text \
  --warnings \
  --notices >&2
cp "$icon_output/AppIcon.icns" "$icon_output/Assets.car" "$bundle/Contents/Resources/"
plutil -lint "$bundle/Contents/Info.plist" >/dev/null
if [ -n "$unsigned" ]; then
  printf '%s\n' "$bundle"
  exit 0
fi
sign() {
  codesign --force "$timestamp" --options runtime --sign "$identity" "$@"
}
# The CLI first. spaceman-agent is the bundle's main executable, so signing it seals the bundle and
# fails on unsigned nested code. On arm64 the linker's ad hoc signature hides this; x86_64 binaries
# leave the linker unsigned.
sign "$bundle/Contents/MacOS/spaceman"
sign "$bundle/Contents/MacOS/spaceman-agent"
sign --identifier anomaly.spaceman "$bundle"
codesign --verify --deep --strict "$bundle"

printf '%s\n' "$bundle"
