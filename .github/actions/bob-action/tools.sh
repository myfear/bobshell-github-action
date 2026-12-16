#!/usr/bin/env bash
set -euo pipefail

# The hosted x64 Linux runner is the only supported target.
fetch() {
  local url=$1 digest=$2 binary=$3 archive="$RUNNER_TEMP/$3.tgz"
  curl -fsSL --retry 3 "$url" -o "$archive"
  echo "$digest  $archive" | sha256sum --check
  tar -xzf "$archive" -C "$RUNNER_TEMP" "$binary"
}

fetch https://github.com/github/github-mcp-server/releases/download/v2.3.0/github-mcp-server_Linux_x86_64.tar.gz \
  c420926e6a59bf29b18eb80c36f0f48fafb733c3c008bb1d487c294f4d3c6fd7 github-mcp-server

# Distill trusted base code before introducing the Bob or GitHub credentials.
if [[ "$COMMAND" == /bob-review && -d src ]]; then
  fetch https://github.com/janreges/ai-distiller/releases/download/v1.6.0/aid-linux-amd64-v1.6.0.tar.gz \
    c7514ead218c0c8f89ea77daedfcf2a07adf7cae957d7d703a7050fde2ef341b aid
  "$RUNNER_TEMP/aid" src --stdout > "$RUNNER_TEMP/base.txt"
  test -s "$RUNNER_TEMP/base.txt"
  wc -c "$RUNNER_TEMP/base.txt"
fi
