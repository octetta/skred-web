#!/bin/bash
set -e
VERSION="${1:-$(cat WASM_VERSION.txt)}"
echo "Fetching version v${VERSION}..."
curl -L -o wasm.zip "https://github.com/octetta/sk3/releases/download/v${VERSION}/skred-${VERSION}-maxed-wasm.zip"
unzip -o wasm.zip "skred-${VERSION}-maxed/*"
mv skred-${VERSION}-maxed/* .
rm -rf skred-${VERSION}-maxed wasm.zip
echo "Done."
