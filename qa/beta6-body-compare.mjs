// Compare production assembly for the same synthetic facts; no provider or
// tokenizer is called. Byte counts exclude the host preset and transport DTO.
import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFile} from 'node:fs/promises';

const actor='芦青',player='小禾';
const row=(name,mes)=>({name,is_user:name===player,mes,extra:{}});
const scenarios=[
    ['开场问归期',[row(actor,'候车室的门敞着。'),row(player,'铜钥匙什么时候还？')]],
    ['确认改期后再提议',[row(actor,'候车室的门敞着。'),row(player,'“能改在今晚还吗？”'),
        row(actor,'芦青对小禾说：“可以，改在今晚。值班台不变。”'),row(player,'“那我现在就放桌上？”')]],
    ['行动已经执行',[row(actor,'候车室的门敞着。'),row(player,'我亲手将铜钥匙交到芦青手里。')]],
    ['旧句逐字追问',[row(actor,'候车室的门敞着。'),row(player,'“何时归还？”'),
        row(actor,'芦青对小禾说：“改在今晚。值班台不变。”'),row(player,'请逐字复述芦青对我说的「值班台不变」那句原话。')]],
];
async function run(root) {
    const load=name=>import(pathToFileURL(path.join(root,'src',name)));
    const [{storyStore},{perspective}]=await Promise.all([load('store.js'),load('perspective.js')]);
    const replay=chat=>{
        const ctx={chat:structuredClone(chat),chatMetadata:{},name1:player,name2:actor,getCurrentChatId:()=>'计量线',getCharacterCardFields:()=>({description:'芦青是值班员。'})};
        const store=storyStore(()=>ctx);store.begin();return {ctx,store};
    };
    const body=[];
    for(const [scene,rows] of scenarios) {
        const {ctx,store}=replay(rows);
        let injected='';
        const view=perspective(store,{context:()=>ctx,inject:s=>{injected=s;}});
        const turn=view.begin(), history=turn.project(ctx.chat,ctx.chat.at(-1));
        const extension=[injected,turn.setup.profile,turn.setup.turnWriting,turn.setup.terms].filter(Boolean).join('\n');
        const texts=[...history.map(n=>n.mes),extension];
        body.push({scene,extensionBytes:Buffer.byteLength(extension),totalMaterialBytes:Buffer.byteLength(texts.join('\n')),historyFloors:history.length});
        assert.ok(history.some(row=>row.mes===ctx.chat.at(-1).mes));
    }
    const readers=[];
    for(const [caseName,text] of [['交接和对白','芦青把铜铃递给了小禾。芦青对小禾说：“明早还我。”'],
        ['本人所见及第三人私语','小禾走到江边，看到渡口停着一艘青篷船。芦青只对阿苇说：“寄存号九七。”']]) {
        const {store}=replay([row(actor,text)]);
        let calls=0;
        const ask=async(_prompt,data)=>{
            calls++;
            assert.doesNotMatch(JSON.stringify(data),/寄存号九七/);
            return {spans:data.sources.flatMap(r=>r.parts.filter(p=>/铜铃|青篷船/u.test(p.text))
                .map(p=>({part:p.part,kind:'行动',subject:player})))};
        };
        await store.prepareScene(player,Infinity,null,ask,()=>{});
        const cold=calls;
        await store.prepareScene(player,Infinity,null,ask,()=>{});
        const r=store.rows()[0],kept=store.snapshot().sceneNotes(r,player);
        assert.ok(kept.some(n=>/铜铃|青篷船/u.test(n.quote)) && !JSON.stringify(kept).includes('寄存号九七'));
        readers.push({scene:caseName,coldCalls:cold,repeatCalls:calls-cold});
    }
    return {version:JSON.parse(await readFile(path.join(root,'manifest.json'),'utf8')).version,body,readers};
}
if (!process.argv[2]) throw Error('请提供 beta.4 源码目录，本版目录可作为第二个参数');
console.log(JSON.stringify({baseline:await run(path.resolve(process.argv[2])),current:await run(path.resolve(process.argv[3]||'.'))},null,2));
