"""Opt-in live QA transport: read a key from stdin, accept only marked fictional prompts."""
import json
import secrets
import sys
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

destination = Path(sys.argv[1])
from getpass import getpass
key = getpass('DeepSeek key: ') if sys.stdin.isatty() else sys.stdin.readline().strip()
if not key.startswith("sk-"):
    raise SystemExit("Missing key")
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None
client = urllib.request.build_opener(NoRedirect())
def api(path, data=None):
    request = urllib.request.Request("https://api.deepseek.com"+path, data=None if data is None else json.dumps(data).encode(),
                                     headers={"Authorization":"Bearer "+key,"Content-Type":"application/json"})
    with client.open(request, timeout=90) as res:
        return json.load(res)
models = [m["id"] for m in api("/models")["data"]]
model = next(m for m in ("deepseek-v4-flash","deepseek-flash","deepseek-chat","deepseek-v4-pro") if m in models)
route = "/"+secrets.token_urlsafe(24)
count = 0
class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass
    def do_POST(self):
        global count
        if self.path != route or count >= 50:
            self.send_error(403)
            return
        try:
            length=int(self.headers.get("Content-Length",0))
            if not 0<length<200000: raise ValueError()
            dto=json.loads(self.rfile.read(length))
            text=json.dumps(dto["messages"],ensure_ascii=False)
            if "白砾灯塔验收" not in text or not any(k in text for k in ("【叙笺·候选】","【叙笺·审卡】")): raise ValueError()
            count+=1
            payload={"model":model,"messages":dto["messages"],"max_tokens":min(2400,dto["max_tokens"]),"stream":False}
            for key_name,limit in (("temperature",2),("top_p",1)):
                value=dto.get(key_name)
                if isinstance(value,(float,int)) and 0<=value<=limit: payload[key_name]=value
            if "flash" in model or "v4" in model: payload["thinking"]={"type":"disabled"}
            value=api("/chat/completions",payload)
            value={"choices":[{"message":{"role":"assistant","content":value["choices"][0]["message"]["content"]}}],"model":value.get("model",model),"usage":value.get("usage",{}),"sampling":{k:payload[k] for k in ("temperature","top_p","max_tokens") if k in payload}}
            raw=json.dumps(value,ensure_ascii=False).encode()
            self.send_response(200)
            self.send_header("Content-Length",str(len(raw)));self.end_headers();self.wfile.write(raw)
        except urllib.error.HTTPError as exc:
            self.send_error(exc.code)
        except Exception:
            self.send_error(502)
server=HTTPServer(("127.0.0.1",0),Handler)
destination.write_text("http://127.0.0.1:"+str(server.server_port)+route,encoding="utf8")
print("Fictional test provider ready:",model,flush=True)
server.serve_forever()