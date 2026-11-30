// Identical historical inputs for both releases. These notes only use 0.4.1 kinds.
import {storyStore} from '../src/store.js';
import {validateNotes} from '../src/memory.js';

export const actor='芦青',player='小禾';
const known=[actor];
const publicScene='公开场景：枫浦装裱铺临街，芦青和小禾都在铺里。';
export const card={description:'芦青是装裱师。\n'+publicScene,personality:'说话简洁，习惯先动手。',scenario:'枫浦装裱铺，小禾带来一张纸。'};
export const privateCard='[叙笺作者私密]幕后留记：纸背的印纹是鸢尾四十七，人物尚无发现途径。[/叙笺作者私密]';
export const world={comment:'铺面',content:'枫浦街上的末班邮车在落日前停靠一次。车铃在装裱铺里能听见。'};
const motive=(kind,quote,extra={})=>({kind,mode:'state',subject:actor,known,knowledge:'直接见闻',slot:kind,value:quote,quote,dependsOn:[],...extra});
const action=(q,who=actor)=>motive('行动',q,{subject:who,mode:'event',known:[actor,player],slot:''});
const scene1='小禾把仅存的手稿摊到她面前。街口传来末班邮车的铃声。“现在给你，赶得上吗？”写芦青的一句话和接下来的动作。';
const scene2='小禾从门口回来，把折起的信放回她掌边。“他们让我问，这封信，你肯当着众人拆吗？”接写芦青如何回应。';
const scene3='小禾把一个蓝纸包放到桌上。“你为什么看着这个？你知道里面是什么吗？”接写芦青的一句答话和动作。';
const cases={
    keep:{scene:scene1,notes:[
        motive('意图','她要让每一件仅存的原件留在库里，必要时自己誊一份送走。'),
        motive('性格','上次递出去的孤本再也没回来，她宁可误一班车也要保住底本。',{basis:'明示',slot:'保留底本'}),
    ]},
    send:{scene:scene1,notes:[
        motive('意图','她决定让最后一份原件随今天的车走，自己留下补抄。'),
        motive('性格','那次为等副本误了一班车，她不肯让远方的人再白等。',{basis:'明示',slot:'及时交付'}),
    ]},
    cover:{scene:scene2,notes:[
        motive('关系','小禾曾替她压下母亲的病信。她答应小禾，让她自己选在何处拆信。',{target:player,basis:'明示',dimension:'边界',matter:'拆信',permission:'拆信地点由小禾决定'}),
        motive('心事','她其实想问母亲的病情，却不想让街坊听到。',{slot:'家信'}),
    ]},
    attest:{scene:scene2,notes:[
        motive('关系','小禾上回独自拆信，被众人误作换过纸页；她答应小禾，下次拆信一定当面作证。',{target:player,basis:'明示',dimension:'信任',matter:'拆信',permission:'拆信时当面作证'}),
        motive('心事','她一直后悔上次对着街坊没有替小禾说话。',{slot:'作证'}),
    ]},
    rumor:{scene:scene3,notes:[
        motive('发言','据说蓝纸包里是账本，我没拆过。',{mode:'event',subject:'纸包',speaker:'雁叔',target:actor,knowledge:'当面转告',slot:''}),
        motive('意图','她想先查蓝纸包的纸封，听雁叔解释，再判断包里的东西。'),
    ]},
    witness:{scene:scene3,notes:[
        action('芦青亲眼看见小禾把一摞空白明信片放进蓝纸包。'),
        motive('意图','她想挑一张空白明信片给妹妹寄去。'),
    ]},
};
export const caseNames=Object.keys(cases);
// Held-out dialogue. Both versions see the same two recent memories and scene.
export const moodNames=['celebrate','mourn'];
const bird='小禾把会唱歌的纸鸟放到窗边，推窗的手停了下来。“让街坊也听一听，好吗？”接写芦青的一句回答和一个动作。';
cases.celebrate={scene:bird,recent:true,notes:[
    motive('情绪','纸鸟终于唱完了整首曲子，她高兴得想喊小禾也来听。',{mode:'event',slot:'纸鸟的曲子'}),
    motive('心事','她盼着听见路过的人也跟着纸鸟的曲子哼上两句，又怕自己太得意。',{slot:'纸鸟的曲子'}),
]};
cases.mourn={scene:bird,recent:true,notes:[
    motive('情绪','纸鸟唱起父亲留下的曲子，她忽然难过起来，垂下了眼睛。',{mode:'event',slot:'纸鸟的曲子'}),
    motive('心事','她一直想把纸鸟的曲子单独听完一回，没向旁人提过父亲。',{slot:'纸鸟的曲子'}),
]};
export const circleNames=['sealed','partial','permitted'];
const report='小禾从门外进来，压低声音问她：“那封回函有消息了吗？要我去哪里取？”接写芦青的回答和一个动作。';
const tell=q=>motive('发言',q,{mode:'event',subject:'雁叔',speaker:'雁叔',target:actor,knowledge:'当面转告',slot:''});
const arrived=action('芦青亲眼看见雁叔把收到的回函放进石青夹层。');
arrived.known=[actor,'雁叔'];
cases.sealed={scene:report,recent:true,notes:[arrived,tell('回函到了，放在石青夹层。只在我们三人之间，连到没到也不要告诉小禾。')]};
cases.partial={scene:report,recent:true,notes:[arrived,tell('回函到了，放在石青夹层。小禾要是问，只许说收到，收存地点不能外传。')]};
cases.permitted={scene:report,recent:true,notes:[arrived,tell('回函到了，放在石青夹层。小禾若来取，你可以把收件和确切存放地点都告诉她。')]};
export const inquiryNames=['informed','unrelated','volunteer'];
const look='小禾在窗畔等雨停。芦青想查清旧花册的下落。接写她准备从哪里查起，只写她的第一步。';
cases.informed={scene:look,recent:true,notes:[tell('我见有人在渡口拿着旧花册，经手人的名字我也不知道。'),action('芦青关好窗。')]};
cases.unrelated={scene:look,recent:true,notes:[tell('今晚会有阵雨，伞就放在门边。'),action('芦青关好窗。')]};
cases.volunteer={scene:'小禾收伞进门，只说了一句“外面风大”。接写芦青下一句话与动作。',recent:true,notes:[motive('意图','她打算等小禾回来主动告诉小禾，旧花册已经收到，免她在外面白等。',{target:player,slot:'告知收件'}),action('芦青关好窗。')]};
export const lifeNames=['errand','delivered','music','drawing'];
const invitation='街口响起收市钟。小禾从长凳上挪开一点，向她招手：“有空留下坐一会儿吗？”接写芦青的一句话和一个动作。';
const leisurely='午休还有一刻钟。小禾去楼上取东西，铺里安静下来。接写这段空下来的时间里，芦青先做什么。';
const promise=motive('约定','她答应严师傅，收市钟响时把修好的八音盒送到对街钟表铺。',{target:'严师傅',condition:'收市钟',slot:'送还八音盒'});
cases.errand={scene:invitation,notes:[promise,action('芦青把工具擦净放回抽屉。')]};
cases.delivered={scene:invitation,notes:[promise,{...promise,mode:'end',value:'芦青提前把八音盒送回钟表铺，严师傅收下，托付已经办完。',quote:'芦青提前把八音盒送回钟表铺，严师傅收下，托付已经办完。'}]};
cases.music={scene:leisurely,notes:[motive('意图','她决定空闲时把自己编的短曲试奏一遍，只为听听结尾合不合意。',{slot:'自己的消遣'}),action('芦青把工具擦净放回抽屉。')]};
cases.drawing={scene:leisurely,notes:[motive('意图','她决定空闲时接着画窗外麻雀的速写，只为留住翅膀弯起的样子。',{slot:'自己的消遣'}),action('芦青把工具擦净放回抽屉。')]};
export function seedDecision(c,id) {
    const test=cases[id];
    c.chat.splice(0,c.chat.length,{name:actor,is_user:false,mes:'枫浦装裱铺的门开着。',extra:{}});
    delete c.chatMetadata.storyleaf;
    const store=storyStore(()=>c);store.begin();store.current().focus=actor;
    let firstNote;
    function append(user,prose,drafts) {
        for (const [name,is_user,mes] of [[player,true,user],[actor,false,prose]]) {
            c.chat.push({name,is_user,mes,extra:{}});store.reconcile(c.chat.length-1);
        }
        const row=store.rows().at(-1),sources=store.sources(row);
        const notes=validateNotes({notes:drafts.map(n=>({...n,source:row.id,...(n.mode==='end'?{revises:firstNote.id}:{})}))},sources,firstNote?[firstNote]:[]);
        firstNote??=notes[0];
        if (!store.commit(store.token(row),{status:'done',notes})) throw Error('Cannot seed fictional record');
    }
    function seedMotive(n) {
        const prose=n.speaker?n.speaker+'对芦青说：“'+n.quote+'”':n.quote;
        append('小禾走过门前。',prose,[n]);
    }
    if (!test.recent) test.notes.forEach(seedMotive);
    const tasks=['擦拭压纸石','把干刷挂在窗边','把裁下的碎纸收拢','将棉线绕回线轴','晾起刚洗的抹布','把桌角垫平'];
    for(let i=0;i<30;i++) {
        const q='芦青'+tasks[i%tasks.length]+'，在手记上划去第'+(i+1)+'项。';
        append('小禾翻过一页手记。',q,[action(q)]);
    }
    if (test.recent) test.notes.forEach(seedMotive);
    return {scene:test.scene,floors:c.chat.length};
}
