#!/bin/bash
# Temporary, matched CLI + companion from Meta's idb release. Only on the unsigned Mac VM.
set -eu
[ "$(uname -s)" = Darwin ] && [ "$(uname -m)" = arm64 ] && [ -n "${CM_BUILD_ID:-}" ] || exit 1
tooldir=$(mktemp -d "${TMPDIR:-/tmp}/madhand-idb.XXXXXXXX")
cd "$tooldir"
base=https://github.com/meta/idb/releases/download/v1.7.8
wheel=fb_idb-1.7.8-py3-none-any.whl
native=idb-companion.macos-arm64.tar.gz
for file in "$wheel" "$native"; do
  curl --proto '=https' --proto-redir '=https' -fsSL --retry 2 --max-time 60 -o "$file" "$base/$file"
done
echo "ed8557a4c54ffee53006c1fe63f070cda567949312ab24be56faf987c5a3d04b  $wheel" | shasum -a 256 -c -
echo "44369a2df0b62e3a1764de61bd09280999c7e9b27ea8f20bff1ea3a9db0302a2  $native" | shasum -a 256 -c -
mkdir native
tar -xzf "$native" -C native
companion=$(find "$tooldir/native" -type f -name idb_companion -print -quit)
test -x "$companion"
python3 -m venv cli
cli/bin/python -m pip install --disable-pip-version-check --only-binary=:all: "$wheel"
cli/bin/idb hinge --help >/dev/null
# Only a single executable is added to the venv. Keep the native resources next to the binary.
ln -s "$companion" "$tooldir/cli/bin/idb_companion"
echo "$tooldir/cli/bin" > "$1"
