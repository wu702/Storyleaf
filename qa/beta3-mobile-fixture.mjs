import {drawer} from '../src/ui.js';
import {connect} from '../src/controller.js';
import {NS,newSession} from '../src/state.js';

const ctx={chatMetadata:{[NS]:newSession()},extensionSettings:{[NS]:{count:'3'}},name1:'小禾',name2:'芦青',
    getCurrentChatId:()=>'fictional-mobile-ferry',getCharacterCardFields:()=>({}),saveSettingsDebounced(){},
    chat:[{name:'芦青',is_user:false,mes:'渡口停着一艘青篷船。'}]};
const input=document.querySelector('#send_textarea'), events=new Map(), queued=[],requests=[];
const ui=drawer(document.querySelector('#send_form'));
function renderChat() {
    const rows=ctx.chat.map(m=>{
        const p=document.createElement('p'),b=document.createElement('strong');
        b.textContent=m.name;p.append(b,document.createTextNode(m.mes));return p;
    });
    document.querySelector('#chat').replaceChildren(...rows);
}
function addTurn(text,user=false) {
    const row={name:user?ctx.name1:ctx.name2,is_user:user,mes:text};
    ctx.chat.push(row);events.get(user?'MESSAGE_SENT':'MESSAGE_RECEIVED')?.(ctx.chat.length-1);renderChat();
}
const receipt={prompt_tokens:739,completion_tokens:155};
const host={context:()=>ctx,on:(key,fn)=>events.set(key,fn),save:async()=>{},inject(){},dispose(){},
    async ask(system,data,budget,onUsage) {
        onUsage?.(receipt);
        if (system.startsWith('【叙笺·现场】')) return {spans:data.sources.flatMap(x=>x.parts.map(p=>({part:p.part,kind:'行动',subject:'现场'})))};
        if (/审|核/.test(system.split('】')[0])) return {keep:[]};
        return {notes:[]};
    },
    startCandidateBatch(onRequest) {
        let cancelled=false,unblock;
        return {cancel(){cancelled=true;unblock?.();},dispose(){},async ask(system,data,budget,guard) {
            const phase=data.cards?'审卡':data.repair?'补写':'起草';
            const finish=onRequest(phase,data,[{role:'system',content:system},{role:'user',content:JSON.stringify(data)}]);
            let usage;
            try {
                requests.push({phase,missing:data.repair?.missing,material:data});
                if(data.cards) {usage=receipt;return {decisions:data.cards.map(c=>({id:c.id,verdict:'保留',basis:'新选择',quote:c.body,action:c.title,effect:c.body,sameAs:''}))};}
                const reply=await new Promise(resolve=>{unblock=()=>resolve({cancel:true});queued.push(resolve);});
                if(cancelled || reply.cancel) throw Error('取消');
                guard();if(reply.error) throw Error(reply.error);usage=receipt;return {cards:reply.cards};
            } finally {finish(usage);}
        }};
    },
    async sendStory() {const text=input.value;events.get('GENERATION_STARTED')('normal',{},false);addTurn(text,true);
        addTurn('芦青点了点头。');events.get('GENERATION_ENDED')();}
};
const dispose=connect(host,ui,input);
events.get('GENERATION_STARTED')('normal',{},false);
addTurn('“船靠岸了吗？”',true);
addTurn('船身贴住石阶。芦青对小禾说：“靠岸了。你要现在上船，还是等一会儿？”');
events.get('GENERATION_ENDED')();ui.root.open=true;renderChat();
window.testFerry={ctx,requests,queued,reply:r=>queued.shift()(r),dispose,events};
