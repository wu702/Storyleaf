// Compare both prod prompt builders on identical public, synthetic scene evidence.
// No provider connection: capture the first draft and review before replying.
import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const [baseline,current,transcripts,out]=process.argv.slice(2);
if (!out) throw Error('Usage: node qa/beta6-drafts-bench.mjs <baseline> <current> <recorded-fictional-runs> <output.json>');
const modules=await Promise.all([baseline,current].map(p=>import(pathToFileURL(path.resolve(p,'src/candidates.js')))));
const names=['release-key-closure','release-ferry','release-doctor','release-xuanhuan','release-fantasy','release-mystery','release-horror'];
const samples=[];
function note(n) {
    return {...n,quote:n.utterance||n.fragment||n.fact,whole:!!n.utterance,statement:n.fact,
        historical:n.status==='仅当时',mode:n.item||n.phase?'state':'event'};
}
for(const name of names) {
    const log=JSON.parse(await readFile(path.join(transcripts,name+'.json'),'utf8'));
    const req=log.requests.filter(r=>r.kind==='候选').find(r=>r.messages.some(m=>m.content.includes('"latestExchange"')));
    assert.ok(req,name);
    const data=JSON.parse(req.messages.find(m=>m.content.trim().startsWith('{') && m.content.includes('"latestExchange"')).content);
    const context={...data,current:data.current.map(note),latestExchange:data.latestExchange.map(note)};
    for(const key of ['actionPlans','perspective','sceneLimits','previousOptions','repair','categoryGoal']) delete context[key];
    const language=req.messages.map(m=>m.content).join('\n').split('\n').find(l=>l.startsWith('旁白和候选标题沿用'));
    const settings={category:'context',pov:'follow',language,direction:data.request,writing:{count:'3'}};
    const generated=JSON.parse(req.output);
    assert.ok(generated.cards?.length,name);
    const sizes=[];
    for(const {candidates} of modules) {
        const seen={};
        const end=Error('recorded both stages');
        await candidates(async(system,data)=>{
            const phase=data.cards?'review':'draft';
            seen[phase]={systemChars:[...system].length,materialBytes:Buffer.byteLength(JSON.stringify(data)),
                totalBytes:Buffer.byteLength(system)+Buffer.byteLength(JSON.stringify(data))};
            if (phase==='review') throw end;
            return structuredClone(generated);
        },context,settings,()=>{}).catch(e=>{if(e!==end) throw e;});
        assert.ok(seen.draft && seen.review);
        sizes.push(seen);
    }
    samples.push({scene:name,baseline:sizes[0],beta6:sizes[1]});
}
function totals(version) {
    return Object.fromEntries(['draft','review'].map(stage=>[stage,samples.reduce((sum,s)=>sum+s[version][stage].totalBytes,0)]));
}
const output={measure:'UTF-8 bytes of Storyleaf task text plus JSON before native preset assembly; fixed floor evidence and recorded initial drafts; offline, not billed tokens or latency',
    scenes:samples.length,baseline:totals('baseline'),beta6:totals('beta6'),samples};
await writeFile(out,JSON.stringify(output,null,2)+'\n');
console.log(JSON.stringify({scenes:output.scenes,baseline:output.baseline,beta6:output.beta6}));
