"""Offline by default. Explicit named commands are the only network entry points."""
import argparse
import json
import os
import sys
from pathlib import Path

from github_release import GitHub, credential
from release_kit import HEX40, NEW, REPO, Refused, check_file_set, json_bytes, load_kit, names, require, seal, sha, validate_tree
from release_steps import Operator


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("phase", nargs="?", default="plan",
                   choices=["plan", "seal", "preflight", "draft", "promote", "verify", "restore-old", "fetch-branch", "fetch-stable"])
    p.add_argument("--kit", type=Path, default=Path(__file__).resolve().with_name("kit"))
    p.add_argument("--approved", help="Reviewed SHA-256 of plan.json")
    p.add_argument("--repo", type=Path, help="Local checkout/bare repository containing all three approved commits")
    p.add_argument("--auth", choices=["none", "env", "gcm"], default="none")
    p.add_argument("--accepted", action="store_true", help="Explicit confirmation of completed release acceptance")
    p.add_argument("--restore-v1.1.0", dest="restore", action="store_true")
    p.add_argument("--receipt", type=Path)
    p.add_argument("--branch-commit", help="Exact pushed handoff commit returned by the GitHub connector")
    p.add_argument("--download-to", type=Path)
    for flag in ("old-dir", "old-receipt", "old-repo", "legacy-repo", "legacy-dir", "legacy-body",
                 "new-repo", "new-dir", "new-body"):
        p.add_argument("--" + flag, type=Path)
    p.add_argument("--new-commit", default="HEAD")
    p.add_argument("--legacy-commit", default="HEAD")
    a = p.parse_args()
    if a.phase == "seal":
        params = (a.old_dir, a.old_receipt, a.old_repo, a.legacy_repo, a.legacy_dir, a.legacy_body,
                  a.new_repo, a.new_dir, a.new_body)
        require(all(params), "seal requires all original/corrected/new source, body, receipt and package paths.")
        digest = seal(a.kit, *params, new_commit=a.new_commit, legacy_commit=a.legacy_commit)
        print(json.dumps({"phase": "sealed-offline", "plan_sha256": digest}))
        return
    if a.phase == "plan" and not (a.kit / "plan.json").is_file():
        print(json.dumps({"phase": "plan", "network": False, "repository": REPO,
                          "order": ["seal locally", "review bundle + kit", "draft", "accept", "promote", "verify"]}))
        return
    plan, digest = load_kit(a.kit, a.approved)
    if a.repo:
        for tag, r in plan["releases"].items():
            validate_tree(a.repo, tag, r["commit"], r["tree"], a.kit / tag)
    if a.phase == "plan":
        result = {"phase": "plan", "network": False, "repository": REPO, "plan_sha256": digest,
                  "commits": {k: r["commit"] for k, r in plan["releases"].items()}}
    elif a.phase in ("fetch-branch", "fetch-stable"):
        require(a.approved == digest and a.repo and a.auth == "none" and a.download_to and not a.download_to.exists(),
                "Fetching requires --approved, --repo and a fresh --download-to; these downloads are anonymous.")
        branch = a.branch_commit if a.phase == "fetch-branch" else None
        require((a.phase != "fetch-branch" or HEX40.fullmatch(branch or "")) and
                (a.phase != "fetch-stable" or not a.branch_commit), "Invalid source commit for the requested download phase.")
        api = GitHub("")
        if not branch:
            require((api.latest() or {}).get("tag_name") == NEW, "v1.2 is not the public latest release.")
        spec = plan["releases"][NEW]
        materials = {}
        for name in names(NEW):
            data = api.public_bytes(name, (a.kit / NEW / name).stat().st_size, branch)
            require(sha(data) == spec["assets"][name], "Public file differs from approved bytes: " + name)
            materials[name] = data
        a.download_to.mkdir(parents=True)
        for name, data in materials.items():
            (a.download_to / name).write_bytes(data)
        check_file_set(a.download_to, NEW, spec["assets"])
        validate_tree(a.repo, NEW, spec["commit"], spec["tree"], a.download_to)
        result = {"phase": a.phase, "repository": REPO, "source": branch or NEW, "commit": spec["commit"],
                  "tree": spec["tree"], "plan_sha256": digest, "downloads": spec["assets"]}
    else:
        require(a.approved == digest and a.repo, "Network phases require --approved and --repo.")
        if a.phase in ("draft", "promote", "restore-old"):
            require(a.auth != "none", "A repository write credential must be selected explicitly.")
        if a.phase == "promote":
            require(a.accepted, "Final acceptance confirmation is required for promotion.")
        if a.phase == "restore-old":
            require(a.restore, "Explicit historical restoration confirmation is required.")
        result = Operator(GitHub(credential(a.auth)), a.kit, plan).run(a.phase)
        result["plan_sha256"] = digest
    if a.receipt:
        a.receipt.parent.mkdir(parents=True, exist_ok=True)
        temp = a.receipt.with_suffix(a.receipt.suffix + ".tmp." + str(os.getpid()))
        temp.write_bytes(json_bytes(result))
        temp.replace(a.receipt)
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except Refused as err:
        sys.exit("Stopped: " + str(err))
    except (OSError, ValueError, KeyError, TypeError) as err:
        sys.exit("Stopped: invalid or unavailable local inputs (" + type(err).__name__ + ").")
