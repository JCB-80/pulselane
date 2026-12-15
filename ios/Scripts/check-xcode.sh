#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
case "${1:-modern}" in
  modern) scheme=MADHAND; configuration=Release; sdk=27.1 ;;
  legacy) scheme=MADHAND-Legacy; configuration=Legacy; sdk=17.5 ;;
  *) echo "Usage: sh ios/Scripts/check-xcode.sh [modern|legacy]" >&2; exit 2 ;;
esac
command -v xcodebuild >/dev/null || { echo "A Mac with Xcode is required." >&2; exit 1; }
echo "Selected iPhoneOS SDK (expected $sdk for this check)"
xcrun --sdk iphoneos --show-sdk-version
npm run test:ios
python3 ios/Tests/project.py
npm run build:ios
xcodebuild -project ios/MADHAND.xcodeproj -scheme "$scheme" -configuration "$configuration" \
  -destination 'generic/platform=iOS' -derivedDataPath "ios/DerivedData/$scheme" \
  CODE_SIGNING_ALLOWED=NO build
app="ios/DerivedData/$scheme/Build/Products/$configuration-iphoneos/MADHAND.app"
plutil -lint "$app/Info.plist"
test -s "$app/Web/index.html"
test -s "$app/Web/madhand.js"
test "$(find "$app/Web/music" -type f -name '*.mp3' | wc -l | tr -d ' ')" = 25
test -s "$app/Web/sfx/crazy-hand.mp3"
test -s "$app/Web/sfx/god-hand.mp3"
test "$(find "$app/Web/art/cast" -type f -name '*.js' | wc -l | tr -d ' ')" = 19
