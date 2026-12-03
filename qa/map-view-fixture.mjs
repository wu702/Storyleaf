import {hash} from '../src/state.js';

const pictures=new Map();
function originalPages(lang,names) {
    if(pictures.has(lang))return pictures.get(lang);
    const titles=[names.house+' A',names.house+' B',names.study+' C',names.town+' D',names.secret+' E'];
    const pages=titles.map((title,i)=>{
        let src='/user/images/fixture/plan.png';
        if(i!==4 && typeof document!=='undefined') {
            const canvas=document.createElement('canvas');canvas.width=1500;canvas.height=920;
            const g=canvas.getContext('2d');g.fillStyle='#faf4e4';g.fillRect(0,0,canvas.width,canvas.height);
            g.strokeStyle='#465855';g.lineWidth=8;g.strokeRect(110,120,1280,660);g.strokeRect(345,215,290,440);
            g.beginPath();g.moveTo(635,416);g.lineTo(1040,416);g.stroke();
            g.fillStyle='#213c38';g.font='bold 38px sans-serif';g.fillText(title,110,82);
            g.font='25px sans-serif';g.fillText(names.foyer,405,435);g.fillText(names.hall,825,395);g.fillText('N ↑',1255,177);
            src=canvas.toDataURL('image/png');
        }
        return {title,src,building:names.house,floor:i<3?names.f1:names.f2};
    });
    pages.push({title:'Rejected SVG',src:'data:image/svg+xml,<svg/>'},{title:'Rejected remote',src:'https://outside.invalid/a.png'},
        {title:'Rejected traversal',src:'/user/images/%2e%2e/private.png'});
    pictures.set(lang,pages);return pages;
}
export function sample(lang,viewer,reference=false,place='foyer') {
    const en=lang==='en',say=(zh,eng)=>en?eng:zh;
    const names={foyer:say('玄关','Foyer'),parents:say('父母房','Parents’ room'),door:say('西侧木门','West wooden door'),
        hall:say('东西走廊','East–west hall'),north:say('客厅','Lounge'),stairs:say('一楼楼梯','Lower stairs'),
        upper:say('二楼平台','Upper landing'),study:say('书房','Study'),secret:say('隐蔽画室','Concealed studio'),
        bench:say('长椅','Bench'),rack:say('衣帽架','Coat rack'),letter:say('抽屉内密封信','Sealed letter inside drawer'),
        where:say('靠南墙','Along the south wall'),rackWhere:say('紧挨门边','Beside the doorway'),
        house:say('松岚宅','Pine House'),town:say('叶湾镇','Leaf Bay'),f1:say('一楼','First floor'),f2:say('二楼','Second floor'),
        disabled:say('旧更衣间','Former dressing room'),alternative:say('夏日画廊','Summer gallery'),inapplicable:say('封存暗井','Sealed well')};
    const resident=viewer==='Mira',guest=!resident&&!reference;
    const source={source:'book',sourceRevision:'r1',quote:[names.parents,names.secret,names.letter].join(' / ')};
    const add=(key,kind,label,floor=names.f1,extra={})=>({key,kind,name:label,floor,town:names.town,building:names.house,
        scope:'fixture',aliases:[],groups:['house'],people:key===place?[viewer]:[],knowledge:resident?'familiar':'seen',evidence:source,sources:[source],...extra});
    const visibleObjects=[{name:names.bench,position:names.where,visibility:'current',actions:['look','touch']},
        {name:names.rack,position:names.rackWhere,visibility:'current',actions:['look','approach']}];
    const nodes=[add('foyer','room',names.foyer,names.f1,{objects:reference?[...visibleObjects,{name:names.letter,position:say('边几抽屉','Side-table drawer'),hidden:true}]:visibleObjects}),
        add(guest?'west-surface':'parents',guest?'door':'room',guest?names.door:names.parents,names.f1,{anonymous:guest,physicalAnchor:hash('parents')}),
        add('hall','corridor',names.hall,names.f1,{axis:'ew'})];
    if(!guest)nodes.push(add('north','room',names.north),add('stairs','stairs',names.stairs),add('upper','stairs',names.upper,names.f2),add('study','room',names.study,names.f2));
    if(reference)nodes.push(add('secret','room',names.secret,names.f1,{hidden:true}));
    const edge=(from,to,kind,extra={})=>({from,to,kind,way:'both',access:'unknown',evidence:source,standing:'observed',...extra});
    const edges=[edge('foyer',guest?'west-surface':'parents','door',{fromSide:'w',toSide:'e',visibility:'current',destinationKnown:!guest,actions:['look','approach','knock','tryOpen']}),
        edge('foyer','hall','door',{fromSide:'n',toSide:'s',toPort:'middle',visibility:'current',access:'open',actions:['look','pass']})];
    if(!guest)edges.push(edge('hall','north','door',{fromSide:'n',fromPort:'middle',toSide:'s'}),
        edge('hall','stairs','passage',{fromSide:'e',fromPort:'e',toSide:'w'}),edge('stairs','upper','stairs'),edge('upper','study','door',{fromSide:'n',toSide:'s'}));
    if(reference)edges.push(edge('foyer','secret','door',{fromSide:'s',toSide:'n',hidden:true}));
    const variants=reference?['disabled','alternative','inapplicable'].map(state=>({state,title:names[state],places:[names[state]],routes:[],objects:[]})):[];
    const atlas={nodes,edges,layers:[{key:'house',label:names.house,places:nodes.map(n=>n.key)}],variants,
        ...(reference?{images:originalPages(lang,names)}:{})};
    const here=nodes.find(n=>n.key===place);
    return {atlas,names,sceneAt:{here:here?{place:here.name,nodeKey:here.key}:null,present:[viewer],lastSeen:[],
        surroundings:{place:here?.name,objects:place==='foyer'?visibleObjects:[],exits:[]}}};
}

