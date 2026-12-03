"""Build an uploadable one-release tree offline, or run its pinned Actions handoff."""
import argparse
import base64
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from github_release import GitHub, credential
from release_kit import HEX40, HEX64, LEGACY, NEW, OLD, REPO, Refused, git, json_bytes, load_kit, names, require, revision, sha, validate_tree
from release_steps import Operator

SCRIPTS = ("release_kit.py", "github_release.py", "release_steps.py", "publish.py", "handoff.py")
URL = "https://github.com/" + REPO + ".git"
LABEL = {LEGACY: "legacy", NEW: "new"}


def command(repo, args, *, env=None):
    cmd = ["git", "-C", str(repo), *map(str, args)]
    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, env=env)
    require(proc.returncode == 0, f"Git {args[0]} rejected or failed; no credential or transport error body is logged.")
    return proc.stdout


def parents(repo, commit):
    return git(repo, "rev-list", "--parents", "-n", "1", commit).decode("ascii").strip().split()[1:]


def heads(bundle):
    raw = subprocess.run(["git", "bundle", "list-heads", str(bundle)], capture_output=True)
    require(raw.returncode == 0, "Invalid Git bundle.")
    lines = raw.stdout.decode("utf-8").strip().splitlines()
    require(len(lines) == 1, "A release bundle must advertise exactly one ref.")
    oid, ref = lines[0].split(" ", 1)
    require(HEX40.fullmatch(oid) and re.fullmatch(r"refs/(?:heads|tags)/[A-Za-z0-9._/-]+", ref),
            "Bundle ref must be a named release head or tag.")
    return oid, ref


def validate_commits(repo, plan, transport):
    base = transport["base"]
    require(HEX40.fullmatch(base), "Invalid baseline main commit.")
    prev, new = (plan["releases"][tag]["commit"] for tag in (LEGACY, NEW))
    require(parents(repo, prev) == [base], "Corrected v1.1 must have the reviewed main as its single parent.")
    require(parents(repo, new) in ([base], [prev]), "v1.2 has an unreviewed parent or merge.")
    for tag in (LEGACY, NEW):
        spec = plan["releases"][tag]
        b = transport["bundles"][tag]
        require((b["commit"], b["tree"], b["parent"]) == (spec["commit"], spec["tree"], parents(repo, spec["commit"])[0]),
                f"{tag} reviewed bundle identity mismatch.")


def import_bundles(repo, job, transport):
    for tag in (LEGACY, NEW):
        file = job / "bundles" / (tag + ".bundle")
        info = transport["bundles"][tag]
        require(sha(file.read_bytes()) == info["sha256"] and heads(file) == (info["commit"], info["export"]),
                f"{tag} bundle bytes/ref mismatch.")
        command(repo, ["bundle", "verify", file])
        command(repo, ["fetch", "--no-tags", file, info["export"] + ":refs/local/review-" + LABEL[tag]])
        require(revision(repo, "refs/local/review-" + LABEL[tag] + "^{commit}") == info["commit"], "Imported different commit.")


