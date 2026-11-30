// Entirely fictional. Indexes here are zero-based host message positions.
import {storyStore} from '../src/store.js';
import {validateNotes} from '../src/memory.js';

export const cast={player:'小禾',lead:'芦青',other:'阿苇',guard:'白榆'};
export const msg=(name,mes,is_user=false)=>({name,mes,is_user,extra:{}});
// Persona-heavy variant used only by the mobile benchmark.
function personaCase(index) {
    const serial='第'+index+'次交班，';
    const who=index%4===0?cast.lead:cast.other;
    const common={subject:who,known:[who],slot:'纸鸟交接',knowledge:'直接见闻',dependsOn:[]};
    const pair=[
        ['心事','始终想把纸鸟交给值夜的人。'],
        ['情绪','看见纸鸟的缎带时有些欣喜。'],
        ['意图','打算在下班前把纸鸟卷好。'],
        ['关系','信任小禾替自己收好纸鸟。'],
        ['性格','宁肯多等一班车，也不肯把纸鸟落在站台上。'],
    ][(index/2)%5];
    const [kind,phrase]=pair,text=serial+who+phrase;
    return {text,fields:{...common,kind,mode:kind==='情绪'?'event':'state',value:who+phrase,
        ...(kind==='关系'?{target:cast.player,basis:'明示',dimension:'信任',matter:'收好纸鸟',known:[who,cast.player]}:{}),
        ...(kind==='性格'?{basis:'明示'}:{})}};
}
export function story(count=501,personal=false) {
    const ctx={name1:cast.player,name2:cast.lead,getCurrentChatId:()=>'fictional-station',chatMetadata:{},chat:[]};
    const dialogue=['雾站候车厅开门。','铜钥匙交给谁了？','小禾看见芦青接过铜钥匙。',
        '她手里的东西呢？','她把它放进左袋。','站台的末班车何时开？','白榆与小禾核对时刻表：末班车六点开。',
        '西廊谁在值班？','阿苇只对芦青说：“暗格口令是蓝蜡。”','白榆听到什么？','门外有人喊“也许是阿苇取走的”。',
        '东门谁保管银钥匙？','白榆亲眼见阿苇接过银钥匙。'];
    for(let i=0;i<count;i++) ctx.chat.push(msg(i%2?cast.player:cast.lead,dialogue[i] ||
        (i%2?'核对站务。':personal?personaCase(i).text:'值班员登记封签'+i+'号，工作人员在大厅核对封条。'),i%2===1));
    const store=storyStore(()=>ctx);store.begin();
    return {ctx,store};
}
export function raw(row,fields) {
    return {kind:'物品',mode:'state',source:row.id,quote:row.text,subject:'铜钥匙',target:'',value:row.text,
        known:[cast.player,cast.lead],speaker:'',condition:'',dependsOn:[],revises:'',slot:'',...fields};
}
export function seed(store,{dense=false,personal=false}={}) {
    const s=store.snapshot(), ids={};
    for (const row of s.rows) {
        if (row.user || row.index===0) continue;
        let fields;
        switch(row.index) {
            case 2:fields={slot:'铜钥匙/持有人',value:'芦青接过铜钥匙'};break;
            case 4:fields={subject:'左袋',dependsOn:[ids[2].id],value:'铜钥匙在芦青左袋'};break;
            case 6:fields={kind:'时间',subject:'末班车',value:'末班车六点开',known:[cast.guard,cast.player]};break;
            case 8:fields={kind:'发言',mode:'event',subject:'暗格',speaker:cast.other,known:[cast.other,cast.lead]};break;
            case 10:fields={kind:'发言',mode:'event',subject:'听说',speaker:'身份未辨',known:[cast.guard],value:'白榆听见有人猜测'};break;
            case 12:fields={subject:'银钥匙',slot:'银钥匙/持有人',known:[cast.guard,cast.other],value:'阿苇持有银钥匙'};break;
            default:if (personal) fields=personaCase(row.index).fields;
                else if (dense) fields={subject:'封签'+row.index,slot:'',value:'已点验封签'+row.index};
        }
        const notes=fields?validateNotes({notes:[raw(row,fields)]},store.sources(row),row.index===4?[ids[2]]:[]):[];
        if(row.index<=12) ids[row.index]=notes[0];
        if(!store.commit(store.token(row),{status:'done',notes})) throw Error('fixture commit failed '+row.index);
    }
    return ids;
}
