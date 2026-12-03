const compass={东:'e',西:'w',南:'s',北:'n',east:'e',west:'w',north:'n',south:'s'};
const reverse={e:'w',w:'e',n:'s',s:'n'};
const plain=value=>String(value||'').trim().replace(/^(?:the |an? |一扇|一道)/iu,'').replace(/[。.!！]$/u,'').trim();
const hidden=/暗门|暗道|密道|隐藏(?:的)?(?:门|入口|通道)|藏在|隐蔽|隐形|不显眼的暗|秘密(?:门|通道)|\b(?:hidden|concealed|secret|camouflaged|invisible|false panel)\b/iu;
const barrier=/隔(?:着|在).{0,8}玻璃|玻璃(?:罩|柜|窗).{0,4}(?:内|后|里)|只能(?:看|望)|够不着|碰不到|不可触摸|只能远观|\b(?:behind glass|under glass|out of reach|too far to reach|cannot (?:touch|reach)|can only see|look only)\b/iu;
const fixed=/固定(?:在|住)|钉(?:在|住)|焊(?:在|死)|不能移动|无法搬动|\b(?:bolted|fixed|fastened|welded|immovable)\b/iu;
const move=/可以搬动|能搬动|可移动|可拿起|便携|\b(?:movable|portable|can be (?:lifted|moved|picked up))\b/iu;
const locked=/锁住|锁着|上了锁|上锁|已锁|堵住|封死|禁止通行|\b(?:locked|bolted shut|blocked|sealed shut)\b/iu;
const open=/敞开|开着|畅通|敞着|通行无阻|\b(?:stands? open|is open|wide open|unblocked|unlocked and open)\b/iu;
const condition=/需(?:要)?|须(?:有|持|先)|凭.{1,20}才|仅.{1,20}(?:能|可)|只有|requires?|only (?:with|if)|must have/iu;
const unlikely=/并非|(?:并|尚)?没(?:有|能)|不(?:通往|通向|是|连接)|打算|计划|想象|可能会|假如|如果|\b(?:not|never|if|plans? to|may someday|would|might)\b|n['’]t\b/iu;
export function objectVisibility(value,position=''){
    const text=String(value||'')+' '+position;
    if(barrier.test(text))return 'lookOnly';
    if(hidden.test(text)||/不透明|密封|闭合|关着的|关上的|带盖|上锁的|锁着的|\b(?:opaque|sealed|closed|locked|lidded|concealed inside)\b/iu.test(text))return 'hidden';
    if(/(?:柜|抽屉|箱|匣|盒|背包|包|罐)(?:子)?(?:里|内|中)|\b(?:in(?:side)? (?:the |a |an )?(?:(?:bottom|lower|top|desk|wooden|small) )?(?:drawer|cupboard|cabinet|box|bag|chest))\b/iu.test(position) &&
        !/敞开|打开的|透明|\b(?:open|transparent)\b/iu.test(text))return 'hidden';
    return 'visible';
}
export function featureTraits(quote,spatial){
    const extra={};
    if(spatial.type==='object'){
        extra.visibility=objectVisibility(quote,spatial.position);
        if(fixed.test(quote))extra.movable=false;else if(move.test(quote) || spatial.relocated)extra.movable=true;
    }else if(spatial.type==='route'){
        if(hidden.test(quote))extra.hidden=true;
        if(barrier.test(quote))extra.reachable=false;
        if(locked.test(quote))extra.access='blocked';else if(open.test(quote))extra.access='open';
        if(condition.test(quote)){extra.entryCondition=quote;extra.access='conditional';}
    }else if(spatial.type==='place'&&hidden.test(spatial.place))extra.hidden=true;
    return extra;
}
function cnDoorFrom(value){
    return plain(value).replace(/^(?:在|从)/u,'').replace(/(?:的|中|里)$/u,'');
}
// Explicit, verifiable clauses. The anonymous view later derives a description
// from the side, port and visible finish, never by redacting a destination.
export function roomFeatures(line,room=''){
    if(!line||unlikely.test(line))return [];
    const facts=[];
    const emit=s=>facts.push({...s,...featureTraits(line,s)});
    if(room){
        const cn=/^(?:[\p{Script=Han}·]{1,10}?)?(打开|拉开|推开|合上|关上)(?:了)?(?:眼前的|这(?:个|只)|那个)?([^，,。]{1,18}?(?:柜(?:子)?|抽屉|箱(?:子)?|盒(?:子)?))$/u.exec(line);
        const en=/^(?:I|we|[\p{Lu}][\p{L}'’-]*(?: and [\p{Lu}][\p{L}'’-]*)?) (opened?|opens?|closed?|closes?|shut|shuts) (?:the |a |an )?([^,.]{0,40}?(?:cupboard|cabinet|drawer|box|chest))$/iu.exec(line);
        if(cn||en){
            const state=/打开|拉开|推开|^open/iu.test((cn||en)[1])?'open':'closed';
            emit({type:'object',place:room,object:plain((cn||en)[2]),position:'',containerState:state});return facts;
        }
    }
    const door=(from,to,side,appearance='',more={})=>{
        from=plain(from);to=plain(to);
        if(!from||!to||from===to||from.length>48||to.length>48)return;
        emit({type:'route',kind:'door',from,to,way:'both',access:'unknown',...(side?{fromSide:side,toSide:reverse[side]}:{}),...(appearance?{appearance}:{}),...more});
    };
    const colorCN='(?:普通|木质|木制|白色|蓝色|红色|灰色|褐色|玻璃|铁制|金属|黑色|绿色|刷白的|白|木|铁|暗|隐藏的|隐蔽的|带锁的|锁着的|敞开的)';
    const dirCN='(?:东|西|南|北)';
    const pattern=new RegExp('^(?:(.{1,40}?)(?:的|内[，,]?|里[，,]?))?('+dirCN+')(?:墙(?:上)?|侧|边|面|端)?(?:有|的|开着|设有)?(?:一扇|一道|一处)?((?:'+colorCN+')*)(?:房门|暗门|密门|侧门|门口|门|出口|暗道|通道)(?:外|后)?(?:直接)?(?:连接(?:着)?|通向|通往|接着|连着|外接|接|是)(.{1,44})$','u');
    let m=pattern.exec(line);
    // Existing hallway grammar additionally identifies the longitudinal port.
    if(m&&!/中段|尽头|中部|[东西南北]端[东西南北]/u.test(line)){
        const to=plain(m[4]).split(/[，,]/u)[0],from=cnDoorFrom(m[1]||room);
        if(from && !/廊$|过道$/u.test(to) && !/^(?:我的|我|她|他)$/u.test(from))door(from,to,compass[m[2]],m[3]||'');
    }
    const titleRoom="([\\p{L}\\d][\\p{L}\\d’' -]{0,42}?)";
    const en=new RegExp("^(?:(?:in|from) (?:the )?"+titleRoom+"[, ]+|(?:the )?"+titleRoom+"['’]s )?(?:the |an? )?((?:(?:plain|ordinary|red|white|black|green|blue|wooden|metal|glass|hidden|secret|concealed|locked|open|closed) )*)(north|west|south|east)(?:ern)? ((?:(?:plain|ordinary|red|white|black|green|blue|wooden|metal|glass|hidden|secret|concealed|locked|open|closed) )*)(?:door(?:way)?|exit|passage)(?: of (?:the )?"+titleRoom+")? (?:leads (?:directly )?to|opens (?:onto|into)|connects to|reveals|joins) (?:the |an? )?(.+)$",'iu').exec(line);
    if(en&&!/^(?:at|in) (?:the )?(?:middle|east end|west end|north end|south end|end)/iu.test(line)){
        const from=plain(en[1]||en[2]||en[6]||room),to=plain(en[7]).split(/\s*,/u)[0];
        if(from && !/(?:corridor|hallway|passageway)$/iu.test(to))
            door(from,to,compass[en[4].toLowerCase()],(en[3]+en[5]).trim());
    }
    const cnHidden=/^(.+?)(?:的)?(?:书柜|书架|壁画|衣柜|墙板|镜子|架子)(?:背后|后面|后)(?:藏着|有|藏有|是)(?:一道|一扇|一条)?(?:暗门|密道|暗道|秘密通道)[，,]?(?:直通|通向|通往|连接)(.+)$/u.exec(line);
    const enHidden=/^(?:behind|beneath) (?:the |a )?.{1,28}? in (?:the )?(.+?)[, ]+(?:a |the )?(?:hidden|secret|concealed) (?:door|passage|tunnel) (?:leads|connects) to (?:the )?(.+)$/iu.exec(line);
    if(cnHidden||enHidden){const [,from,to]=cnHidden||enHidden;door(cnDoorFrom(from),to,'','',{hidden:true});}
    const status=/^(?:(.{1,34}?)(?:的|内的))?([东西南北])(?:侧|边|面)?(?:的)?(?:门|房门|出口)(.{1,60})$/u.exec(line) ||
        /^(?:the )?(north|south|east|west)(?:ern)? (?:door|exit)(?: of (?:the )?(.+?))? (is .+|requires? .+|can only .+)$/iu.exec(line);
    if(!facts.length && status && (locked.test(line)||open.test(line)||condition.test(line))){
        const isEn=Object.hasOwn(compass,String(status[1]).toLowerCase())&&!/[东西南北]/u.test(status[1]);
        const side=compass[plain(isEn?status[1]:status[2]).toLowerCase()],from=plain(isEn?status[2]||room:status[1]||room);
        if(from)emit({type:'route',from,fromSide:side,via:isEn?status[1]+' door':status[2]+'门',kind:'door',statusOnly:true,access:'unknown'});
    }
    if(room && !facts.length) {
        const cn=/^(?:在)?((?:关着的|关上的|锁着的|上锁的|打开的|透明的|不透明的|密封的|带盖的)?[^，,、。]{1,20}?(?:柜|箱|盒|抽屉|包|匣)(?:子)?(?:里|内|中))(?:藏着|装着|放着|有|存着|存放着)(?:一[本把块只个枚张])?([^，,。]{1,25})$/u.exec(line);
        const zhInside=/^([^，,]{1,22}?)(?:藏在|收在|放在|装在|锁在|收纳在|存放在|在)((?:关着的|关上的|锁着的|上锁的|不透明的|密封的|打开的|透明的|带盖的)?[^，,]{1,23}?(?:抽屉|柜|箱|盒|匣|包)(?:子)?(?:里|内|中))$/u.exec(line);
        const obscured=/^(?:the |an? )?(.{1,36}?) (?:is |lies |sits |stands )(?:hidden |kept |stored |locked |visible )?(inside|in|behind|under) (?:the |an? )?(.{1,46})$/iu.exec(line);
        if(cn||zhInside||obscured){
            const item=plain(cn?cn[2]:zhInside?zhInside[1]:obscured[1]);
            const position=cn?cn[1]:zhInside?zhInside[2]:obscured[2]+' '+obscured[3];
            const container=cn||zhInside?position.replace(/(?:里|内|中)$/u,''):plain(obscured[3]);
            if(!/^(?:I|we|she|he|they|the door|门)$/iu.test(item))emit({type:'object',place:room,object:item,position,container});
        }
    }
    return facts;
}