def build(a):
    repo, kit, out = a.repo.resolve(), a.kit.resolve(), a.out.resolve()
    require(not out.exists(), "Use a fresh one-shot transport directory.")
    plan, plan_hash = load_kit(kit, a.approved)
    require(a.approved == plan_hash, "Transport requires the reviewed plan digest.")
    base = a.base
    require(HEX40.fullmatch(base or "") and revision(repo, base + "^{commit}") == base, "Pass the exact approved base main SHA.")
    for tag, row in plan["releases"].items():
        validate_tree(repo, tag, row["commit"], row["tree"], kit / tag)
    previous, new = (plan["releases"][tag]["commit"] for tag in (LEGACY, NEW))
    require(parents(repo, previous) == [base] and parents(repo, new) in ([base], [previous]), "Target commit parent chain mismatch.")
    require(bool(a.legacy_bundle) == bool(a.new_bundle), "Supply both pre-reviewed bundles or generate both.")
    branch = out / "branch"
    job = branch / "release-job"
    (job / "bundles").mkdir(parents=True)
    (job / "kit").mkdir()
    script_dir = Path(__file__).resolve().parent
    transport = {"schema": 1, "repository": REPO, "base": base, "plan_sha256": plan_hash, "scripts": {}, "bundles": {}}
    for f in SCRIPTS:
        shutil.copyfile(script_dir / f, job / f)
        transport["scripts"][f] = sha((job / f).read_bytes())
    shutil.copyfile(kit / "plan.json", job / "kit" / "plan.json")
    for tag in (OLD, LEGACY, NEW):
        (job / "kit" / tag).mkdir()
        for f in ["body.md", *names(tag)]:
            shutil.copyfile(kit / tag / f, job / "kit" / tag / f)
    with tempfile.TemporaryDirectory(prefix="storyleaf-bundle-") as temp:
        db = Path(temp)
        command(db, ["init", "--bare", "-q"])
        command(db, ["fetch", "--no-tags", str(repo), base + ":refs/local/base"])
        for tag, supplied in [(LEGACY, a.legacy_bundle), (NEW, a.new_bundle)]:
            file = job / "bundles" / (tag + ".bundle")
            r = plan["releases"][tag]
            parent = parents(repo, r["commit"])[0]
            if supplied:
                shutil.copyfile(supplied, file)
            else:
                export = "refs/heads/review-" + LABEL[tag]
                command(db, ["fetch", "--no-tags", str(repo), r["commit"] + ":" + export])
                command(db, ["bundle", "create", file, export, "^" + parent])
            oid, ref = heads(file)
            require(oid == r["commit"], "Bundle does not advertise the approved commit.")
            transport["bundles"][tag] = {"commit": oid, "tree": r["tree"], "parent": parent,
                                         "export": ref, "sha256": sha(file.read_bytes())}
        # Validate in a second, clean object store containing only the base
        # and its history, so an accidentally incomplete bundle cannot pass.
        with tempfile.TemporaryDirectory(prefix="storyleaf-import-") as clean_dir:
            clean = Path(clean_dir)
            command(clean, ["init", "--bare", "-q"])
            command(clean, ["fetch", "--no-tags", str(repo), base + ":refs/local/base"])
            import_bundles(clean, job, transport)
            validate_commits(clean, plan, transport)
            for tag, r in plan["releases"].items():
                validate_tree(clean, tag, r["commit"], r["tree"], job / "kit" / tag)
    raw = json_bytes(transport)
    (job / "transport.json").write_bytes(raw)
    digest = sha(raw)
    workflow = (script_dir / "publish-v1.2.yml.template").read_text(encoding="utf-8")
    workflow = workflow.replace("__TRANSPORT_SHA256__", digest).replace("__BRANCH_ID__", digest[:16])
    dest = branch / ".github" / "workflows" / "storyleaf-v12.yml"
    dest.parent.mkdir(parents=True)
    dest.write_text(workflow, encoding="utf-8", newline="\n")
    (out / "markers").mkdir()
    for phase in ("draft", "promote"):
        marker = {"repository": REPO, "phase": phase, "plan_sha256": plan_hash, "transport_sha256": digest,
                  "accepted": phase == "promote"}
        (out / "markers" / (phase.upper() + ".json")).write_bytes(json_bytes(marker))
    return {"transport_sha256": digest, "plan_sha256": plan_hash, "branches": [
        f"release/storyleaf-v1.2-{phase}-{digest[:16]}" for phase in ("draft", "promote")]}


def runner_env(token):
    env = {k: v for k, v in os.environ.items()
           if not k.startswith(("GIT_", "GCM_")) and k not in ("GITHUB_TOKEN", "GH_TOKEN", "SSH_ASKPASS")}
    # Only child-process memory contains the HTTPS extra header. Never place
    # its value in git arguments, a URL, git-config files or diagnostics.
    vals = {"credential.helper": "", "core.hooksPath": os.devnull, "http.followRedirects": "false"}
    if token:
        vals["http.https://github.com/.extraHeader"] = "AUTHORIZATION: basic " + base64.b64encode(
            ("x-access-token:" + token).encode()).decode("ascii")
    env.update(GIT_TERMINAL_PROMPT="0", GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL=os.devnull,
               GIT_CONFIG_COUNT=str(len(vals)))
    for i, (k, v) in enumerate(vals.items()):
        env[f"GIT_CONFIG_KEY_{i}"], env[f"GIT_CONFIG_VALUE_{i}"] = k, v
    return env


