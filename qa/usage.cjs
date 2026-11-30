// Count every captured request and its actual fixture reply, offline.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const dir=path.resolve(process.argv[2]);
const {get_encoding}=require(path.join(dir,'desktop/node_modules/tiktoken'));
const enc=get_encoding('o200k_base');
const count=s=>enc.encode(s).length;
function input(payload) {
    assert.ok(!payload.tools && !payload.response_format && !payload.functions,'extend accounting for tools/schema');
    let text=0,wrapped=3;
    for (const m of payload.messages) {
        assert.ok(Object.keys(m).every(k=>['role','name','content'].includes(k)));
        assert.equal(typeof m.content,'string');
        text+=count(m.content);
        wrapped+=3+count(m.role)+count(m.content)+(m.name?1+count(m.name):0);
    }
    return {content:text,input:wrapped};
}
const out={encoding:'o200k_base',chatEstimate:'3 start/end + 3 per message + role, content, optional name (+1)',hosts:{}};
for(const mode of ['desktop','mobile','native']){
    const r=JSON.parse(fs.readFileSync(path.join(dir,mode+'-result.json')));
    assert.ok(!r.failure);assert.equal(r.long.length,3);assert.deepEqual(r.errors,[]);assert.deepEqual(r.externalBlocked,[]);
    const records=r.requests.map(({stage,kind,payload,output},i)=>({i:i+1,stage,kind,...input(payload),output:count(output)}));
    const actions=r.long.map(sample=>{
        const rows=records.filter(x=>x.stage===sample.stage);
        assert.deepEqual(rows.map(x=>x.kind),['候选','审卡','正文','记事','核证']);
        const sum=k=>rows.reduce((n,x)=>n+x[k],0);
        return {...sample,content:sum('content'),input:sum('input'),output:sum('output'),rows};
    });
    out.hosts[mode]={identity:r.identity,backendIdentity:r.backendIdentity,activationMs:r.activationMs,actions,records};
}
enc.free();
fs.writeFileSync(path.join(dir,'token-usage.json'),JSON.stringify(out,null,2));
for(const [host,h] of Object.entries(out.hosts))console.log(host,h.actions.map(a=>[a.msToRequest,a.wholeActionMs,a.input,a.output]));


