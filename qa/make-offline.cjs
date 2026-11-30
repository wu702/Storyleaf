const fs=require('node:fs'),path=require('node:path');
const [src,old,host,dir]=process.argv.slice(2).map(p=>path.resolve(p));
const webpack=require(path.join(host,'desktop/node_modules/webpack'));
async function bundle(name,root){
    const base=path.join(dir,'offline-'+name);
    fs.mkdirSync(path.join(base,'qa'),{recursive:true});
    fs.cpSync(path.join(root,'src'),path.join(base,'src'),{recursive:true});
    for(const f of ['fixture.mjs','mobile-cost.mjs'])fs.copyFileSync(path.join(src,'qa',f),path.join(base,'qa',f));
    await new Promise((resolve,reject)=>webpack({context:base,entry:'./qa/mobile-cost.mjs',mode:'production',devtool:false,
        output:{path:base,filename:'bench.js',library:{name,type:'window'}},optimization:{minimize:false}},
        (e,s)=>e||s.hasErrors()?reject(e||Error(s.toString({all:false,errors:true}))):resolve()));
    return fs.readFileSync(path.join(base,'bench.js'),'utf8').replaceAll('</script','<\\/script');
}
(async()=>{
 const before=await bundle('previous',old),after=await bundle('current',src);
 const html=`<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>叙笺 · 离线真机验收</title><style>*{box-sizing:border-box}body{background:#191e24;color:#f4f0e9;font:16px/1.5 system-ui;margin:0;padding:16px;max-width:640px}h1{font:600 1.45rem/1.5 serif;margin:.1em 0}p{color:#bfcacd;margin:.5em 0}table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}td,th{padding:.35em;text-align:left;border-bottom:1px solid #465059}#status{color:#a9d9cc}small{overflow-wrap:anywhere}</style></head><body><h1>叙笺 · 离线真机验收</h1><p>每版分别测试 10,001 楼、5,000 条记事。每项预热 4 次，再采 20 次。单位为毫秒。</p><p id="status">正在准备</p><main></main><small></small><script>${before}</script><script>${after}</script><script>
 const statusEl=document.querySelector('#status'); const storeResults=[];
 if(!crypto.randomUUID) Object.defineProperty(crypto,'randomUUID',{value:()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('')});
 async function run(){for(const personal of [false,true]){const section=document.createElement('section');document.querySelector('main').append(section);
 const caption=personal?'人物密集':'站务物品';section.innerHTML='<h2>'+caption+'</h2><table><thead><tr><th>版本</th><th>冷建</th><th>新轮 P95</th><th>档案 P95</th></tr></thead><tbody></tbody></table>';
 for(const [version,mod] of [['0.4.1',previous],['0.5 RC1',current]]){statusEl.textContent='测量 '+version+' · '+caption;await new Promise(r=>setTimeout(r,100));const value=await mod.measure(personal);storeResults.push({version,...value});const row=section.querySelector('tbody').insertRow();for(const t of [version,value.coldMs.toFixed(1),value.fresh.p95Ms.toFixed(1),value.journal.p95Ms.toFixed(1)]) row.insertCell().textContent=t;}}statusEl.textContent='四组测量已完成';document.querySelector('small').textContent=navigator.userAgent+' · '+innerWidth+' × '+innerHeight; }
 run().catch(e=>{statusEl.textContent='测量未完成：'+e.message;});
 </script></body></html>`;
 fs.writeFileSync(path.join(dir,'Storyleaf-0.5-RC1-Offline-20261130.html'),html);
})().catch(e=>{console.error(e.message);process.exitCode=1});

