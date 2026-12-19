#!/usr/bin/env bash
# Builds the Mac download served by the website: a Release Mac Catalyst app, ad-hoc
# signed, in web/public/downloads/Kolvex-<version>-arm64.dmg. Needs `ios/` from
# `npx expo prebuild -p ios`. The version comes from app.json.
set -euo pipefail

API_URL="${KOLVEX_RELEASE_API_URL:-https://kolvex-production.up.railway.app/api/v1}"
root="$(cd "$(dirname "$0")/.." && pwd)"
downloads="$root/../kolvex-frontend-web-nextjs/public/downloads"
version="$(node -p "require('$root/app.json').expo.version")"
dmg="$downloads/Kolvex-$version-arm64.dmg"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
export LANG=en_US.UTF-8

# Build settings reach the bundling phase as environment variables, which win over the
# developer's .env (that one usually points at a backend on this Mac).
echo "Building Kolvex $version against $API_URL"
if ! xcodebuild -workspace "$root/ios/Kolvex.xcworkspace" -scheme Kolvex \
  -configuration Release -destination 'generic/platform=macOS,variant=Mac Catalyst' \
  -derivedDataPath "$root/ios/build-catalyst" ONLY_ACTIVE_ARCH=NO ARCHS=arm64 \
  CODE_SIGNING_ALLOWED=NO "EXPO_PUBLIC_API_URL=$API_URL" build >"$work/build.log" 2>&1; then
  grep -E "error:|BUILD FAILED" "$work/build.log" | head -20
  tail -30 "$work/build.log"
  exit 1
fi

mkdir "$work/dmg"
app="$work/dmg/Kolvex.app"
ditto "$root/ios/build-catalyst/Build/Products/Release-maccatalyst/Kolvex.app" "$app"

bundle="$app/Contents/Resources/main.jsbundle"
LC_ALL=C /usr/bin/grep -aqF "$API_URL" "$bundle" || {
  echo "The bundle does not use $API_URL"
  exit 1
}
if LC_ALL=C /usr/bin/grep -aqE '127\.0\.0\.1:8080|localhost:8080' "$bundle"; then
  echo "The bundle still points at a backend on this Mac"
  exit 1
fi
plutil -replace CFBundleShortVersionString -string "$version" "$app/Contents/Info.plist"

# A Release build unpacks React Native's frameworks again, which undoes the repair that
# plugins/withMacCatalyst.js makes after `pod install`. Signing needs the proper layout.
ruby -rfileutils - "$app" <<'RUBY'
Dir.glob(File.join(ARGV[0], 'Contents/Frameworks/*.framework')).each do |framework|
  current = File.join(framework, 'Versions', 'Current')
  next unless File.directory?(current) && !File.symlink?(current)
  version = File.join(framework, 'Versions', 'A')
  linked = [File.basename(framework, '.framework'), 'Resources', 'Headers', 'Modules']
  FileUtils.rm_rf(current)
  FileUtils.ln_s('A', current)
  Dir.children(framework).each do |entry|
    next if entry == 'Versions'
    path = File.join(framework, entry)
    next if File.symlink?(path)
    target = linked.include?(entry) ? File.join(version, entry) : File.join(version, 'Resources', entry)
    File.exist?(target) ? FileUtils.rm_rf(path) : FileUtils.mv(path, target)
    FileUtils.ln_s(File.join('Versions', 'Current', entry), path) if linked.include?(entry)
  end
end
RUBY

codesign --force --deep --sign - "$app"
codesign --verify --deep --strict "$app"

ln -s /Applications "$work/dmg/Applications"
hdiutil create -quiet -volname Kolvex -srcfolder "$work/dmg" -fs APFS -format UDZO "$work/Kolvex.dmg"
hdiutil verify -quiet "$work/Kolvex.dmg"
mkdir -p "$downloads"
mv -f "$work/Kolvex.dmg" "$dmg"
echo "Wrote $dmg"
ls -lh "$dmg"
