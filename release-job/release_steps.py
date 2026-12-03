"""Idempotent, narrow release transitions. This module has no transport of its own."""
from release_kit import LEGACY, NEW, OLD, REPO, TAGS, Refused, names, read_body, require

def body_equal(a, b):
    return str(a or "").replace("\r\n", "\n").rstrip("\n") == str(b or "").replace("\r\n", "\n").rstrip("\n")


class Operator:
    def __init__(self, api, root, plan):
        self.api, self.root, self.plan = api, root, plan
        self.spec = plan["releases"]
        self.events = []

    def protected_history(self):
        require(self.api.repository().get("full_name") == REPO, "Unexpected GitHub repository.")
        for name, expected in self.plan["protected_refs"].items():
            require(self.api.tag(name) == expected, f"Protected tag {name} differs from the reviewed object.")
    def protected(self):
        self.protected_history()
        for tag in TAGS:
            row = self.spec[tag]
            commit = self.api.commit(row["commit"])
            require(commit.get("sha") == row["commit"] and commit["tree"]["sha"] == row["tree"], f"{tag} remote tree mismatch.")
        for tag in (LEGACY, NEW):
            seen = self.api.tag(tag)
            require(not seen or seen["commit"] == self.spec[tag]["commit"], f"Existing {tag} tag has a different target.")

    def release(self, *tags):
        matches = [r for r in self.api.releases() if r.get("tag_name") in tags]
        require(len(matches) <= 1, "Conflicting release pages for the requested tag pair.")
        return matches[0] if matches else None

    def matches(self, release, tag):
        return (release["tag_name"] == tag and release.get("name") == self.spec[tag]["title"] and
                body_equal(release.get("body"), read_body(self.root, tag)) and not release.get("prerelease"))

    def historical(self, exhaustive=False):
        rel = self.release(OLD, LEGACY)
        require(rel and not rel.get("draft") and not rel.get("prerelease"), "Original published release could not be identified.")
        require(rel.get("published_at") == self.plan["original_published_at"] and self.matches(rel, rel["tag_name"]),
                "Existing historical release name, text or publication date differs from the approved original/correction.")
        protected_page = self.release("1.0")
        require(protected_page and rel["id"] != protected_page["id"], "Protected 1.0 release identity mismatch.")
        rows = self.inspect_legacy(rel)
        if exhaustive and set(rows) == set(names(rel["tag_name"])):
            self.verify_assets(rel, rel["tag_name"], public=True)
        return rel

    def index(self, rel):
        assets = self.api.assets(rel["id"])
        indexed = {a["name"]: a for a in assets}
        require(len(indexed) == len(assets), "Duplicate remote asset names.")
        return indexed

    def fingerprint(self, a, *, read=False):
        declared = a.get("digest") or ""
        if declared and not read:
            require(declared.startswith("sha256:"), "Unknown remote asset digest algorithm.")
            return declared[7:]
        computed, size = self.api.download_digest(a)
        require(size == a["size"] and (not declared or declared == "sha256:" + computed),
                "Remote attachment digest/size mismatch.")
        return computed

    def parked(self, tag):
        return "SHA256-" + tag + "-restore.txt"

    def inspect_legacy(self, rel):
        rows = self.index(rel)
        allowed = {name: {self.spec[tag]["assets"][name]} for tag in (OLD, LEGACY) for name in names(tag)[1:]}
        allowed["SHA256.txt"] = {self.spec[tag]["assets"]["SHA256.txt"] for tag in (OLD, LEGACY)}
        for tag in (OLD, LEGACY):
            allowed[self.parked(tag)] = {self.spec[tag]["assets"]["SHA256.txt"]}
        for name, a in rows.items():
            require(name in allowed, "Unrecognized historical release attachment.")
            if a.get("state") == "starter" and a.get("size") == 0:
                continue
            require(a.get("state") == "uploaded" and self.fingerprint(a) in allowed[name],
                    f"Unexpected existing attachment bytes: {name}")
        active = rel["tag_name"]
        require(all(n in rows and rows[n].get("state") == "uploaded" for n in names(active)[1:]),
                "The active historical release is missing its original or corrected ZIPs.")
        active_sha = self.spec[active]["assets"]["SHA256.txt"]
        require(any(a.get("state") == "uploaded" and self.fingerprint(a) == active_sha
                    for n, a in rows.items() if n in {"SHA256.txt", self.parked(active)}),
                "The active historical checksum is missing, including its parked recovery copy.")
        return rows

    def mutable(self, rel):
        require(not rel.get("immutable"), "This release is immutable. Repository protections prevent this transition.")

    def ensure_tag(self, tag):
        ref = self.api.tag(tag)
        if ref is None:
            require(tag in (LEGACY, NEW), "Historical tag missing.")
            self.api.create_tag(tag, self.spec[tag]["commit"])
            self.events.append("created tag " + tag)
            ref = self.api.tag(tag)
        require(ref and ref["commit"] == self.spec[tag]["commit"], f"{tag} target changed.")

    def ensure_asset(self, rel, tag, name):
        a = self.index(rel).get(name)
        expected = self.spec[tag]["assets"][name]
        if a and a.get("state") == "starter" and a.get("size") == 0:
            self.mutable(rel)
            self.api.delete_asset(a["id"])
            a = None
        if not a:
            self.mutable(rel)
            self.api.upload(rel["id"], name, (self.root / tag / name).read_bytes())
            self.events.append("uploaded " + tag + "/" + name)
            a = self.index(rel).get(name)
        require(a and a.get("state") == "uploaded" and self.fingerprint(a, read=True) == expected,
                f"Uploaded or existing bytes differ for {tag}/{name}.")

    def verify_assets(self, rel, tag, *, public, extras=False):
        found = self.index(rel)
        expected = self.spec[tag]["assets"]
        require(set(expected) <= set(found) if extras else set(expected) == set(found), f"Attachment set differs for {tag}.")
        for name, digest in expected.items():
            a = found[name]
            require(a.get("state") == "uploaded" and self.fingerprint(a, read=not public) == digest,
                    f"Remote asset mismatch {tag}/{name}.")
            if public:
                actual, count = self.api.public_digest(tag, name)
                require(actual == digest and count == (self.root / tag / name).stat().st_size,
                        f"Anonymous download mismatch {tag}/{name}.")

    def check_new_target(self, rel):
        require(self.matches(rel, NEW), "An existing v1.2 draft/release has different title, body or state.")
        ref = self.api.tag(NEW)
        require(rel.get("target_commitish") == self.spec[NEW]["commit"] or
                (ref and ref["commit"] == self.spec[NEW]["commit"]),
                "Existing v1.2 release points to a different commit.")

    def stage_new(self):
        self.protected()
        self.historical(exhaustive=True)
        rel = self.release(NEW)
        if not rel:
            row = self.spec[NEW]
            rel = self.api.create_draft({"tag_name": NEW, "target_commitish": row["commit"], "name": row["title"],
                                         "body": read_body(self.root, NEW), "draft": True, "prerelease": False})
            self.events.append("created draft " + NEW)
        self.check_new_target(rel)
        if rel.get("draft"):
            require(set(self.index(rel)) <= set(names(NEW)), "Unknown attachment in existing v1.2 draft.")
            for name in names(NEW):
                self.ensure_asset(rel, NEW, name)
        self.verify_assets(rel, NEW, public=not rel.get("draft"))
        return rel

    def publish_new(self):
        rel = self.stage_new()
        latest = self.api.latest()
        require(not latest or latest.get("tag_name") in (NEW, LEGACY, OLD, "1.0"),
                "A different release is already latest; refusing to displace it.")
        self.ensure_tag(NEW)
        if rel.get("draft") or not latest or latest["id"] != rel["id"]:
            self.mutable(rel)
            self.api.update_release(rel["id"], {"draft": False, "prerelease": False, "make_latest": "true"})
            self.events.append("published/latest " + NEW)
        self.verify_new()

    def verify_new(self):
        rel = self.release(NEW)
        require(rel and not rel["draft"], "v1.2 is not public.")
        self.check_new_target(rel)
        ref = self.api.tag(NEW)
        require(ref and ref["commit"] == self.spec[NEW]["commit"], "Public v1.2 tag mismatch.")
        require((self.api.latest() or {}).get("id") == rel["id"], "v1.2 is not the latest release.")
        self.verify_assets(rel, NEW, public=True)

    def migrate(self, dest):
        require(dest in (OLD, LEGACY), "Bad historical destination.")
        self.protected()
        rel = self.historical()
        source = OLD if dest == LEGACY else LEGACY
        rows = self.index(rel)
        if self.matches(rel, dest) and set(rows) == set(names(dest)):
            self.ensure_tag(dest)
            self.verify_assets(rel, dest, public=True)
            return
        self.mutable(rel)
        self.ensure_tag(dest)
        for name in names(dest)[1:]:
            self.ensure_asset(rel, dest, name)
        rows = self.index(rel)
        manifest = rows.get("SHA256.txt")
        if manifest and manifest.get("state") != "starter" and self.fingerprint(manifest) != self.spec[dest]["assets"]["SHA256.txt"]:
            require(self.fingerprint(manifest, read=True) == self.spec[source]["assets"]["SHA256.txt"], "Unknown incumbent checksum.")
            parked = rows.get(self.parked(source))
            if parked:
                require(self.fingerprint(parked, read=True) == self.fingerprint(manifest), "Conflicting parked checksum.")
                self.api.delete_asset(manifest["id"])
            else:
                self.api.rename_asset(manifest["id"], self.parked(source))
            self.events.append("parked previous checksum")
        rows = self.index(rel)
        if "SHA256.txt" not in rows and self.parked(dest) in rows:
            self.api.rename_asset(rows[self.parked(dest)]["id"], "SHA256.txt")
        self.ensure_asset(rel, dest, "SHA256.txt")
        if not self.matches(rel, dest):
            latest = self.api.latest() or {}
            rel = self.api.update_release(rel["id"], {"tag_name": dest, "target_commitish": self.spec[dest]["commit"],
                                         "name": self.spec[dest]["title"], "body": read_body(self.root, dest),
                                         "draft": False, "prerelease": False,
                                         "make_latest": "true" if latest.get("id") == rel["id"] else "false"})
            self.events.append("retagged same release ID to " + dest)
        require(self.matches(rel, dest) and not rel["draft"], "Retag did not persist.")
        # No old ZIP is removed until every desired public URL independently
        # returned the sealed file and the entire historical kit exists locally.
        self.verify_assets(rel, dest, public=True, extras=True)
        rows = self.inspect_legacy(rel)
        for name, a in rows.items():
            if name in names(dest):
                continue
            require(name in {*names(source)[1:], self.parked(source), self.parked(dest)}, "Unexpected recovery asset.")
            expected_tag = dest if name == self.parked(dest) else source
            expected_name = "SHA256.txt" if name.startswith("SHA256-") else name
            orphan = a.get("state") == "starter" and a.get("size") == 0
            require(orphan or self.fingerprint(a, read=True) == self.spec[expected_tag]["assets"][expected_name],
                    "Refused to remove an attachment without its matching sealed recovery bytes.")
            self.api.delete_asset(a["id"])
            self.events.append("retired " + name)
        final = self.historical()
        require(final["id"] == rel["id"] and self.matches(final, dest), "Historical release identity changed.")
        self.verify_assets(final, dest, public=True)
        self.protected()

    def verify_all(self):
        self.protected()
        self.verify_new()
        rel = self.historical()
        require(rel["tag_name"] == LEGACY, "Historical release still has its former number.")
        self.verify_assets(rel, LEGACY, public=True)
        require(self.api.tag(LEGACY)["commit"] == self.spec[LEGACY]["commit"], "Corrected tag mismatch.")

    def run(self, phase):
        if phase == "preflight":
            self.protected()
            self.historical(exhaustive=True)
            if rel := self.release(NEW):
                self.check_new_target(rel)
        elif phase == "draft":
            self.stage_new()
        elif phase == "promote":
            historic = self.historical(exhaustive=True)
            if not self.matches(historic, LEGACY) or set(self.index(historic)) != set(names(LEGACY)):
                self.mutable(historic)
            self.publish_new()
            self.migrate(LEGACY)
            self.verify_all()
        elif phase == "restore-old":
            self.migrate(OLD)
        elif phase == "verify":
            self.verify_all()
        else:
            raise Refused("Unknown release phase.")
        return {"repository": REPO, "phase": phase, "events": list(self.events),
                "latest": (self.api.latest() or {}).get("tag_name"), "historical_page": self.historical()["tag_name"],
                "assets": {tag: self.spec[tag]["assets"] for tag in (LEGACY, NEW)}}
