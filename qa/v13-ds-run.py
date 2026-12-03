"""Run a bounded, fictional DS acceptance job. The credential lives in this process and child stdin."""
import argparse
import getpass
import json
import os
from pathlib import Path
import subprocess
import sys
import urllib.request
import re

def main():
    p = argparse.ArgumentParser()
    p.add_argument("--preflight", action="store_true")
    p.add_argument("--host", type=Path)
    p.add_argument("--out", type=Path)
    p.add_argument("--baseline", type=Path)
    p.add_argument("--candidate", type=Path)
    p.add_argument("--case", action="append", default=[])
    p.add_argument("--pairs", type=int, default=1)
    p.add_argument("--candidate-only", action="store_true")
    args = p.parse_args()
    key = getpass.getpass("DS credential (hidden): ").strip()
    if not re.fullmatch(r"sk-[A-Za-z0-9_-]{20,}", key):
        raise ValueError("Missing DS credential")
    if args.preflight:
        req = urllib.request.Request("https://api.deepseek.com/models", headers={"Authorization": "Bearer " + key})
        with urllib.request.urlopen(req, timeout=20) as res:
            names = {row["id"] for row in json.load(res).get("data", [])}
        if "deepseek-flash" not in names:
            raise ValueError("DeepSeek Flash unavailable")
        print("Official DS endpoint accepted the credential. deepseek-flash is available.", flush=True)
        return
    if not args.host or not args.out or not args.candidate or not 1 <= args.pairs <= 5:
        raise ValueError("Invalid run configuration")
    if not args.candidate_only and not args.baseline:
        raise ValueError("Expected baseline directory")
    if not args.case or not all(re.fullmatch(r"(?:v13-[a-z-]+|branches|train|intimate|quay)", s) for s in args.case):
        raise ValueError("Unknown fictional scenario")
    driver = Path(__file__).with_name("host-tests.cjs").resolve()
    args.out.mkdir(parents=True, exist_ok=True)
    completed = []
    for pair in range(1, args.pairs+1):
        for name in args.case:
            versions = [("v13", args.candidate)] if args.candidate_only else [("v12", args.baseline), ("v13", args.candidate)]
            if pair % 2 == 0: versions.reverse()
            for version, extension in versions:
                dest = args.out / f"{name}-{pair:02d}-{version}"
                dest.mkdir(parents=True, exist_ok=False)
                env = dict(os.environ, STORYLEAF_QA_EXTENSION=str(extension.resolve()), STORYLEAF_QA_OUTPUT=str(dest.resolve()))
                print(f"Starting {name} pair {pair} {version}", flush=True)
                run = subprocess.run(["node", str(driver), str(args.host.resolve()), "mobile", "--scene-live", "--release-live="+name],
                                     input=key.encode("ascii"), stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                     timeout=260, env=env, cwd=driver.parent.parent)
                safe_log = run.stdout.replace(key.encode("ascii"), b"[redacted]")
                (dest/"run.log").write_bytes(safe_log)
                if run.returncode:
                    print(safe_log.decode("utf-8","replace")[-950:], flush=True)
                    raise RuntimeError(f"{name} {version} failed; inspect {dest}")
                result = json.loads((dest/"mobile-result.json").read_text(encoding="utf8"))
                completed.append({"case":name,"pair":pair,"version":version,"relative":dest.name,"calls":len(result["requests"])})
                (args.out/"runs.json").write_text(json.dumps(completed,ensure_ascii=False,indent=2),encoding="utf8")
                print(f"Finished {name} {version}, {len(result['requests'])} provider calls",flush=True)
if __name__ == "__main__":
    main()
