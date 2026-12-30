#!/usr/bin/env python3
"""Static Xcode/contract checks; not a substitute for xcodebuild or XCTest."""

from pathlib import Path
import json
import plistlib
import re
import xml.etree.ElementTree as ET

root = Path(__file__).resolve().parents[1]
project_file = root / "Koreyaro.xcodeproj/project.pbxproj"

# Parse the OpenStep property-list subset used by this checked-in project.
# Fail on unexpected tokens and duplicate keys.
source = re.sub(r"//[^\n]*", "", project_file.read_text(encoding="utf-8"))
token_pattern = re.compile(r'\s*("(?:\\.|[^"\\])*"|[{}()=;,]|[A-Za-z0-9_.]+)')
tokens = []
pos = 0
while pos < len(source):
    match = token_pattern.match(source, pos)
    if not match:
        assert not source[pos:].strip(), f"Unexpected token at {pos}"
        break
    tokens.append(match.group(1))
    pos = match.end()

index = 0

def take(expected=None):
    global index
    assert index < len(tokens), "Unexpected end of project"
    value = tokens[index]
    index += 1
    if expected is not None:
        assert value == expected, (expected, value)
    return value

def parse():
    token = take()
    if token == "{":
        result = {}
        while tokens[index] != "}":
            key = take()
            if key.startswith('"'):
                key = json.loads(key)
            assert key not in result, f"Duplicate project key: {key}"
            take("=")
            result[key] = parse()
            take(";")
        take("}")
        return result
    if token == "(":
        result = []
        while tokens[index] != ")":
            result.append(parse())
            if tokens[index] == ",":
                take(",")
            else:
                assert tokens[index] == ")"
        take(")")
        return result
    return json.loads(token) if token.startswith('"') else token

document = parse()
assert index == len(tokens), "Extra tokens after project"
objects = document["objects"]
assert all(re.fullmatch(r"[0-9A-F]{24}", key) for key in objects)
project = objects[document["rootObject"]]
assert project["isa"] == "PBXProject"

# Resolve every file reference from the actual Xcode hierarchy.
resolved = {}

def walk(group_id, parent):
    group = objects[group_id]
    here = parent / group.get("path", "")
    for child_id in group["children"]:
        child = objects[child_id]
        if child["isa"] == "PBXGroup":
            walk(child_id, here)
        elif child["sourceTree"] == "<group>":
            path = here / child["path"]
            assert path.is_file(), f"Missing referenced file: {path}"
            resolved[child_id] = path.resolve()

walk(project["mainGroup"], root)
targets = [objects[target_id] for target_id in project["targets"]]
assert [target["name"] for target in targets] == ["Koreyaro", "KoreyaroTests"]

for target, directory in zip(targets, ["Koreyaro", "KoreyaroTests"]):
    assert objects[target["productReference"]]["isa"] == "PBXFileReference"
    assert objects[target["buildConfigurationList"]]["isa"] == "XCConfigurationList"
    source_ids = []
    for phase in target["buildPhases"]:
        item = objects[phase]
        if item["isa"] == "PBXSourcesBuildPhase":
            source_ids.extend(objects[build]["fileRef"] for build in item["files"])
    expected = {p.resolve() for p in (root / directory).rglob("*.swift")}
    actual = {resolved[ref] for ref in source_ids}
    assert actual == expected, (target["name"], actual ^ expected)
    assert len(actual) == len(source_ids), "Duplicate source reference"
    print(f"PASS {target['name']}: {len(actual)} Swift files referenced")

assert objects[targets[1]["dependencies"][0]]["target"] == project["targets"][0]

scheme_path = root / "Koreyaro.xcodeproj/xcshareddata/xcschemes/Koreyaro.xcscheme"
scheme = ET.parse(scheme_path).getroot()
for ref in scheme.iter("BuildableReference"):
    assert objects[ref.attrib["BlueprintIdentifier"]]["name"] == ref.attrib["BlueprintName"]
assert scheme.find("./TestAction/Testables/TestableReference") is not None
print("PASS shared scheme and test target references")

with (root / "Koreyaro/Info.plist").open("rb") as fp:
    info = plistlib.load(fp)
assert info["KoreyaroAPIBaseURL"] == "", "Initial mode must be demo"
assert "NSAppTransportSecurity" not in info, "ATS must not be bypassed"
api = (root / "Koreyaro/Core/ProjectAPI.swift").read_text(encoding="utf-8")
assert re.findall(r'request\.httpMethod\s*=\s*"([^"]+)"', api) == ["GET"]
assert '"/api/projects"' in api and '"/api/projects/\\(encoded)"' in api
assert '"Authorization"' not in api
assert "SUPABASE_SERVICE_ROLE_KEY" not in api
print("PASS HTTPS/default demo/GET-only configuration")

# Cross-check the 47 unique prefectures and essential model field names.
model = (root / "Koreyaro/Models/Project.swift").read_text(encoding="utf-8")
prefectures = re.findall(r'"([^"]+[都道府県])"', model.split("static let all = [", 1)[1])
assert len(prefectures) == len(set(prefectures)) == 47
for field in ("id", "title", "summary", "category", "region", "budgetYen", "deadline",
              "requiredCommitmentLevel", "status", "allowsAdvice", "cover"):
    assert re.search(rf"let {field}\s*:", model), field
print("PASS 47 prefectures and ProjectCardData fields")

# Test bodies need a real Swift/iOS runtime for execution.
tests = (root / "KoreyaroTests/ProjectAPITests.swift").read_text(encoding="utf-8")
test_count = len(re.findall(r"func test[A-Z]\w*\(", tests))
assert test_count >= 10
print(f"PASS {test_count} XCTest methods present (not executed)")
print("Static checks passed. Xcode build and XCTest remain required.")
