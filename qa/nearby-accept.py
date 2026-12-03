"""Replay synthetic v1.2 scenarios in the normal host. A real secret enters getpass only."""
import argparse
import getpass
import json
import os
from pathlib import Path
import re
import subprocess

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--host",type=Path,required=True);p.add_argument("--out",type=Path,required=True)
    p.add_argument("--source",type=Path,default=Path(__file__).resolve().parents[1])
    p.add_argument("--case",action="append",choices=["zh-resident","zh-guest","en-resident","en-guest","mixed-resident","mixed-guest"])
    p.add_argument("--desktop-port",type=int);p.add_argument("--phone-port",type=int)
    p.add_argument("--live",action="store_true")
    a=p.parse_args()
    if a.desktop_port and a.phone_port: p.error("Choose one host per run.")
    if a.live and a.desktop_port: p.error("Live key relay is configured for the isolated Android frontend.")
    key=getpass.getpass("Official DeepSeek credential (hidden): ").strip() if a.live else ""
    if a.live and not re.fullmatch(r"sk-[\w-]{20,}",key): raise ValueError("Missing DeepSeek credential")
    driver=Path(__file__).with_name("host-tests.cjs").resolve()
    a.out.mkdir(parents=True,exist_ok=False)
    passed=True
    for case in a.case or ["zh-resident","zh-guest","en-resident","en-guest","mixed-resident","mixed-guest"]:
        dest=a.out/case;dest.mkdir()
        mode="desktop" if a.desktop_port else "mobile"
        env=dict(os.environ,STORYLEAF_QA_EXTENSION=str(a.source.resolve()),STORYLEAF_QA_OUTPUT=str(dest.resolve()))
        if a.phone_port: env["STORYLEAF_QA_DEVICE_CDP"]=f"http://127.0.0.1:{a.phone_port}"
        if a.desktop_port: env["STORYLEAF_QA_DESKTOP_PORT"]=str(a.desktop_port)
        command=["node",*(["--use-system-ca"] if a.live else []),str(driver),str(a.host.resolve()),mode,"--scene-live","--release-live=nearby-"+case]
        if not a.live:command.append("--v14-replay")
        print("Running",case,mode,"official model" if a.live else "isolated fixture",flush=True)
        try:
            run=subprocess.run(command,input=key.encode("ascii"),stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=350,env=env)
        except subprocess.TimeoutExpired:
            print(case,"host timeout");passed=False;continue
        # Diagnostics (including all fictional input/output) are in the result JSON.
        # Neither exception traces from the key relay nor the credential are logged.
        record=dest/(mode+"-result.json")
        if not record.exists():print(case,"no host result");passed=False;continue
        result=json.loads(record.read_bytes())
        if key and key.encode() in record.read_bytes():
            record.unlink()
            raise RuntimeError("Credential found in provider receipts; result discarded")
        passed=passed and run.returncode==0
        print(case,"finished",run.returncode,"calls",len(result["requests"]),flush=True)
    raise SystemExit(0 if passed else 1)
if __name__=="__main__":
    main()
