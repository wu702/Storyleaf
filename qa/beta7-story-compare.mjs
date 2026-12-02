// Use the same fictional inputs and public module entry points for both versions.
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const [base,target]=process.argv.slice(2);
if (!base || !target) throw Error('Pass the beta.6 checkout and the candidate checkout.');
async function replay(root) {
    const load=file=>import(pathToFileURL(path.resolve(root,'src',file+'.js')));
    const [{writingFrame,candidateContext},{batchPov},{storyStore},{spokenInput,literalSpeech},{validateNotes}]=await Promise.all(
        ['context','candidates','store','attribution','memory'].map(load));
    const player='Mira',actor='Orr';
    const row=(name,text,index)=>({index,name,user:name===player,text});
    const turn=[row(player,'I lift the lens.',0)];
    const score={};
    const frame=()=>writingFrame(turn,player,actor,'{{user}}: She lifts the lens.');
    score.waitsForReply=frame().pov==='unknown';
    turn.push(row(actor,'"Ready."',1));
    score.detectsRealPlayerNarration=frame().pov==='first';
    turn[0]=row(player,'"Ready."',0);
    score.dialogueOnlyIsUndetermined=frame().pov==='unknown';
    turn[0]={...row(player,'She lifts the lens.',0),generated:true,narration:'third'};
    score.excludesModelStyle=frame().pov==='unknown';
    score.negatedBatchDirective=batchPov('不要用第三人称','first',player,actor)==='first';
    score.otherWriterDirective=batchPov('改用第三人称写Orr','first',player,actor)==='first';
    score.playerOverride=batchPov('给候选改用第二人称','first',player,actor)==='second';

    const spoken='Nell whispered to Mira, "The fourth lens is cracked."';
    const privateRow=row(actor,spoken,2);
    score.namedSpeakerDiffersFromAuthor=literalSpeech([privateRow]).some(n=>n.speaker==='Nell' && n.target===player);
    score.absentWitnessBlocked=!spokenInput(spoken,actor,'Zed').includes('fourth lens');

    const fields={persona:'Mira is a mapmaker.\n职业：制镜师\n作者定案：工坊由玩家命名'};
    const chat={name1:player,name2:actor,chatMetadata:{},getCurrentChatId:()=>'fixture',
        chat:[{name:actor,mes:'"Welcome."',extra:{}}],getCharacterCardFields:()=>fields,
        maxContext:16000,getTokenCountAsync:async t=>Math.ceil(Buffer.byteLength(t)/2)};
    const store=storyStore(()=>chat);store.begin();
    const packet=await candidateContext(chat,store.snapshot(),false);
    score.prosePersonaAvailable=packet.persona.includes('Mira is a mapmaker');
    score.labelledPersonaAvailable=packet.persona.includes('制镜师');
    score.authoredConstraintAvailable=packet.persona.includes('工坊由玩家命名');
    const prior={id:'before',kind:'喜好',mode:'state',matter:'route',condition:'',subject:actor,target:'',source:'a',sourceRevision:'1'};
    const s={...row(actor,'I avoid the high route from now on.',4),id:'b',rev:'2'};
    const baseNote={source:s.id,kind:'禁忌',mode:'state',subject:actor,speaker:actor,known:[actor],quote:s.text,value:s.text,
        knowledge:'直接见闻',basis:'明示',matter:'route',dependsOn:[],revises:prior.id};
    try {score.crossKindRevision=validateNotes({notes:[baseNote]},[s],[prior])[0].revises===prior.id;}
    catch {score.crossKindRevision=false;}
    const once={...s,text:'I take the high route just this once.'};
    try {validateNotes({notes:[{...baseNote,quote:once.text,revises:'',kind:'喜好'}]},[once]);score.oneOffHeldAsEvent=false;}
    catch {score.oneOffHeldAsEvent=true;}
    const {version}=JSON.parse(await readFile(path.resolve(root,'manifest.json'),'utf8'));
    return {version,passed:Object.values(score).filter(Boolean).length,total:Object.keys(score).length,checks:score};
}
const before=await replay(base),after=await replay(target);
console.log(JSON.stringify({kind:'offline matched cases; no model or host traffic',before,after},null,2));
assert.equal(after.passed,after.total);
