// Paid opt-in check. Run with the authorized key on stdin, using only a fictional prompt.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {saveTaskApi,taskApiConnection,requestCustomCompletion} from '../src/custom-api.js';
import {parseModelReply} from '../src/model.js';
const key=readFileSync(0,'utf8').trim();
const c={extensionSettings:{}};
saveTaskApi(c,{mode:'custom',url:'https://api.deepseek.com',model:'deepseek-flash',key});
assert.ok(!JSON.stringify(c.extensionSettings).includes(key));
const messages=[{role:'system',content:'只返回 JSON 对象，包含 place 字段。'},
    {role:'user',content:'虚构验收。俞书走过桥，来到茶馆。俞书现在在哪里？'}];
const start=performance.now();
const reply=await requestCustomCompletion(c,taskApiConnection(c),messages,320,AbortSignal.timeout(60000));
const result=parseModelReply(c,reply);
assert.match(result.place,/茶馆/);
console.log(JSON.stringify({requestedModel:'deepseek-flash',transport:'Storyleaf custom HTTPS',elapsedMs:performance.now()-start,
    output:result,usage:reply.usage,secretInSettings:false}));
