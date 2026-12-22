#!/usr/bin/env bash
# Checks that a macOS build is validly signed, nested code included. macOS only.
#
#   verify-mac-signature.sh <Kosmos.app | kosmos-*.dmg> [adhoc | <authority>]
#
# Runs `codesign --verify --deep --strict`, prints the signature of the app, the Electron
# Framework, each helper app and every other nested binary, and fails if any of them is
# unsigned. With a second argument it also checks who signed the app: `adhoc` expects
# Signature=adhoc, anything else is matched against the Authority= lines (for example
# "Kosmos Self-Signed Code Signing"). A dmg is mounted read-only and the app inside checked.
set -euo pipefail

TARGET=${1:?usage: $0 <app|dmg> [adhoc|authority]}
EXPECTED=${2:-}

verify_app() {
  local app=$1
  local archs
  archs=$(lipo -archs "$app/Contents/MacOS/Kosmos")
  [[ " $archs " == *" arm64 "* && " $archs " == *" x86_64 "* ]] || {
    echo "::error::Expected both Mac architectures, found $archs"
    exit 1
  }
  echo "== codesign --verify --deep --strict $app"
  codesign --verify --deep --strict --verbose=2 "$app"

  echo "== codesign -dv --verbose=4 $app"
  local info
  info=$(codesign -dv --verbose=4 "$app" 2>&1)
  echo "$info"
  if [ "$EXPECTED" = adhoc ]; then
    grep -q '^Signature=adhoc$' <<< "$info" || {
      echo "::error::$app is not ad-hoc signed"
      exit 1
    }
  elif [ -n "$EXPECTED" ]; then
    grep -q "^Authority=$EXPECTED" <<< "$info" || {
      echo "::error::$app is not signed by $EXPECTED"
      exit 1
    }
  fi

  # Everything codesign signs separately: frameworks, helper apps, and loose Mach-O files
  # (chrome_crashpad_handler, dylibs). `codesign -dv` fails on unsigned code.
  local nested=()
  while IFS= read -r -d '' path; do
    nested+=("$path")
  done < <(
    find "$app/Contents/Frameworks" -maxdepth 1 \( -name '*.framework' -o -name '*.app' \) -print0
    find "$app/Contents" -type f \( -perm -u+x -o -name '*.dylib' \) -print0 |
      while IFS= read -r -d '' file; do
        if file -b "$file" | grep -q 'Mach-O'; then printf '%s\0' "$file"; fi
      done
  )
  local failed=0
  for path in ${nested[@]+"${nested[@]}"}; do
    local line
    if line=$(codesign -dv "$path" 2>&1); then
      echo "signed: ${path#"$app"/}  $(grep -E '^(Identifier|Signature|TeamIdentifier)=' <<< "$line" | tr '\n' ' ')"
    else
      echo "::error::unsigned: $path"
      echo "$line"
      failed=1
    fi
  done
  [ "$failed" = 0 ]
  echo "== ${#nested[@]} nested items signed"
}

case "$TARGET" in
  *.dmg)
    MOUNT=$(mktemp -d)
    hdiutil attach -readonly -nobrowse -mountpoint "$MOUNT" "$TARGET" > /dev/null
    trap 'hdiutil detach "$MOUNT" -force > /dev/null || true; rmdir "$MOUNT" || true' EXIT
    APPS=("$MOUNT"/*.app)
    [ -d "${APPS[0]}" ] || {
      echo "::error::no .app in $TARGET"
      exit 1
    }
    for app in "${APPS[@]}"; do verify_app "$app"; done
    ;;
  *) verify_app "$TARGET" ;;
esac
