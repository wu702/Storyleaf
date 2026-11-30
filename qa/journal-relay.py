"""Read a DeepSeek key from stdin and run one real, non-streaming isolated session."""
import json
import re
import secrets
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

root=Path.cwd()
social=sys.argv[1:]==['--social']
driver=Path(__file__).with_name('character-live.mjs' if social or sys.argv[1:]==['--character'] else 'journal-live.mjs')
token=sys.stdin.readline().strip()
if not re.fullmatch(r'sk-[A-Za-z0-9_-]+',token):
    raise SystemExit('Missing provider key on stdin')
endpoint='https://api.deepseek.com/chat/completions'
nonce=secrets.token_hex(16)
records=[]
out=root/'provider.json'
if out.exists():raise SystemExit('Existing result, choose a fresh run directory')
def save():
    tmp=out.with_suffix('.tmp')
    tmp.write_text(json.dumps(records,ensure_ascii=False,indent=2),encoding='utf8')
    tmp.replace(out)
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args):return None
class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def do_POST(self):
        if self.path!='/'+nonce+'/v1/chat/completions' or len(records)>=64:
            self.send_error(403);return
        size=int(self.headers.get('Content-Length','0'))
        if not 0<size<150000:self.send_error(400);return
        data=self.rfile.read(size)
        q=json.loads(data)
        if not isinstance(q.get('messages'),list) or re.search(r'sk-[A-Za-z0-9_-]{20,}', data.decode('utf8')):
            self.send_error(400);return
        if q.get('model')!='deepseek-flash' or q.get('stream') or not 0<q.get('max_tokens',0)<=4096:
            self.send_error(400);return
        kind=next((k for k in ('记事','核证','候选','审卡') if any('【叙笺·'+k+'】' in m['content'] for m in q['messages'])),'正文')
        n=len(records)+1
        rec={'stage':(root/'stage.txt').read_text(encoding='utf8'),'n':n,'kind':kind,'request':q}
        records.append(rec);save()
        rec['transport']='live'
        t=time.monotonic()
        try:
            req=urllib.request.Request(endpoint,data=data,headers={'Content-Type':'application/json','Authorization':'Bearer '+token})
            with urllib.request.build_opener(urllib.request.ProxyHandler({}),NoRedirect()).open(req,timeout=100) as r:
                status=r.status;body=r.read().replace(token.encode(),b'[redacted]')
            answer=json.loads(body)
            rec.update(http=status,response=answer,elapsedSeconds=round(time.monotonic()-t,2))
            print(n,kind,status,answer.get('model'),answer.get('usage',{}).get('total_tokens'),flush=True)
        except urllib.error.HTTPError as e:
            status=e.code
            try:
                raw_error=e.read().replace(token.encode(),b'[redacted]').decode('utf8',errors='replace')
                error_response=json.loads(raw_error)
                code=error_response.get('error',{}).get('code','') if isinstance(error_response,dict) else ''
            except (ValueError,TypeError):error_response=raw_error;code=''
            rec.update(http=status,errorCode=str(code)[:60],response=error_response,elapsedSeconds=round(time.monotonic()-t,2));body=json.dumps({'error':{'message':'Provider HTTP '+str(status)}}).encode()
            print(n,kind,status,rec['errorCode'],flush=True)
        except Exception as e:
            status=502;rec.update(http=status,error=type(e).__name__)
            body=b'{"error":{"message":"Provider transport failed"}}'
        save()
        self.send_response(status);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
threading.Thread(target=server.serve_forever,daemon=True).start()
try:
    code=subprocess.run(['node',str(driver),f'http://127.0.0.1:{server.server_port}/{nonce}/v1',*(['--social'] if social else [])],cwd=root,stdin=subprocess.DEVNULL).returncode
finally:
    server.shutdown();server.server_close()
sys.exit(code)
