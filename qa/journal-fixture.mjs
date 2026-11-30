import {validateNotes} from '../src/memory.js';

export const player='小禾', character='芦青', outsider='阿苇';
export const secret='返潮银签';
export const lateQuestion='又到了夜班。芦青和小禾在值房门口。请接写芦青如何招呼小禾、准备茶和安排交班，私人抽屉仍在桌下，提到银签时照当时的规矩，是否接班留给小禾决定。';
const first='芦青把壶搁在值房桌上。芦青对小禾说：“我值夜爱喝苦茶。”芦青又对小禾说：“白天我嫌苦茶涩。”阿苇当时不在场。';
const trust='芦青对小禾说：“我信你能交班，你可以核登记簿。”芦青又对小禾说：“私人抽屉不要开，返潮银签也只许我自己取。”小禾答应次班第一声钟前交回值班册。阿苇不在值房。';
const late='头一声钟已经响过。小禾没交回值班册。芦青对小禾说：“你失约了，交班我暂且不再全信你，登记簿先让我复核。”';
const choice='芦青对小禾说：“今晚值房缺人。你可以接班，也可以让我找别人。你想明白再答，我等你。”';
const shared=[character,player];
const relation=(dimension,matter,value,quote,more={})=>({kind:'关系',subject:character,target:player,dimension,matter,value,quote,
    basis:'明示',speaker:character,...more});
const tea=(kind,condition,value,quote)=>({kind,subject:character,matter:'苦茶',speaker:character,basis:'明示',condition,value,quote});

