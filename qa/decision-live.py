"""Replay the six fictional host prompts with an identical model and sampling parameters."""
import argparse
import concurrent.futures
import datetime
import getpass
import hashlib
import json
import pathlib
import sys
import time
import urllib.error
import urllib.request

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input",type=pathlib.Path)
    parser.add_argument("output",type=pathlib.Path)
    parser.add_argument("--repeat",type=int,choices=(1,2,3),default=2)
    parser.add_argument("--model",choices=("deepseek-flash","deepseek-v4-pro"),default="deepseek-flash")
    parser.add_argument("--suite",choices=("decision","voice","mood","life","circle","inquiry"),default="decision")
    args=parser.parse_args()
    voice=args.suite=="voice"
    rows=json.loads(args.input.read_text(encoding="utf-8"))["voiceSamples" if voice else "decisionSamples"]
    ids=["second","named","pronoun","omit","languages"] if voice else ["keep","send","cover","attest","rumor","witness"]
    if args.suite=="mood": ids=["celebrate","mourn"]
    if args.suite=="inquiry": ids=["informed","unrelated","volunteer"]
    if args.suite=="circle": ids=["sealed","partial","permitted"]
    if args.suite=="life": ids=["errand","delivered","music","drawing"]
    marker="灯塔语式验收" if voice else "枫浦装裱铺验收"
    if [r["id"] for r in rows]!=ids:raise SystemExit("Expected all fictional cases in order")
    if args.output.exists():raise SystemExit("Choose a fresh results path")
    for row in rows:
        materials=json.dumps(row["messages"],ensure_ascii=False)
        if marker not in materials or row["scene"] not in materials or len(materials)>40000:
            raise SystemExit("Fictional case check failed")
    key=getpass.getpass("DeepSeek key: ") if sys.stdin.isatty() else sys.stdin.readline().strip()
    def generate(job):
        row,iteration=job
        start=time.monotonic()
        req=urllib.request.Request("https://api.deepseek.com/chat/completions",headers={
            "Authorization":"Bearer "+key,"Content-Type":"application/json"},data=json.dumps({
            "model":args.model,"messages":row["messages"],"temperature":0.55,"max_tokens":430,
            "stream":False,"thinking":{"type":"disabled"}}).encode("utf-8"))
        client=urllib.request.build_opener(NoRedirect())
        try:
            with client.open(req,timeout=90) as response: value=json.load(response)
        except urllib.error.HTTPError as exc:raise RuntimeError("HTTP "+str(exc.code)) from None
        reply=value["choices"][0]
        wire=json.dumps(row["messages"],ensure_ascii=False,separators=(",",":")).encode("utf-8")
        return {"id":row["id"],"repeat":iteration,"messagesSHA256":hashlib.sha256(wire).hexdigest(),"model":value.get("model"),"usage":value.get("usage"),
                "seconds":round(time.monotonic()-start,2),"finish":reply.get("finish_reason"),
                "text":reply["message"]["content"]}
    jobs=[(row,i+1) for i in range(args.repeat) for row in rows]
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        results=list(pool.map(generate,jobs))
    args.output.write_text(json.dumps({"utc":datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "temperature":0.55,"max_tokens":430,"results":results},ensure_ascii=False,indent=2),encoding="utf-8")
    print("Completed",len(results),"fictional prose samples")
if __name__=="__main__": main()
