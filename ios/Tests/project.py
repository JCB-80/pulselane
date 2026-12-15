"""Static checks only. These never substitute for compiling the host in Xcode."""
import json
from pathlib import Path
import plistlib
import re
import struct
import xml.etree.ElementTree as ET


root = Path(__file__).resolve().parents[1]
app = root / "App"
project = root / "MADHAND.xcodeproj"
pbx = (project / "project.pbxproj").read_text(encoding="utf-8")
objects = re.findall(r"^\s*([0-9A-F]{24}) /\*[^\n]*?\*/ = \{", pbx, re.M)
assert objects and len(objects) == len(set(objects))
assert set(objects) == set(re.findall(r"\b[0-9A-F]{24}\b", pbx))
for file in app.glob("*.swift"):
    assert f"path = {file.name};" in pbx
    assert f"/* {file.name} */ = {{isa = PBXBuildFile;" in pbx
assert "/* Web */ = {isa = PBXBuildFile;" in pbx
assert "lastKnownFileType = folder; path = Web;" in pbx
assert "IPHONEOS_DEPLOYMENT_TARGET = 12.0;" in pbx
assert "IPHONEOS_DEPLOYMENT_TARGET = 15.0;" in pbx
for name, config in (("MADHAND", "Release"), ("MADHAND-Legacy", "Legacy")):
    scheme = ET.parse(project / "xcshareddata" / "xcschemes" / (name + ".xcscheme"))
    assert scheme.find("ArchiveAction").attrib["buildConfiguration"] == config
    for ref in scheme.iter("BuildableReference"):
        assert ref.attrib["BlueprintIdentifier"] + " /* " + ref.attrib["BlueprintName"] + " */ = {" in pbx

# Only the main scheme runs UI tests. There must still be just one game target.
assert pbx.count('productType = "com.apple.product-type.application";') == 1
assert pbx.count('productType = "com.apple.product-type.bundle.ui-testing";') == 1
assert (root / "Tests/MADHANDUITests.swift").is_file()
tests = ET.parse(project / "xcshareddata/xcschemes/MADHAND.xcscheme").findall(
    "./TestAction/Testables/TestableReference[@skipped='NO']/BuildableReference"
)
assert len(tests) == 1 and tests[0].attrib["BlueprintName"] == "MADHANDUITests"
assert tests[0].attrib["BlueprintIdentifier"] + " /* MADHANDUITests */ = {" in pbx

# A near-match for this optional delegate hook compiles but is never dispatched.
bridge = (app / "LeagueBridge.swift").read_text(encoding="utf-8")
assert "delegate: RejectRedirects()" in bridge
redirects = bridge.split("class RejectRedirects:", 1)[1]
assert re.search(r"task:\s*URLSessionTask,\s*willPerformHTTPRedirection\b", redirects), \
    "League redirect callback must receive URLSessionTask"
assert "completionHandler(nil)" in redirects

info = plistlib.loads((app / "Info.plist").read_bytes())
assert len(info["UISupportedInterfaceOrientations"]) == 4
assert info["UIApplicationSceneManifest"]["UISceneConfigurations"]["UIWindowSceneSessionRoleApplication"]
ET.parse(app / (info["UILaunchStoryboardName"] + ".storyboard"))
for language, title in (("ko", "미친손"), ("en", "MADHAND"), ("ja", "MADHAND")):
    local = app / (language + ".lproj")
    for file in ["InfoPlist.strings", "Localizable.strings"]:
        assert (local / file).exists() and f"{language}.lproj/{file}" in pbx
    assert f'"{title}";' in (local / "InfoPlist.strings").read_text(encoding="utf-8")

icons = app / "Assets.xcassets" / "AppIcon.appiconset"
images = json.loads((icons / "Contents.json").read_text(encoding="utf-8"))["images"]
assert len(images) == 9
for item in images:
    n = int(item["size"].split("x")[0]) * int(item["scale"][0])
    data = (icons / item["filename"]).read_bytes()
    assert data[:8] == b"\x89PNG\r\n\x1a\n"
    assert struct.unpack(">IIBB", data[16:26]) == (n, n, 8, 2)
print("Project references, schemes, orientation, localized names, launch storyboard and 9 opaque icon slots passed")
