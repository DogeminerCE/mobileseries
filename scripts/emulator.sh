#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
dir=.royale-runtime
mkdir -p "$dir"
if [ ! -x "$dir/jdk/Contents/Home/bin/java" ]; then
 curl -fsSL https://corretto.aws/downloads/latest/amazon-corretto-21-aarch64-macos-jdk.tar.gz -o "$dir/java.tgz"
 mkdir -p "$dir/jdk"
 tar xzf "$dir/java.tgz" -C "$dir/jdk" --strip-components=1
fi
if [ ! -s "$dir/firestore.jar" ]; then
 curl -fsSL https://storage.googleapis.com/firebase-preview-drop/emulator/cloud-firestore-emulator-v1.22.0.jar -o "$dir/emulator.tmp"
 mv "$dir/emulator.tmp" "$dir/firestore.jar"
fi
"$dir/jdk/Contents/Home/bin/java" -jar "$dir/firestore.jar" --host 127.0.0.1 --port 8187 --project_id demo-royale --rules firestore.rules > "$dir/log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
for i in {1..60}; do
 if ! kill -0 "$pid" 2>/dev/null; then cat "$dir/log"; exit 1; fi
 if grep -q 'Server is now running' "$dir/log"; then
   if [ "${1:-}" = serve ];then wait "$pid";else ROY_RULES=new npm test;fi
   exit
 fi
 sleep .5
done
cat "$dir/log"
exit 1
