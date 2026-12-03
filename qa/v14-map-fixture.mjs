// Fictional spatial evidence for presentation checks. The two projections
// deliberately share physical keys yet disclose different place names.
import {collectMapSources} from '../src/map-sources.js';
import {storyStore} from '../src/store.js';

export async function boundHouseBook(lang) {
    const english=lang==='en',home=english?'Cedar House':'柳宅';
    const lines=english?[
        'Cedar House stands in Alder Town.','Cedar House / first floor: foyer, lounge and study.',
        'Room: foyer','The north door of the foyer opens onto an east-west corridor.',
        'The east-west corridor has a junction in its middle.',
        'From the junction, go north through the north-south corridor to the lounge.',
        'At the east end of the east-west corridor, the north exit opens into the study.',
        'Room: lounge','The sofa stands against the west wall.','The remote is on the lower shelf of the side table.',
        'The stairs connect the first floor and the second floor.','Cedar House / second floor: studio.'
    ]:[
        '云岬镇有柳宅。','柳宅一楼有玄关、客厅和书房。','房间：玄关','玄关的北门外接东西走廊。',
        '东西走廊中段有岔口。','岔口向北经南北走廊到客厅。','东西走廊东端北侧的门通往书房。',
        '房间：客厅','沿西墙的沙发。','边几下层的遥控器。','一楼的楼梯通往二楼的楼梯。','柳宅二楼有画室。'
    ];
    const c={name1:'Player',name2:'Lin',characterId:0,characters:[{avatar:'Lin.png',data:{extensions:{world:'House guide'}}}],
        chat:[{name:'Lin',mes:'…',is_user:false,extra:{}}],chatMetadata:{},maxContext:16000,getCurrentChatId:()=>'map-ui-bound-'+lang,
        getCharacterCardFields:()=>({description:english?'Lin lives in Cedar House with her parents.':'Lin和父母住在柳宅。'}),
        getTokenCountAsync:async t=>Math.ceil(t.length/2)};
    const store=storyStore(()=>c);store.begin();
    const entries=[{world:'House guide',uid:1,constant:true,comment:'House guide',content:lines.join('\n')}];
    store.setAuthoredMap(await collectMapSources(c,entries,[c.name1,c.name2]),store.current().id);
    return {known:store.locations('Lin').atlas,reference:store.referenceLocations().atlas,home,
        lookup:id=>store.snapshot().lookup(id) || store.snapshot().mapSource?.(id),
        foyer:english?'foyer':'玄关',lounge:english?'lounge':'客厅',hall:english?'east-west corridor':'东西走廊',
        turn:english?'junction':'岔口',north:english?'north-south corridor':'南北走廊',remote:english?'remote':'遥控器'};
}
export function housePlan(viewer='Lin',location='foyer',objectsMoved=false) {
    const scope='fiction:house-plan',building='云岬馆',town='云岬镇';
    const node=(key,name,kind='room',floor='一层',more={})=>({key,name,kind,floor,building,town,scope,
        aliases:[],groups:['map'],people:location===key?[viewer]:[],sources:[],knowledge:'familiar',...more});
    const nodes=[
        node('foyer','玄关'),node('eastHall','东西走廊','corridor','一层',{axis:'ew'}),
        node('northHall','南北走廊','corridor','一层',{axis:'ns'}),node('lounge','客厅'),
        node('parents',viewer==='Guest'?'西边一扇门':'父母房','room','一层',{knowledge:viewer==='Guest'?'seen':'familiar'}),
        node('sideRoom','西段储藏室'),node('entryDoor','门边储物间'),node('steps','楼梯','stairs'),
        node('upper','楼梯平台','stairs','二层'),node('upHall','二楼走廊','corridor','二层',{axis:'ew'}),
        node('studio','画室','room','二层'),node('upperSide','西段储藏室','room','二层'),
        node('inn',building,'building',''),node('town',town,'town',''),node('jetty','渡口','place','',{building:'',knowledge:'heard'})
    ];
    const link=(from,to,kind,more={})=>({from,to,kind,way:'both',standing:'map',access:'unknown',...more});
    const edges=[
        link('foyer','eastHall','door',{fromSide:'n',toSide:'s',toPort:'middle',access:'open'}),
        link('eastHall','northHall','passage',{fromSide:'n',fromPort:'middle',toSide:'s',toPort:'s'}),
        link('northHall','lounge','door',{fromSide:'n',fromPort:'n',toSide:'s'}),
        link('eastHall','parents','door',{fromSide:'w',fromPort:'w',toSide:'e',access:'blocked',condition:'门已上锁'}),
        link('eastHall','sideRoom','door',{fromSide:'n',fromPort:'w',toSide:'s'}),
        link('eastHall','steps','passage',{fromSide:'e',fromPort:'e',toSide:'w'}),
        link('steps','upper','stairs'),link('upper','upHall','passage',{fromSide:'w',toPort:'e',toSide:'e'}),
        link('upHall','studio','door',{fromSide:'n',fromPort:'w',toSide:'s'}),
        link('foyer','entryDoor','door',{relative:'进门左手'}),
        {from:'inn',to:'foyer',relation:'area'}, {from:'town',to:'inn',relation:'area'},
        {from:'inn',to:'jetty',relation:'bearing',direction:'east'},
    ];
    const lounge=nodes.find(n=>n.key==='lounge');
    lounge.objects=viewer==='Guest'?[]:[
        {name:'沙发',position:'沿西墙，面朝东。'},
        {name:'边几',position:'靠沙发北端。'},
        {name:'遥控器',position:objectsMoved?'回到边几下层。':'在沙发靠垫旁。',container:objectsMoved?'边几下层':''}
    ];
    const within=viewer==='Guest'?nodes.filter(n=>['foyer','eastHall','parents','steps'].includes(n.key)):nodes;
    const keys=new Set(within.map(n=>n.key));
    return {nodes:within,edges:edges.filter(e=>keys.has(e.from) && keys.has(e.to)),
        layers:[{key:'map',label:'云岬馆地图',places:[...keys]}]};
}
