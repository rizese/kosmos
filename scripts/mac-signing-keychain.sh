#!/bin/bash
# Isolate the signing identity for this build. Keep the keychain and P12 passwords separate.
set -euo pipefail
umask 077
: "${MAC_CERT_P12:?Missing Developer ID bundle}"
: "${MAC_CERT_PASSWORD:?Missing Developer ID password}"
dir=$(mktemp -d)
keychain="$dir/kosmos.keychain-db"
password=$(openssl rand -hex 32)
original=()
while IFS= read -r path; do
  original+=("$path")
done < <(security list-keychains -d user | sed -E 's/^[[:space:]]*"//;s/"$//')
cleanup() {
  security list-keychains -d user -s "${original[@]}" || true
  security delete-keychain "$keychain" || true
  rm -f "$dir/identity.p12"
  rmdir "$dir" || true
}
trap cleanup EXIT
security create-keychain -p "$password" "$keychain"
security set-keychain-settings -lut 3600 "$keychain"
security unlock-keychain -p "$password" "$keychain"
printf '%s' "$MAC_CERT_P12" | base64 --decode > "$dir/identity.p12"
security import "$dir/identity.p12" -k "$keychain" -P "$MAC_CERT_PASSWORD" -T /usr/bin/codesign
unset MAC_CERT_P12 MAC_CERT_PASSWORD
security set-key-partition-list -S apple-tool:,apple: -s -k "$password" "$keychain" >/dev/null
security list-keychains -d user -s "$keychain" "${original[@]}"
security find-identity -v -p codesigning "$keychain" | grep 'Developer ID Application:'
export CSC_KEYCHAIN="$keychain"
"$@"