def execute(a):
    job = Path(__file__).resolve().parent
    raw = (job / "transport.json").read_bytes()
    require(HEX64.fullmatch(a.transport or "") and sha(raw) == a.transport, "Unapproved transport digest.")
    t = json.loads(raw)
    phase = a.phase
    require(os.environ.get("GITHUB_ACTIONS") == "true" and os.environ.get("GITHUB_REPOSITORY") == REPO and
            os.environ.get("GITHUB_EVENT_NAME") == "push" and os.environ.get("GITHUB_REF") ==
            f"refs/heads/release/storyleaf-v1.2-{phase}-{a.transport[:16]}", "Not the authorized one-shot Actions push.")
    require(t["repository"] == REPO and t["schema"] == 1 and set(t["scripts"]) == set(SCRIPTS), "Unknown transport format.")
    for f in SCRIPTS:
        require(sha((job / f).read_bytes()) == t["scripts"][f], "An operator module differs from its reviewed digest.")
    marker = json.loads((job / (phase.upper() + ".json")).read_bytes())
    require(marker == {"repository": REPO, "phase": phase, "plan_sha256": t["plan_sha256"],
                       "transport_sha256": a.transport, "accepted": phase == "promote"}, "Wrong approval marker.")
    kit = job / "kit"
    plan, ph = load_kit(kit, t["plan_sha256"])
    token = credential("env")
    api = GitHub(token)
    op = Operator(api, kit, plan)
    op.protected_history()
    op.historical(exhaustive=True)
    with tempfile.TemporaryDirectory(prefix="storyleaf-action-") as temp:
        db = Path(temp)
        command(db, ["init", "--bare", "-q"])
        command(db, ["fetch", "--no-tags", URL, "refs/heads/main:refs/local/main"], env=runner_env(""))
        before = revision(db, "refs/local/main")
        legacy, new = (plan["releases"][tag]["commit"] for tag in (LEGACY, NEW))
        require(before in (t["base"], legacy, new), "Remote main drifted; no branch or tag update was attempted.")
        import_bundles(db, job, t)
        validate_commits(db, plan, t)
        for tag, spec in plan["releases"].items():
            validate_tree(db, tag, spec["commit"], spec["tree"], kit / tag)
        refs = []
        if before != new:
            command(db, ["merge-base", "--is-ancestor", before, new])
            refs.append(new + ":refs/heads/main")
        for tag, target in ((LEGACY, legacy), (NEW, new)):
            existing = api.tag(tag)
            require(not existing or existing["commit"] == target, "A correct-numbered tag already targets a different commit.")
            if not existing:
                refs.append(target + ":refs/tags/" + tag)
        if phase == "draft":
            if refs:
                command(db, ["push", "--atomic", URL, *refs], env=runner_env(token))
        else:
            require(not refs and op.release(NEW) is not None, "Promotion requires the prior draft-stage push and draft release.")
        head = command(db, ["ls-remote", "--heads", URL, "refs/heads/main"], env=runner_env("")).split()
        require(head and head[0].decode("ascii") == new, "Remote main readback mismatch.")
        for tag, target in ((LEGACY, legacy), (NEW, new)):
            require((api.tag(tag) or {}).get("commit") == target, "Remote tag readback mismatch.")
        result = op.run(phase)
    result.update(plan_sha256=ph, transport_sha256=a.transport, main=new,
                  release_id=(op.release(NEW) or {}).get("id"), draft=(op.release(NEW) or {}).get("draft"))
    return result


def main():
    p = argparse.ArgumentParser(description=__doc__)
    sub = p.add_subparsers(dest="mode", required=True)
    make = sub.add_parser("build")
    for name in ("kit", "repo", "out"):
        make.add_argument("--" + name, type=Path, required=True)
    make.add_argument("--base", required=True)
    make.add_argument("--approved", required=True)
    make.add_argument("--legacy-bundle", type=Path)
    make.add_argument("--new-bundle", type=Path)
    exe = sub.add_parser("actions")
    exe.add_argument("--transport", required=True)
    exe.add_argument("--phase", choices=["draft", "promote"], required=True)
    a = p.parse_args()
    result = build(a) if a.mode == "build" else execute(a)
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except Refused as err:
        sys.exit("Stopped: " + str(err))
    except (OSError, KeyError, ValueError, TypeError) as err:
        sys.exit("Stopped: invalid or unavailable local inputs (" + type(err).__name__ + ").")