export async function liveHouse(lang) {
    const {storyStore}=await import('../src/store.js'),{collectMapSources}=await import('../src/map-sources.js');
    const en=lang==='en',s=(zh,english)=>en?english:zh,guest=s('南柯','Rowan'),resident=s('叶禾','Mira');
    const names={area:s('东西走廊','east-west corridor'),room:s('父母房','parents’ room'),bench:s('木凳','wooden bench'),
        concealed:s('隐蔽画室','hidden studio'),token:s('青瓷牌','porcelain token')};
    const house=s('柳宅','Cedar House'),book=s('独立住宅勘查','House survey');
    const source=en?['Cedar House / first floor: east-west corridor, parents’ room and hidden studio.',
        'At the middle of the east-west corridor, the west door leads to the parents’ room.','Room: east-west corridor',
        'The wooden bench stands against the east wall.','A porcelain token is inside the closed cabinet.',
        'The secret south door leads to the hidden studio.']:['柳宅一楼有东西走廊、父母房和隐蔽画室。','东西走廊中段西侧的门通往父母房。',
        '房间：东西走廊','沿东墙的木凳。','闭合的木柜里放着青瓷牌。','南侧暗门通往隐蔽画室。'];
    const profile=en?'Mira lives in Cedar House with her parents.':'叶禾和父母住在柳宅。';
    const c={name1:guest,name2:resident,characterId:0,characters:[{avatar:resident+'.png',data:{description:profile,extensions:{world:book}}}],
        chat:[{name:resident,is_user:false,mes:en?'Mira and Rowan stand together in the east-west corridor.':'叶禾和南柯一起站在东西走廊。',extra:{}}],
        chatMetadata:{},maxContext:16000,getCurrentChatId:()=>'map-surface-live-'+lang,getCharacterCardFields:()=>({description:profile})};
    const store=storyStore(()=>c);store.begin();
    const canvases=sample(lang,resident,true).atlas.images;
    const entries=[{uid:1,world:book,constant:false,key:['...'],comment:house,content:source.join('\n'),extensions:{storyleafAtlas:{images:canvases}}},
        {uid:2,world:book,disable:true,comment:s('旧备忘','Earlier drawing'),content:s('梧宅一楼有被服间。','Alder House / first floor: linen room.')}];
    const sources=await collectMapSources(c,entries,[guest,resident]);store.setAuthoredMap(sources);
    function identify(correct=true) {
        const to=correct?guest:s('陈桐','Tess');
        const mes=en?resident+' told '+to+', "The west door leads to the parents’ room."':resident+'对'+to+'说：“西侧的门通往父母房。”';
        if(c.chat.length>1)c.chat[1].mes=mes;
        else c.chat.push({name:resident,is_user:false,mes,extra:{}});
        store.reconcile(1);
    }
    return {store,guest,resident,names,identify,lookup:id=>store.snapshot().lookup(id)||store.snapshot().mapSource?.(id)};
}
