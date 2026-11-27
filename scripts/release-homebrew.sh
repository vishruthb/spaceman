#!/bin/sh
# Renders the Homebrew cask anomalyco/tap/spaceman (anomalyco/homebrew-tap,
# Casks/spaceman.rb) from packaging/homebrew/spaceman.rb, without secrets. The
# Release workflow's Homebrew job pushes it with
# .github/release/push-homebrew.sh.
#
#   release-homebrew.sh render <version> <manifest.json> <out>
#
# <manifest.json> is the release service's channel manifest, which must be at
# <version>; the cask takes its macos-arm64 (Apple silicon) and macos-x64
# (Intel) files.
set -eu

root=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
usage() {
  echo "Usage: $0 render <version> <manifest.json> <out>" >&2
  exit 1
}

case "${1:-}" in
  render)
    [ $# -eq 4 ] || usage
    version=$2 manifest=$3 out=$4
    printf '%s\n' "$version" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+(-(beta|dev)\.[0-9]+)?$'
    [ "$(jq -er .release.version "$manifest")" = "$version" ] || {
      echo "The manifest is not for Spaceman $version." >&2
      exit 1
    }
    set -- -e "s|@VERSION@|$version|"
    for placeholder in ARM64=macos-arm64 X64=macos-x64; do
      target=${placeholder#*=}
      file=$(jq -ec --arg target "$target" '.release.targets[$target]' "$manifest") || {
        echo "Spaceman $version has no $target build." >&2
        exit 1
      }
      sha256=$(printf '%s' "$file" | jq -r .sha256)
      url="https://anoma.ly$(printf '%s' "$file" | jq -r .url)"
      printf '%s\n' "$sha256" | grep -Eq '^[0-9a-f]{64}$'
      # The file is Spaceman.zip under its sha256, so the URL names no version.
      printf '%s\n' "$url" | grep -Eq '^https://anoma\.ly/release/spaceman/files/[0-9a-f]{64}/Spaceman\.zip$'
      set -- "$@" -e "s|@SHA256_${placeholder%%=*}@|$sha256|" -e "s|@URL_${placeholder%%=*}@|$url|"
    done
    sed "$@" "$root/packaging/homebrew/spaceman.rb" > "$out"
    if grep -q '@[A-Z0-9_]*@' "$out"; then
      echo "The cask has an unfilled placeholder." >&2
      exit 1
    fi
    echo "$out"
    ;;
  *) usage ;;
esac
