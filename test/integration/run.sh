#!/bin/sh
# Runs test/integration/suite.js inside a separate, throw-away VS Code instance.
set -e
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
TMP=$(mktemp -d)
mkdir -p "$TMP/ws/.vscode"
echo '{ "cpforge.port": 27198, "cpforge.askLanguage": false }' > "$TMP/ws/.vscode/settings.json"
CODE="${VSCODE_BIN:-/Applications/Visual Studio Code.app/Contents/MacOS/Code}"
"$CODE" "$TMP/ws" \
  --extensionDevelopmentPath="$ROOT" \
  --extensionTestsPath="$ROOT/test/integration/suite.js" \
  --user-data-dir="$TMP/user" --extensions-dir="$TMP/ext" \
  --disable-workspace-trust --skip-welcome --skip-release-notes --disable-telemetry
STATUS=$?
rm -rf "$TMP"
exit $STATUS
