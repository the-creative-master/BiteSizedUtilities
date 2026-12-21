#!/usr/bin/env bash
# Fetch the Windows wrapper from wherever it was handed over, and publish it as the
# release asset the kitchen's button points at.
#
# Why this runs on a runner and not on the machine that edits this repository: that
# machine can reach github.com, api.github.com, codeload, npm and PyPI, and nothing
# else. The file arrives on a transfer link, and from in here the link is not refused
# so much as never connected — DNS answers, then the TLS handshake is dropped
# (SSL_ERROR_SYSCALL, http 000). A GitHub runner has the whole internet, so the runner
# does the fetch, and the only thing that has to be true on this side is that the
# runner can be told what to fetch.
#
# Why it validates before it publishes: the kitchen hands this file to whoever presses
# the button, and the only thing between that person and an HTML error page named
# `BiteSizedUtilities.exe` is this script. An asset that is not the app is worse than
# no asset, because the button then looks like it worked. So: a PE magic number, a
# size floor under it (an error page has a magic number of its own, and a 4 kB "app" is
# a page), the digest printed where anybody can compare it with what arrives, and a
# non-zero exit rather than a shrug.
#
# Usage: fetch-windows-app.sh <url> <tag> [asset-name]
set -uo pipefail

URL="${1:?usage: fetch-windows-app.sh <url> <tag> [asset-name]}"
TAG="${2:?a release tag to publish under, e.g. v1.4.6.5}"
NAME="${3:-BiteSizedUtilities.exe}"
UA='Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'
MIN_BYTES=200000
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
FILE="$WORK/app.bin"

say() { printf '\n=== %s\n' "$*"; }

peek() {
  local f="$1"
  if [ ! -f "$f" ]; then printf '  (nothing written)\n'; return; fi
  printf '  bytes: %s\n' "$(stat -c%s "$f" 2>/dev/null || echo '?')"
  printf '  first: %s\n' "$(head -c 32 "$f" | od -An -c | tr -s ' ' | head -2 | tr '\n' ' ')"
  if [ "$(head -c2 "$f")" = "MZ" ]; then printf '  magic: MZ — a PE\n'; else printf '  magic: not MZ\n'; fi
}

is_app() {
  [ -f "$1" ] || return 1
  [ "$(head -c2 "$1")" = "MZ" ] || return 1
  local n
  n="$(stat -c%s "$1" 2>/dev/null || echo 0)"
  [ "$n" -ge "$MIN_BYTES" ] || return 1
}

say "fetching $URL"
# -L because a transfer link is a redirect with a hat on; a cookie jar because some of
# them set one on the first hop and refuse the second without it; a browser agent
# because some of them serve a challenge page to anything that admits to being curl.
curl -sSL --retry 2 --retry-delay 3 -A "$UA" -c "$WORK/jar" -b "$WORK/jar" -o "$FILE" \
  -w '  http %{http_code}  type=%{content_type}  size=%{size_download}  redirects=%{num_redirects}\n  final=%{url_effective}\n' \
  "$URL" || printf '  curl exited non-zero\n'
peek "$FILE"

if ! is_app "$FILE"; then
  say "that is not the app, so nothing is being published"
  printf '  Whatever arrived is not a PE of at least %s bytes. The response above says\n' "$MIN_BYTES"
  printf '  what it was instead — a login page, an expired link, a host that wants a\n'
  printf '  token first. Fix the link and run this again; there is nothing to clean up,\n'
  printf '  because no release was touched.\n'
  exit 1
fi

SIZE="$(stat -c%s "$FILE")"
DIGEST="$(sha256sum "$FILE" | cut -d' ' -f1)"
say "what will be published"
printf '  asset:  %s\n  tag:    %s\n  bytes:  %s\n  sha256: %s\n' "$NAME" "$TAG" "$SIZE" "$DIGEST"

NOTES="The kitchen as one Windows file, wrapped and published by its author.

- bytes: ${SIZE}
- sha256: \`${DIGEST}\`

Fetched by \`.github/workflows/windows-app.yml\` and published as \`${NAME}\`, which is the
name the kitchen's Windows app button asks for. Three warnings travel with it, and the
button hands them over one click at a time before it offers the download: no WebGPU, so
the on-device AI falls back to the CPU; not signed, so SmartScreen objects and the way
past that is written out in \`windows/README.md\`; and downloading a utility as an HTML
file does not work inside it. This repository does not build the file, does not hold its
bytes, and nobody who works here has run it."

if gh release view "$TAG" >/dev/null 2>&1; then
  say "release $TAG already exists; adding the asset to it"
else
  say "creating release $TAG"
  gh release create "$TAG" --title "$TAG — the kitchen as a Windows file" --notes "$NOTES" --latest
fi

# The asset takes its name from the file's basename, so the file is staged under the name
# the button asks for before it is uploaded. `gh release upload` does accept a
# `path#label` argument, and it is a trap: the part after the hash becomes the asset's
# *label*, not its name, so the first run of this script published 210 MB as `app.bin`
# while its own release notes said `BiteSizedUtilities.exe`. The button asks for a name,
# and a label is not a name. `--clobber` because the wrapper replaces itself and a second
# run should replace the asset rather than fail on the first one's name.
STAGED="$WORK/$NAME"
cp "$FILE" "$STAGED"
gh release upload "$TAG" "$STAGED" --clobber

say "published — and checked, because the first run of this script was wrong"
gh release view "$TAG" --json tagName,assets \
  --jq '"  \(.tagName): " + ([.assets[] | "\(.name) — \(.size) bytes"] | join(", "))'

# Ask GitHub what it is actually serving rather than trusting the upload's exit code. The
# kitchen button points at releases/latest/download/$NAME, which resolves by asset name;
# an asset published under any other name leaves that button handing over a 404, and a
# green run is not the same thing as a working button.
PUBLISHED="$(gh release view "$TAG" --json assets --jq '[.assets[].name] | join(" ")')"
case " $PUBLISHED " in
  *" $NAME "*) printf '  the asset is named %s, which is what the button asks for\n' "$NAME" ;;
  *) printf '  the release holds: %s\n  none of which is %s, so the button would 404.\n' "$PUBLISHED" "$NAME"
     exit 1 ;;
esac
printf '\nThe kitchen button points at releases/latest/download/%s and now resolves.\n' "$NAME"
printf 'Compare the digest above with the file that arrives: %s\n' "$DIGEST"
