"""Start the isolated local SillyTavern using new fictional data. Tear down that server on completion."""
import argparse
import json
import hashlib
import os
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
import time
import urllib.request

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--host",type=Path,required=True);p.add_argument("--source",type=Path,default=Path(__file__).resolve().parents[1])
    p.add_argument("--out",type=Path,required=True);p.add_argument("--checks",nargs="+",choices=["zh","en","mixed","books","reference","map-ui","door-zh-resident","door-zh-guest","door-en-resident","door-en-guest","door-mixed-resident","door-mixed-guest"],default=["zh","books","reference"])
    p.add_argument("--fixture",type=Path,help="DesktopFerry.png from the original isolated host reproduction bundle")
    args=p.parse_args();hosts=args.host.resolve();desk=hosts/"desktop";src=args.source.resolve();dest=args.out.resolve()
    fixture=args.fixture or hosts/"DesktopFerry.png"
    if not (desk/"server.js").is_file() or hashlib.sha256(fixture.read_bytes()).hexdigest()!="362d88f4291ad43eeadea21fb49156f0bdf59ab9e4fca66d40c998448d5dddf6":raise ValueError("Expected isolated desktop host and its verified fictional fixture")
    dest.mkdir(parents=True,exist_ok=False)
    with socket.socket() as reserved:
        reserved.bind(("127.0.0.1",0));port=reserved.getsockname()[1]
    temp=Path(tempfile.mkdtemp(prefix="storyleaf-v14-desktop-")).resolve()
    results={};failed=False;proc=None
    try:
        data=temp/"data";user=data/"default-user";(user/"characters").mkdir(parents=True)
        shutil.copyfile(fixture,user/"characters/DesktopFerry.png")
        settings=json.loads((desk/"default/content/settings.json").read_text(encoding="utf-8-sig"))
        settings.update(firstRun=False,main_api="openai");settings["power_user"]["auto_load_chat"]=False
        settings["oai_settings"].update(chat_completion_source="custom",custom_url="http://127.0.0.1:1/v1",custom_model="fictional-only",stream_openai=False)
        (user/"settings.json").write_text(json.dumps(settings,ensure_ascii=False),encoding="utf8")
        config=temp/"config.yaml";shutil.copyfile(desk/"config.yaml",config)
        with (dest/"server.log").open("w",encoding="utf8") as log:
            proc=subprocess.Popen(["node","server.js","--configPath",str(config),"--dataRoot",str(data),"--port",str(port),"--listen=false","--browserLaunchEnabled=false"],cwd=desk,stdout=log,stderr=subprocess.STDOUT)
            for _ in range(150):
                if proc.poll() is not None: raise RuntimeError("Desktop server exited")
                try:
                    with urllib.request.urlopen(f"http://127.0.0.1:{port}/",timeout=1) as reply:
                        if reply.status==200:break
                except OSError:pass
                time.sleep(.25)
            else:raise RuntimeError("Desktop server did not become ready")
            for check in args.checks:
                out=dest/check;out.mkdir()
                env=dict(os.environ,STORYLEAF_QA_EXTENSION=str(src),STORYLEAF_QA_OUTPUT=str(out),STORYLEAF_QA_DESKTOP_PORT=str(port))
                driver=src/"qa/host-tests.cjs"
                flags=["--v14-worldbooks"] if check=="books" else ["--v13-map-reference-fence"] if check=="reference" else ["--scene-live","--release-live=v14-"+check,"--v14-replay"]
                if check.startswith("door-"):flags=["--scene-live","--release-live=nearby-"+check[5:],"--v14-replay"]
                if check=="map-ui":flags=["--nearby-map-panel"]
                run=subprocess.run(["node",str(driver),str(hosts),"desktop",*flags],env=env,capture_output=True,timeout=240)
                results[check]=run.returncode;failed|=bool(run.returncode);print(check,run.returncode,flush=True)
    finally:
        if proc and proc.poll() is None:
            proc.terminate()
            try:proc.wait(timeout=12)
            except subprocess.TimeoutExpired:proc.kill();proc.wait(timeout=5)
        assert temp.parent==Path(tempfile.gettempdir()).resolve() and temp.name.startswith("storyleaf-v14-desktop-")
        if temp.is_dir():shutil.rmtree(temp)
        with socket.socket() as probe:stopped=probe.connect_ex(("127.0.0.1",port))!=0
        (dest/"desktop-run.json").write_text(json.dumps({"host":"SillyTavern","version":json.loads((desk/"package.json").read_bytes())["version"],"port":port,"stopped":stopped,"checks":results,"fictionalDataRemoved":not temp.exists()},indent=2),encoding="utf8")
    raise SystemExit(1 if failed else 0)
if __name__=="__main__":
    main()