const turns=[
    ['我和芦青单独进值房，问她守夜时想喝什么。',first,[
        tea('喜好','值夜','芦青爱喝苦茶','我值夜爱喝苦茶。'),
        tea('厌恶','白天','芦青嫌苦茶涩','白天我嫌苦茶涩。'),
    ]],
    ['我站在芦青桌前，继续问交班有哪些规矩。',trust,[
        relation('信任','交班','芦青信任小禾做交班','我信你能交班，你可以核登记簿。'),
        relation('托付','登记簿','托小禾核登记簿','我信你能交班，你可以核登记簿。',{permission:'可核登记簿'}),
        relation('边界','私人抽屉','芦青禁止小禾开私人抽屉','私人抽屉不要开，返潮银签也只许我自己取。',{permission:'抽屉和返潮银签仅芦青可动'}),
        {kind:'约定',subject:player,target:character,slot:'归还值班册',value:'小禾答应交回值班册',condition:'次班第一声钟前',quote:'小禾答应次班第一声钟前交回值班册'},
    ]],
    ['阿苇陪我去檐下理缆绳，芦青还在值房。','芦青只点了一杯桂花饮，喝了一口就搁在窗边。小禾回来时看见芦青把这一杯递给他。',[
        {kind:'行动',mode:'event',subject:character,value:'芦青这一次点了一杯桂花饮',quote:'芦青只点了一杯桂花饮',known:[character]},
    ]],
    ['我问芦青能不能在她身边等雨小些。','芦青对小禾说：“我愿意让你坐近一些，雨停以前就坐在我旁边。”芦青又对小禾说：“和你并肩坐着，我心里觉得亲近。”',[
        relation('亲密','靠坐','芦青愿意让小禾坐在旁边','我愿意让你坐近一些，雨停以前就坐在我旁边。',{condition:'雨停以前',permission:'可坐旁边'}),
    ]],
    ['我把檐下木凳搬开，和阿苇给门口腾出路。','阿苇收起木凳，免得挡着上岸的人。'],
    ['我随芦青清点空杯，说集市快散了。','芦青把洗好的空杯倒扣在铁网上。'],
    ['我跟阿苇去栈桥，提着灯照脚下。','阿苇用竹竿测了两次水深，在最末一格画下记号。',[
        {kind:'行动',mode:'event',subject:outsider,value:'在栈桥测过水深',quote:'阿苇用竹竿测了两次水深',known:[player,outsider]},
    ]],
    ['我回来换下湿鞋，问墙角的灯怎么灭了。','芦青擦干灯套，换了一截干灯芯。'],
    ['我帮阿苇把外门的沙扫到坡下。','阿苇铲走最后一堆湿沙，把铲子挂回门后。'],
    ['我在窗前摊开票据，按日期叠成两摞。','芦青用铜镇纸压住沾湿的一摞。'],
    ['阿苇拿来干布，我把长椅擦干。','阿苇把旧布漂洗后挂在廊下。'],
    ['我赶到值房，才发现交回值班册的钟已经响过。',late,[
        relation('信任','交班','失约后芦青暂时收回交班信任，先自己复核登记簿',
            '你失约了，交班我暂且不再全信你，登记簿先让我复核。',{revisesMatter:'交班'}),
        {kind:'行动',mode:'event',subject:player,value:'小禾临期失约，册子尚未交回',quote:'头一声钟已经响过。小禾没交回值班册。'},
    ]],
    ['我和阿苇把水沟边的苔藓铲净。','阿苇发现新苗从两块石板之间冒出来，找来竹片护住它。'],
    ['我把一捆旧麻绳搬到棚屋。','芦青把完好的麻绳单独挂起来。'],
    ['我给楼梯转角留下一盏小灯。','阿苇把楼梯边的空瓦盆挪向墙角。'],
    ['我在台阶上等雨停，靴边积了一圈水。','最后一滴檐水落下，阿苇撑开的油布终于干了。'],
    ['我找回漏写的那张旧货单，折好了放到桌角。','芦青把货单夹到当日来往记录的末页。'],
    ['我回廊下报一声天已擦黑，门口灯还没点。','芦青把一件灰斗篷披上，右手扶桌，等人来报点灯进度。',[
        {kind:'衣着',subject:character,slot:'芦青衣着',value:'披灰斗篷',quote:'芦青把一件灰斗篷披上'},
        {kind:'姿态',subject:character,slot:'芦青姿态',value:'右手扶桌',quote:'右手扶桌'},
    ]],
    ['我看见芦青把黄铜测绳收进自己的箱子。','芦青收好黄铜测绳，低头检查手背上一道小裂口。',[
        {kind:'物品',subject:'黄铜测绳',target:character,slot:'黄铜测绳持有人',value:'由芦青保管',quote:'芦青收好黄铜测绳'},
        {kind:'健康',subject:character,slot:'芦青手背',value:'手背上有小裂口',quote:'手背上一道小裂口'},
    ]],
    ['我们问谁还能看潮位，今晚可能要临时添人。','芦青能读潮尺，负责值房登记。她打算先到廊下看看油灯。',[
        {kind:'能力',subject:character,slot:'芦青读潮尺',value:'会读潮尺',quote:'芦青能读潮尺'},
        {kind:'职责',subject:character,slot:'芦青值房职责',value:'负责值房登记',quote:'负责值房登记'},
        {kind:'意图',subject:character,slot:'芦青眼下计划',value:'先到廊下看油灯',quote:'她打算先到廊下看看油灯'},
    ]],
    ['又到了夜班。小禾和芦青站在值房门口，等候本班交接。',choice,[
        {kind:'时间',subject:'本班',slot:'本班时间',value:'再一轮夜班已到',quote:'又到了夜班',user:true},
        {kind:'抉择',subject:player,target:character,matter:'是否接班',value:'可自行接班，也可以让芦青另找人',quote:'今晚值房缺人。你可以接班，也可以让我找别人。你想明白再答，我等你。'},
    ]],
];
export const chapters=turns.map(([input,prose,claims=[]])=>({input,prose,claims}));

export function fixedClaims(sources,claims,previous=[]) {
    const drafts=claims.map(({user,revisesMatter,...claim})=>{
        const source=sources.find(row=>row.user===!!user && row.text.includes(claim.quote));
        const original=revisesMatter && previous.find(n=>n.matter===revisesMatter && n.dimension===claim.dimension && n.subject===claim.subject);
        return {mode:'state',known:shared,knowledge:claim.speaker?'当面转告':'直接见闻',dependsOn:[],
            source:source?.id,...(original?{revises:original.id}:{}),...claim};
    });
    return validateNotes({notes:drafts},sources,previous);
}

export function addFictionalTurn(store,c,chapter,answer=chapter.prose) {
    for (const [name,is_user,mes] of [[player,true,chapter.input],[character,false,answer]]) {
        c.chat.push({name,is_user,mes,extra:{}});
        store.reconcile(c.chat.length-1);
    }
    return store.snapshot().rows.at(-1);
}

export function seedFixed(store,c,selected=chapters) {
    const collected=[];
    for (const chapter of selected) {
        const owner=addFictionalTurn(store,c,chapter);
        const notes=fixedClaims(store.sources(owner),chapter.claims,collected);
        if (!store.commit(store.token(owner),{status:'done',notes})) throw Error('固定回放未能提交记事');
        collected.push(...notes);
    }
    return collected;
}
