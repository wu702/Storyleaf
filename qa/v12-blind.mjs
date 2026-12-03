// Paid opt-in blind check of fictional drafts. Stdin contains the key, then a JSON list of texts.
import {readFileSync} from 'node:fs';
import {saveTaskApi,taskApiConnection,requestCustomCompletion} from '../src/custom-api.js';
import {parseModelReply} from '../src/model.js';
const input=readFileSync(0,'utf8'),cut=input.indexOf('\n');
const samples=JSON.parse(input.slice(cut+1));
const c={extensionSettings:{}};
saveTaskApi(c,{mode:'custom',url:'https://api.deepseek.com',model:'deepseek-flash',key:input.slice(0,cut).trim()});
const messages=[{role:'system',content:'请盲评独立的虚构故事片段。逐条根据已有场景与草稿正文选择一个最符合的标签：顺势、意外转折、新人物、成人亲密。意外转折需有当场违背原先预期的事件或发现，只改调查路线属顺势。新人物需对新的参与者发起互动。成人亲密需清楚表达成年人的亲密意图。只返回 {"rows":[{"id":1,"label":"标签","why":"一句简短理由"}]}。'},
    {role:'user',content:JSON.stringify(samples)}];
const reply=await requestCustomCompletion(c,taskApiConnection(c),messages,950,AbortSignal.timeout(60000));
console.log(JSON.stringify({usage:reply.usage,...parseModelReply(c,reply)}));
