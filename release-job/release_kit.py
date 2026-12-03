"""Local review material for the single wu702/Storyleaf renumber + release."""
import hashlib
import json
import re
import shutil
import subprocess
from pathlib import Path, PurePosixPath
from zipfile import ZipFile

REPO = "wu702/Storyleaf"
OLD, LEGACY, NEW = "v1.1.0", "v1.1", "v1.2"
TAGS = (OLD, LEGACY, NEW)
HEX40 = re.compile(r"[0-9a-f]{40}\Z")
HEX64 = re.compile(r"[0-9a-f]{64}\Z")


class Refused(Exception):
    """A failed operation or a mismatch with the reviewed release."""


def require(condition, message):
    if not condition:
        raise Refused(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def names(tag):
    require(tag in TAGS, "Unexpected release tag.")
    return ["SHA256.txt", *[f"Storyleaf-{tag[1:]}-{kind}.zip" for kind in ("android", "desktop", "source")]]


def git(repo, *args):
    result = subprocess.run(["git", "-C", str(repo), *args], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    require(result.returncode == 0, f"Cannot read local Git object ({args[0]}).")
    return result.stdout


def revision(repo, expr):
    value = git(repo, "rev-parse", "--verify", expr).decode("ascii").strip()
    require(HEX40.fullmatch(value), "Expected a Git SHA-1 object.")
    return value


def json_bytes(obj):
    return (json.dumps(obj, ensure_ascii=False, indent=2, sort_keys=True) + "\n").encode("utf-8")


def read_body(root, tag):
    return (root / tag / "body.md").read_bytes().decode("utf-8")


def check_file_set(directory, tag, approved=None):
    allowed = names(tag)
    hashes = {n: sha((directory / n).read_bytes()) for n in allowed}
    manifest = {}
    for line in (directory / "SHA256.txt").read_text(encoding="utf-8-sig").splitlines():
        if not line.strip():
            continue
        match = re.fullmatch(r"([0-9A-Fa-f]{64})[ \t]+\*?([^/\\\x00]+)", line)
        require(match and match[2] not in manifest, "Invalid or duplicate checksum line.")
        manifest[match[2]] = match[1].lower()
    require(manifest == {n: hashes[n] for n in allowed[1:]}, f"{tag} archive checksums disagree.")
    require(hashes[allowed[1]] == hashes[allowed[2]], f"{tag} Android and desktop runtime bytes differ.")
    if approved is not None:
        require(hashes == approved, f"{tag} approved asset bytes differ.")
    return hashes


def validate_tree(repo, tag, commit, tree, directory):
    require(HEX40.fullmatch(commit) and HEX40.fullmatch(tree), "Unpinned commit/tree.")
    require(revision(repo, commit + "^{tree}") == tree, f"{tag} tree mismatch.")
    blobs = {}
    for item in git(repo, "ls-tree", "-r", "-z", commit).split(b"\0"):
        if item:
            meta, path = item.split(b"\t", 1)
            mode, typ, oid = meta.decode("ascii").split()
            if typ == "blob" and mode in ("100644", "100755"):
                blobs[path.decode("utf-8")] = oid
    declared = json.loads(git(repo, "show", commit + ":manifest.json"))
    package = json.loads(git(repo, "show", commit + ":package.json"))
    require(declared.get("version") == package.get("version") == tag[1:], f"{tag} source version mismatch.")
    runtime = {"index.js", "style.css", "manifest.json", "THIRD_PARTY.md"}
    for p in blobs:
        parts = PurePosixPath(p).parts
        if len(parts) == 2 and ((parts[0] == "src" and p.endswith((".js", ".html"))) or
                              (parts[0] == "licenses" and p.endswith(".txt"))):
            runtime.add(p)
    packaged_docs = {"README.md", "README.en.md", "INSTALL.md", "INSTALL.en.md", "QA.md", "CHANGELOG.md",
                     "RELEASES.md", "RESEARCH.md", "package.json", ".gitignore", ".gitattributes"}
    source_files = set(runtime)
    for name in blobs:
        item = PurePosixPath(name)
        if name in packaged_docs or name.startswith("docs/") or (len(item.parts) == 2 and item.parts[0] == "qa" and
                item.suffix in (".js", ".mjs", ".cjs", ".py", ".ps1")):
            source_files.add(name)
    for archive in (names(tag)[1], names(tag)[3]):
        with ZipFile(directory / archive) as z:
            seen = set()
            for entry in z.infolist():
                if entry.is_dir():
                    continue
                path = entry.filename
                require(path.startswith("Storyleaf/") and "\\" not in path, "Non-project archive member.")
                name = path[len("Storyleaf/"):]
                require(name in blobs and name not in seen and not any(p in ("", ".", "..") for p in name.split("/")),
                        "Duplicate, untracked or invalid archive member.")
                seen.add(name)
                data = z.read(entry)
                oid = hashlib.sha1(b"blob " + str(len(data)).encode("ascii") + b"\0" + data).hexdigest()
                require(oid == blobs[name], f"{tag} ZIP differs from Git: {name}")
            if archive.endswith("-source.zip"):
                require(seen == source_files and {"package.json", "README.md", "README.en.md", "INSTALL.md", "QA.md"} <= seen,
                        "Source ZIP file set differs from the versioned public packaging inputs.")
            else:
                require(runtime == seen, "Runtime ZIP file set differs from the Git runtime.")


def seal(output, old_dir, old_receipt, old_repo, legacy_repo, legacy_dir, legacy_body,
         new_repo, new_dir, new_body, new_commit="HEAD", legacy_commit="HEAD"):
    output = Path(output)
    require(not output.exists(), "Use a fresh kit directory.")
    raw = json.loads(Path(old_receipt).read_bytes())
    require(raw.get("tag", raw.get("tag_name")) == OLD and not raw.get("draft", False),
            "Historical receipt is not the published v1.1.0 release.")
    date = raw.get("published", raw.get("published_at"))
    require(isinstance(date, str) and date, "Historical publication time is missing.")
    original = {a["name"]: str(a.get("digest", "")).removeprefix("sha256:") for a in raw["assets"]}
    require(set(original) == set(names(OLD)) and all(HEX64.fullmatch(h) for h in original.values()),
            "Original receipt must pin all four historical download digests.")
    info = {"schema": 1, "repository": REPO, "original_published_at": date, "protected_refs": {}, "releases": {}}
    for tag in ("1.0", OLD):
        ref = "refs/tags/" + tag
        info["protected_refs"][tag] = {"ref": revision(old_repo, ref), "commit": revision(old_repo, ref + "^{commit}")}
    settings = [(OLD, old_repo, "refs/tags/" + OLD, old_dir, raw["body"].encode("utf-8"), raw["name"]),
                (LEGACY, legacy_repo, legacy_commit, legacy_dir, Path(legacy_body).read_bytes(), "叙笺 · Storyleaf v1.1"),
                (NEW, new_repo, new_commit, new_dir, Path(new_body).read_bytes(), "叙笺 · Storyleaf v1.2")]
    checked = []
    for tag, repo, spec, src, body, title in settings:
        require(isinstance(title, str) and title and body.decode("utf-8").strip(), "Empty release title/body.")
        require(not body.startswith(b"\xef\xbb\xbf"), "Save the release body as UTF-8 without BOM.")
        commit = revision(repo, spec + "^{commit}")
        tree = revision(repo, commit + "^{tree}")
        src = Path(src)
        hashes = check_file_set(src, tag, original if tag == OLD else None)
        validate_tree(repo, tag, commit, tree, src)
        info["releases"][tag] = {"commit": commit, "tree": tree, "assets": hashes, "body_sha256": sha(body), "title": title}
        checked.append((tag, src, body))
    output.mkdir(parents=True)
    for tag, src, body in checked:
        folder = output / tag
        folder.mkdir()
        for name in names(tag):
            shutil.copyfile(src / name, folder / name)
        (folder / "body.md").write_bytes(body)
        check_file_set(folder, tag, info["releases"][tag]["assets"])
    packed = json_bytes(info)
    (output / "plan.json").write_bytes(packed)
    return sha(packed)


def load_kit(root, expected=None):
    root = Path(root)
    data = (root / "plan.json").read_bytes()
    if expected is not None:
        require(HEX64.fullmatch(expected) and sha(data) == expected, "Release plan digest differs from approval.")
    plan = json.loads(data)
    require(plan.get("schema") == 1 and plan.get("repository") == REPO and set(plan["releases"]) == set(TAGS),
            "Unrecognized plan or repository.")
    require(set(plan["protected_refs"]) == {"1.0", OLD}, "Invalid set of protected historical refs.")
    for ref in plan["protected_refs"].values():
        require(all(HEX40.fullmatch(ref[k]) for k in ("ref", "commit")), "Unpinned historical tag.")
    for tag in TAGS:
        r = plan["releases"][tag]
        require(HEX40.fullmatch(r["commit"]) and HEX40.fullmatch(r["tree"]), "Unpinned release tree.")
        require(isinstance(r["title"], str) and r["title"].strip(), "Missing release name.")
        body = (root / tag / "body.md").read_bytes()
        require(sha(body) == r["body_sha256"] and body.decode("utf-8").strip(), "Release body differs from approval.")
        check_file_set(root / tag, tag, r["assets"])
    require(plan["releases"][OLD]["commit"] == plan["protected_refs"][OLD]["commit"], "Old tag and release disagree.")
    return plan, sha(data)
