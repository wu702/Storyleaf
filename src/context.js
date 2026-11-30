import {readerText} from './author.js';
import {ownTurnUtterance,spokenInput} from './attribution.js';
import {requestsPlayerReply} from './voice.js';
import {inward,focusedAnswer} from './interior.js';
import {knowledgeAnswer} from './decision.js';
import {references,characterSituation,sharingGuidance,accountGuidance} from './situation.js';
export {references,useWording,completeUtterance} from './situation.js';

export const continuity='人物离场后，须有返场依据才可在场行动。房间结构、固定设施和能被听见或看到的事以当前地点、角色卡及命中世界书为据；缺少依据时从已知物件和人物自身行动接写。从当前现场接写。接在已完成的动作之后，以有据的最新时点、在场者、物品持有和未完约定为起点。只知钟次时保留钟次，开场设定不能当作当前进度。人物可以在此刻做出新的动作。叙述谁一贯怎样、先前站在哪里、某项手续历来怎样办理，需要已有见闻；只有此刻可见时，就写此刻。人物按各自职责、能力和打算行动，从亲历、确实听到的转告和逐步相处中改变判断。托付和许可沿用原有对象、事项及条件。人物的偏好跟随适用情境，单次举动只说明当时。信任、亲密和边界可以并存，方向各有依据，许可只限原事项。';
export const sceneWriting='顺着玩家当下的要求和人物自己的声音写。简单问答可以直接答，转场、碰撞或关系变化可以随现场展开。篇幅、节奏以及对白、动作和细节的比重由这一幕决定。人物有自己的关注点与取舍。面对在意的人、陌生人或旁观者，称呼、停顿、坦白到什么程度可以不同。玩家尚未作出的重要选择留给玩家。';
export const asksSource=text=>/(?:消息来源|从谁|谁.{0,5}告诉|听谁|谁那里得知|怎么知道的|who told|how did you (?:learn|hear))/iu.test(text);
export const asksVerbatim=text=>/(?:逐字|原话|完整(?:答话|台词|发言)|verbatim|exact words)/iu.test(text);

// A verified source span may contain narration around a line of dialogue.
export function evidenceLabel(note) {
    return [note.kind, note.speaker && '发言人 '+note.speaker,
        note.target && '对象 '+note.target, note.condition && '情境 '+note.condition,note.knowledge].filter(Boolean).join(' · ');
}
export function speechAnchor(floor,start) {return '第'+floor+'楼·'+start;}
function speechGroups(lines,lastFloor,identified) {
    const groups=new Map(),unidentified=[];
    for (const r of [...lines].sort((a,b)=>b.floor-a.floor || a.start-b.start)) {
        // Old ledgers have no explicit name assessment. Only established chat
        // identities can be grouped with confidence; keep other labels per span.
        const named=r.speakerNamed ?? identified.has(r.speaker);
        if (named && !groups.has(r.speaker)) groups.set(r.speaker,[]);
        const group=named?groups.get(r.speaker):unidentified;
        const label=(lastFloor-r.floor<3?'近三楼 · ':'')+speechAnchor(r.floor,r.start)+' · 楼作者 '+r.author+' · '+evidenceLabel(r);
        if (r.gist) {
            group.push('['+label+' · 大意] '+r.gist);
            continue;
        }
        const legacyRumor=!r.knowledge && /(?:听见.*猜测|传闻)/u.test(r.value||'') ? '（旧记事：'+r.value+'）' : '';
        group.push('['+label+'] '+(r.whole?'完整台词「'+r.quote+'」':r.quote)+legacyRumor);
    }
    const output=[...groups].map(([name,entries])=>'发言人 '+name+'\n'+entries.join('\n'));
    if (unidentified.length) output.push('无名或身份待辨（各条独立，保留原称）\n'+unidentified.join('\n'));
    return output;
}
// Narrow a specific recall question only if independent scene/content cues
// identify one visible episode. A shared speaker or floor alone is insufficient.
function recalledSpeech(submitted,lines,viewer,askSource,people,visible=[]) {
    if (!submitted?.user || (!askSource && !/(?:说.{0,5}(?:什么|哪句)|原话|逐字|转述|复述|引述|what.{0,30}say|verbatim|exact words)/iu.test(submitted.text))) return [];
    const query=submitted.text.slice(-1800);
    const names=[...new Set(lines.map(r=>r.speaker).filter(Boolean))];
    const explicit=[...people].filter(name=>{
        if (!name) return false;
        const literal=name.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&');
        return new RegExp('(?:点名|引用|引述|复述|转述)\\s*'+literal+'|'+literal+
            '(?:(?:当面|当时|那时|刚才|先前|是怎么|怎么|的)){1,3}(?:说|交代|答话|回应|原话)', 'u').test(query);
    });
    const speakers=explicit.length?explicit:names.filter(name=>query.includes(name));
    // In a source question the named person may be the interviewer. Use
    // witnessed speech addressed to the viewer, not the questioner's identity.
    const possible=askSource ? lines.filter(r=>r.speaker!==viewer && (r.target===viewer || r.target?.split('、').includes(viewer))) :
        lines.filter(r=>!speakers.length || speakers.includes(r.speaker));
    const namedTopic=askSource && /(?:知道|听说过|听说|听过)([^，。？！?？“”]{2,30}?)(?:吗|么)[？?]/u.exec(query)?.[1]
        ?.replace(/^(?:那道|那个|这个|那件|这件|这条|那个所谓的)/u,'');
    const withoutNames=text=>names.reduce((s,name)=>s.replaceAll(name,' '),text);
    function terms(text) {
        const result=new Set();
        for (const token of withoutNames(text).toLowerCase().match(/[\p{Script=Han}]+|[a-z0-9]+/gu)||[]) {
            if (/^[a-z0-9]/u.test(token)) result.add(token);
            else for(let i=1;i<token.length;i++) result.add(token.slice(i-1,i+1));
        }
        // Scene descriptions often paraphrase the speaking situation even
        // when the words of the grounded quotation are unchanged.
        const detail=withoutNames(text);
        if (/贴耳|耳语|耳边|耳畔|耳旁|低声|悄声|私语|私下|whisper|in private/iu.test(detail)) result.add('@private-speech');
        if (/当众|公开|众人面前|所有人面前|in public|announc/iu.test(detail)) result.add('@public-speech');
        return result;
    }
    const cues=terms(query);
    if (askSource) for (const word of ['知道','告诉','说的','我的','怎么','什么','来源','消息','来的','谁说','当面','听说','有没有','听过','告诉','说了']) cues.delete(word);
    // A reply may contain several quoted turns separated by action. Compare
    // visible evidence from the same floor, and preserve each quote boundary.
    if (!askSource && explicit.length===1 && /完整(?:答话|回答|台词|发言)|整段(?:答话|原话)/u.test(query)) {
        const groups=new Map();
        for (const r of possible) {
            if (!r.whole || !r.quote || r.speaker!==explicit[0] || r.target!==viewer) continue;
            const key=JSON.stringify([r.floor,r.condition||'']);
            if (!groups.has(key)) groups.set(key,[]);
            if (!groups.get(key).some(x=>x.start===r.start)) groups.get(key).push(r);
        }
        const matches=[...groups.values()].map(entries=>{
            const floor=entries[0].floor;
            const context=visible.filter(n=>n.floor===floor && n.kind!=='发言').map(n=>n.quote||n.gist);
            const words=terms([...entries.map(r=>r.quote),...context].join(' '));
            return {entries,score:[...words].filter(t=>cues.has(t)).length};
        }).sort((a,b)=>b.score-a.score);
        if (matches[0]?.score && matches[0].score!==matches[1]?.score) return matches[0].entries.sort((a,b)=>a.start-b.start);
    }
    const ranked=possible.flatMap(r=>{
        const spoken=r.quote||r.gist||'';
        if (namedTopic && !spoken.includes(namedTopic)) return [];
        const detail=terms(askSource?spoken:[r.condition,spoken,r.value].filter(Boolean).join(' '));
        const hits=[...detail].filter(t=>cues.has(t));
        return [{r,score:hits.length}];
    }).sort((a,b)=>b.score-a.score);
    if (!ranked[0]?.score || ranked[0].score===ranked[1]?.score) return [];
    return [ranked[0].r];
}
// A source question asks how the listener knows. A line spoken by the
// informant cannot certify the wording of a different, earlier speaker.
export function heardAccount(r,listener,style) {
    const heading='获知经过：'+listener+'听'+r.speaker+'当面说过下列话。第'+r.floor+'楼，楼作者 '+r.author+
        '，转告时的情境：'+(r.condition||'未注明')+'。';
    if (!r.quote) return heading+' 已核证大意：'+r.gist+'。只可转述。';
    const line=r.quote;
    // Retain both literal pieces. A matching conventional ending may also
    // be meaningful in context; never remove it from a quotation or ledger.
    for (const word of style?.owner===r.speaker?style.phrases:[]) {
        const plain=line.replace(/[。！？.!?]+$/u,'');
        if (!plain.endsWith('，'+word) && !plain.endsWith(', '+word)) continue;
        const start=plain.length-word.length;
        return heading+' '+r.speaker+'这次发言的连续原文分为两段。前段「'+line.slice(0,start)+'」；句末「'+line.slice(start)+
            '」也是'+r.speaker+'卡片中的惯用语。两段都属于本次转告者。';
    }
    return heading+' '+r.speaker+'本人的转告片段「'+line+'」。';
}

function reportedSource(r,listener,names,style) {
    const raw=r.quote||r.gist;
    if (!raw) return heardAccount(r,listener,style);
    const voiced=raw.startsWith(listener+'，') || raw.startsWith(listener+',') ? raw.slice(listener.length+1).trimStart() : raw;
    const prefix=/^\s*([\p{L}〔〕]{1,12}?)(?:刚才|先前|当时|贴耳)?(?:说(?:的是|过)?|告诉我|提到)(?:[:：，,\s]*)/u.exec(voiced);
    const upstream=prefix && prefix[1]!==listener && prefix[1]!==r.speaker && names.includes(prefix[1]) ? prefix[1] : '';
    const message=(upstream?voiced.slice(prefix[0].length):voiced).replace(/[“”‘’「」『』"]/gu,'');
    const plain=message.replace(/[。！？.!?\s]+$/u,'');
    const habitual=style?.owner===r.speaker ? style.phrases.find(phrase=>plain.endsWith('，'+phrase) || plain.endsWith(', '+phrase)) : '';
    const content=habitual ? message.slice(0,message.lastIndexOf(habitual)).replace(/[，,\s]+$/u,'') : message;
    return '获知经过：'+listener+'听'+r.speaker+'当面说过下列话（第'+r.floor+'楼）。'+
        (upstream ? '当面告知者：'+r.speaker+'。'+r.speaker+'将消息归给：'+upstream+'。' : '当面告知者：'+r.speaker+'。')+
        '只用于间接转述的发言内容：'+content;
}
export function storyPrompt(s,session,viewer,inHistory=new Set(),projectedSpeech=[],observations=[],style,turn={}) {
    const focus=session.focus?.trim()||viewer;
    const latest=turn.latest??s.rows.at(-1);
    const question=latest?.user?spokenInput(latest.text,latest.name,focus):'';
    const {refs,partial}=references(s,focus,question,turn.before);
    if (!asksVerbatim(question) && !asksSource(question)) turn.onRecall?.(knowledgeAnswer(question,refs,focus));
    const speech=[...projectedSpeech,...refs.filter(r=>r.kind==='发言' && !inHistory.has(r.id))];
    const discretion=[sharingGuidance(speech,refs),accountGuidance(question)].filter(Boolean).join(' ');
    if (discretion) turn.onDiscretion?.(discretion);
    const lastFloor=(s.rows.at(-1)?.index??-1)+1;
    const identified=new Set(s.rows.slice(-16).map(r=>r.name));
    const people=new Set([...identified,...(s.people?.()||[]),...speech.map(r=>r.speaker)]);
    const asksTime=latest?.user && /几点|什么时刻|哪一刻|何时到|钟次|what time/iu.test(latest.text);
    const clock=asksTime ? refs.filter(r=>r.kind==='时间' && r.quote && !['猜测','说者声称'].includes(r.knowledge))
        .sort((a,b)=>b.floor-a.floor)[0] : undefined;
    const askSource=latest?.user && asksSource(latest.text);
    const recalled=recalledSpeech(latest,speech,focus,askSource,people,refs);
    const exact=latest?.user && asksVerbatim(latest.text);
    // A direction to develop the scene can include a short question in dialogue.
    const developsScene=latest?.user && /(?:续写|接写|继续写|接着写|写接下来|写出接下来|把这一幕写|展开这(?:一|个)?(?:幕|场景)|继续这场|continue (?:the|this) scene|write what happens next)/iu.test(outsideSpeech(latest.text));
    const sourceGuidance=askSource ? (()=>{
        const account=recalled[0];
        const verbatim=exact || /直接引/u.test(latest.text);
        return account ? [
            verbatim?heardAccount(account,focus):reportedSource(account,focus,[...people],style),
            '说到这条消息的来历时，分清本人知道什么、谁当面转告，以及转告者声称消息来自谁。',
            verbatim?'请求逐字时，只引用本视角实际听过的当面告知者，点名后放进引号。上游说者的措辞未经本视角核实。':
                '以自己的口吻间接转述。上游来源只说到证据确立的位置，未知的经过留空。引号内的逐字原话需要对应原文和明确的说者。',
        ] : ['材料没有核定这条消息的获知依据。角色只说自己能知道的部分，未知内容和来源留空。'];
    })() : [];
    if (askSource && !developsScene) {
        return ['按'+focus+'的视角回答这次问到的消息来源。',...sourceGuidance,discretion,continuity,sceneWriting].filter(Boolean).join('\n');
    }
    if ((recalled.length || exact) && !developsScene) {
        const quote=recalled.length>1 ? '同一次答话中，可逐字核对的各段依次为：'+recalled.map(r=>'“'+r.quote+'”').join('、')+'。照录时保留每段的边界，人物自己的解释另写。' : recalled[0]?.whole ? '愿意直接引用时，引号中的文字逐字照录：“'+recalled[0].quote+'” 人物自己的称呼、习语及解释放在引语外。' :
            '当前材料没有可逐字核对的完整台词。可以说明记不准，只在材料确有对应大意时转述。连大意也未核实时，可直接告诉对方自己记不确切。不要从人物卡的习惯、示例或别人的话推回这一次回答。';
        return [recalled.length?'这次问的是下列场合发生的那次发言。按'+focus+'的知情和口吻回答。':'按'+focus+'的知情和口吻回答所问的发言。',
            ...speechGroups(recalled,lastFloor,identified),
            !exact && '可用自己的话说清此句的意思，并点名当时实际说话的人。',
            quote,
            '回答围绕所问的这次发言，其他世界设定和秘密各守其知情范围。',
            discretion,continuity,sceneWriting].filter(Boolean).join('\n');
    }
    const situation=characterSituation(s,focus,question,{before:turn.before,other:latest?.name===focus?'':latest?.name,
        precise:focusedAnswer(question) && !developsScene,material:{refs,partial}});
    const guide=[situation.expression,situation.inquiry].filter(Boolean).join('\n');
    turn.onExpression?.(guide);
    return [continuity,sceneWriting,guide,discretion,...sourceGuidance,
        '以下是'+focus+'可引用的观察，按标注的楼和条件理解。转述只代表有人这样说过。其他同场人物各有知情范围。旧楼只证明当时的观察，私下叙述不可代作本人物亲历。',
        partial && '本次检索仅覆盖部分材料，未知处保留不确定。',
        speech.length && '历史方括号标示已核证的连续原文片段。楼作者负责写下这一楼，实际发言按各片段标注。回想时对准所问的人、听者与场合；愿意直接引用就忠实引用其中的台词，转述保留原意和说者。若决定按要求逐字复述，有完整台词标记时把对应整句原样放进对白，勿只摘答案词却称它为整句。标作大意的材料只可转述。近三楼表示对话距离，记得多清楚仍看剧情时间、注意与复述经历。人物可以保密；遗忘、没听清或混淆需在剧情中有依据。直接写角色回应，不抄标注。',
        ...speechGroups(speech,lastFloor,identified),...observations,
        ...refs.flatMap(r=>{
            if (r.kind==='发言' || inward(r) || r.kind==='判断') return [];
            if (inHistory.has(r.id)) return r.currentChange ? ['第'+r.floor+'楼目前的'+r.kind+'：'+r.statement] : [];
            return ['第'+r.floor+'楼（楼作者 '+r.author+' · '+evidenceLabel(r)+'）'+(r.gist?'大意：'+r.gist:
                (r.currentChange?'目前的'+r.kind+'：':'')+r.statement+'；原文「'+r.quote+'」')];
        }),
        refs.some(r=>['物品','时间','约定'].includes(r.kind)) && '同一物品、进度或钟次的旧楼与新楼不一致时，按当前人物确实可知的最近一楼回答。已归还的物品按归还后的持有人答；未完的条件仍待办。',
        asksTime && (clock?'最近的已知时间（第'+clock.floor+'楼）：「'+clock.quote+'」。回答时间时，保留原文的钟次或其他时间界限，别略掉“第几声”或另推钟点。':
            '所问的时间缺少直接依据时，说自己不清楚。')].filter(Boolean).join('\n');
}
function excerpt(value,limit) {
    const text=String(value||'').trim();
    if (text.length<=limit) return text;
    const prefix=text.slice(0,limit);
    const stop=Math.max(...['。','！','？','!','?','\n','. '].map(end=>prefix.lastIndexOf(end)));
    return stop<0?'':prefix.slice(0,stop+1).trim();
}
export function outsideSpeech(text) {
    return text.replace(/“[^”]*(?:”|$)|「[^」]*(?:」|$)|『[^』]*(?:』|$)|"[^"]*(?:"|$)/gu,'');
}
// Infer grammar locally. Only the grammatical labels may cross a knowledge boundary.
const action=/^(?:轻轻|慢慢|轻声|低声|下意识|只是|终于|又|便|正|也|先|忽然|仍|刚|还|就|已经|没有|没|才)*(?:把|将|朝|向|在|从|望|盯|挪|停|捏|拉|伸|垂|抿|靠|握|接|抬|点|笑|想|感到|觉得|知道|站|伸|收|看|走|坐|转|问|说|递|拿|扶|等|听|交|进|到|留|答|推|摸|压|摇|低|退|张|打量|合上|放|踮|顺着|侧过|开口)/u;
function grammar(text,owner,other) {
    const prose=outsideSpeech(text).trim();
    if (!prose || /^(?:[（(]\s*)?(?:请(?:用|写|代写)|用.{0,8}的口吻|please\s+write)/iu.test(prose)) return {};
    const subjects=[...new Set([owner,other,'我','你','她','他'].filter(Boolean))];
    const starts=prose.split(/[。！？，、；;,.!?\n]/u).map(s=>s.trim()).filter(Boolean);
    const leads=starts.map(part=>subjects.find(w=>part.startsWith(w) && action.test(part.slice(w.length)))).filter(Boolean);
    const lead=leads.includes(owner)?owner:leads.includes('我')?'我':leads[0];
    if (!lead) {
        const en=/^(I|You|She|He|They)\s+(?:quietly\s+|slowly\s+)?(?:am|are|is|was|were|have|has|had|look|turn|take|put|hold|reach|stand|step|lift|walk|wait|ask|say|nod|[a-z]+ed)\w*\b/iu.exec(prose);
        if (en) {
            const form=en[1].toLowerCase();
            return {self:form==='i'?'first':form==='you'?'second':'third',lead:en[1],forms:[en[1]],address:/\byou\b/iu.test(prose)};
        }
        if (owner && prose.startsWith(owner) && /^(?:[はが]|\s+(?:looks?|turns?|takes?|puts?|holds?|asks?|[a-z]+ed)\b)/iu.test(prose.slice(owner.length))) {
            return {self:'third',lead:owner,forms:[owner]};
        }
    }
    const self=lead==='我'?'first':lead && (lead===owner || lead==='她' || lead==='他')?'third':lead==='你'?'second':
        !lead && action.test(starts[0]||'')?'omit':undefined;
    const address=prose.startsWith('你') || /(看着|望向|望着|问|对|向|朝|给|等|看了|握住|递给|拉住|身旁的)你|你的|你(?:也|在|正|仍|还|站|坐|看|抬|说)/u.test(prose);
    const forms=subjects.filter(w=>prose.includes(w));
    return {self,address,forms,lead};
}
export function writingFrame(rows,player,character) {
    let user,actor;
    const tail=rows.slice(-13);
    for (let i=tail.length-1;i>=0;i--) {
        const row=tail[i];
        if (!row.user && tail[i-1]?.user && requestsPlayerReply(tail[i-1].text,player)) continue;
        if (row.user ? user || row.name!==player : actor || row.name!==character) continue;
        const g=grammar(row.text,row.name,row.user?character:player);
        if (!g.self && !outsideSpeech(row.text).trim() && /[我你]/u.test(row.text)) {
            g.dialogue=true;g.address=row.text.includes('你');
        }
        if (!g.self && row.user && ['first','second','third','omit'].includes(row.narration)) g.self=row.narration;
        if (g.self || g.dialogue) {
            const found={...g,floor:row.index+1};
            if (row.user) user=found; else actor=found;
        }
        if (user && actor) break;
    }
    // Alternating I/you turns switch speakers. A stable second-person player
    // narrative (you/she) keeps the original narrator when the player acts.
    const exchange=(actor?.self==='first' || actor?.dialogue) && actor.address;
    const counterpart=exchange?'first':actor?.address && ['second','third'].includes(actor.self)?'second':undefined;
    const pov=user?.self||counterpart||
        (actor?.self==='third'?'third':undefined);
    const styles={first:'第一人称',second:'第二人称',third:'第三人称',omit:'省略主语'};
    const terms=entry=>entry?.forms?.length?'。原文使用的称呼有'+entry.forms.join('、'):'';
    const actorLead=actor?.lead;
    const actorForm=actor?.self==='third' && actorLead?'。第一处角色行动用“'+actorLead+'”起句，指'+character+'，接角色自己的动作':
        actor?.self==='second'?'。旁白用“'+(actorLead||'你')+'”起句写'+character+'自己的动作。对白中称呼听者时随说话人换位':
        actor?.self==='omit'?'。角色动作以动词起句，省略姓名和人称主语，随后接台词':'';
    const characterVoice=actor?(actor.dialogue?'最近角色以直接对白接话':'最近角色叙述采用'+styles[actor.self])+actorForm+terms(actor)+'。':'';
    const subject=pov==='third' && user?.lead?'，沿用“'+user.lead+'”指玩家。'+
        (user.lead===player?'以姓名引出玩家动作，后续自然省略或用代词':'玩家动作优先用原代词，另一人可称“'+character+'”消歧'):'';
    const playerVoice=pov?'玩家行动采用'+styles[pov]+subject+(pov==='first' && (exchange || user?.address)?'，以“你”称呼对方':'')+terms(user || actor)+'。':'';
    return {pov,characterVoice,playerVoice,playerSubject:user?.lead};
}
export function playerSamples(s,player,before=Infinity) {
    const samples=[];
    for (const owner of s.rows.slice(-16).reverse()) {
        for (const n of s.records[owner.id]?.notes||[]) {
            const r=s.lookup(n.source);
            if (inward(n) || n.kind==='判断' || owner.index>=before || !r?.user || r.name!==player || (n.speaker ? n.speaker!==player : n.subject!==player)) continue;
            if (!s.visible(n.id,player,before) || !Number.isInteger(n.quoteStart) ||
                !r.text.startsWith(n.quote,n.quoteStart) || !n.quote || n.quote.length>240) continue;
            if (!samples.some(x=>x.floor===r.index+1)) samples.push({floor:r.index+1,text:n.quote});
            if (samples.length===3) return samples;
        }
    }
    return samples;
}
// Extract authored identity fields without carrying biographies or example scenes
// into another actor's request. Unlabelled details require a witnessed scene.
export function sharedCardFields(fields,owner) {
    const text=[fields.description,fields.personality,fields.scenario].map(readerText).filter(Boolean).join('\n');
    const facts=[];
    for (const line of text.split(/[\n。；]/u).map(s=>s.trim())) {
        const field=/^(?:[-*]\s*)?(性别|年龄|代词|人称|称谓)\s*[:：]\s*(女|男|女性|男性|成年|未成年|成年人|\d{1,3}[岁歳]?|她|他|它|她\/她|他\/他)(?=$|[，,\s])/u.exec(line);
        if (field) facts.push(field[1]+'：'+field[2]);
        const language=/^(?:[-*]\s*)?(国籍|母语|语言|说话语言|Nationality|Native language|Languages?)\s*[:：]\s*([\p{L}][\p{L} /、・-]{0,30})$/iu.exec(line);
        if (language) facts.push(language[1]+'：'+language[2]);
        const subject=line.startsWith(owner)?line.slice(owner.length):line;
        if (/^(?:[（(]?已成年[）)]?|是成年人|为成年人|成年人|未成年|尚未成年)$/u.test(subject)) facts.push(subject);
        if (/^(?:公开设定|公开布局|公开场景)[:：]/u.test(line) && line.length<=240) facts.push(line);
    }
    return [...new Set(facts)].join('。');
}
export async function candidateContext(c,s,_legacyDirector,direction='',world=[]) {
    const fields=c.getCharacterCardFields?.()||{};
    const tail=s.rows.slice(-2);
    const last=tail.at(-1);
    const turns=tail.filter((row,i)=>row===last || (i===0 && row.user && !last.user));
    const sourceIds=new Set(turns.map(row=>row.id));
    const notes=turns.flatMap(row=>s.records[row.id]?.notes||[]);
    const priority=notes.filter(n=>sourceIds.has(n.source) && n.mode==='event' &&
        ['行动','发言'].includes(n.kind) && s.visible(n.id,c.name1)).map(note=>({note,score:1}));
    const found=references(s,c.name1,direction,Infinity,priority);
    const prompt=[last?.user && last.name===c.name1?last.text:'',direction].filter(Boolean).join(' ');
    const situation=characterSituation(s,c.name1,prompt,{other:c.name2,material:found,precise:focusedAnswer(prompt)||asksSource(prompt)||asksVerbatim(prompt)});
    const refs=found.refs.filter(r=>!inward(r) && r.kind!=='判断'),partial=found.partial;
    const frame=writingFrame(s.rows,c.name1,c.name2);
    // The player may also write omniscient third-person prose. Use only verified
    // spans even for player-authored history; preserve the actual speaking order.
    const floors=new Set(s.rows.slice(-8).map(row=>row.index+1));
    const recent=refs.filter(r=>floors.has(r.floor)).sort((a,b)=>a.floor-b.floor).map(r=>r.floor);
    const afterFloors=turns.map(r=>r.index+1);
    const own=turns.find(row=>row.user && row.name===c.name1);
    // Short, standalone player dialogue can have no ledger entry (also in
    // existing chats). Never copy a mixed narrative or infer a listener.
    if (own && s.mayUseOwnLine?.(own.id)) {
        const line=ownTurnUtterance(own);
        const start=line?own.text.lastIndexOf(line):-1;
        const covered=notes.some(n=>n.source===own.id && (!Number.isInteger(n.quoteStart) ||
            (n.quoteStart<start+line.length && start<n.quoteStart+n.quote.length)));
        if (line && line.length<=240 && !covered && readerText(own.text)===own.text) {
            refs.unshift({kind:'发言',mode:'event',floor:own.index+1,author:own.name,speaker:own.name,
                start,whole:true,quote:line,knowledge:'说者声称'});
        }
    }
    // Spend the existing material budget on the end of the exchange first.
    const leadIds=new Set(situation.routes.map(route=>route.id));
    refs.sort((a,b)=>Number(afterFloors.includes(b.floor))-Number(afterFloors.includes(a.floor)) ||
        Number(leadIds.has(b.id))-Number(leadIds.has(a.id)));
    const words=(s)=>new Set(s.match(/[\p{Script=Han}]{2,}|[a-z]{3,}/giu)?.flatMap(w=>w.length<3?[w]:Array.from(w.slice(1),(_,i)=>w.slice(i,i+2)))||[]);
    const query=words([direction,...refs.slice(0,6).map(n=>n.statement||n.quote)].join(' '));
    const ranked=world.map(entry=>{
        const text=String(entry.text||'');
        const relevance=line=>[...words(line)].filter(w=>query.has(w)).length;
        const score=relevance(text);
        return {entry:{...entry,text},score};
    }).sort((a,b)=>b.score-a.score).map(r=>r.entry);
    const {inquiry,expression}=situation;
    const packet={...(inquiry?{inquiry}:{}),...(expression?{expression}:{}),exchangeTurns:turns.map(row=>({floor:row.index+1,author:row.name,role:row.user?'玩家':'角色'})),afterFloors,recent,current:refs.map(({id,...reference})=>reference),partial,memory:[],player:c.name1,character:c.name2,actor:c.name1,
        addressing:frame.playerVoice || undefined,playerWriting:{owner:c.name1,narration:frame.pov,...(frame.pov==='third' && frame.playerSubject ? {subject:frame.playerSubject} : {}),samples:playerSamples(s,c.name1)},persona:excerpt(readerText(fields.persona),2400),
        authorReference:{owner:c.name2,character:sharedCardFields(fields,c.name2),voice:excerpt(readerText(fields.personality),900),
            setting:'',example:'',world:ranked},
        knowledge:'只从本视角证据采用旧事。沿用玩家自己的口吻，根据其可见的关系和态度变化接话。角色卡口吻属于该角色。'+[sharingGuidance([],found.refs),accountGuidance(prompt)].filter(Boolean).join(' ')};
    return fitCandidate(c,packet);
}



async function fitCandidate(c,packet) {
    // Budget the material before adding the candidate/review instructions.
    // Count locally with a conservative byte ceiling before asking the host tokenizer.
    const cap=Math.min(c.getTokenCountAsync?4000:1800,Math.max(128,Math.floor((Number(c.maxContext)||8192)/3)));
    const ref=packet.authorReference;
    // Tokenization can cross the mobile WebView bridge. After an over-budget
    // measurement, wait until enough bytes have been dropped to try again.
    let nextProbe=cap*5,probes=0;
    const encoder=new TextEncoder();
    while (true) {
        const serialized=JSON.stringify(packet);
        const bytes=encoder.encode(serialized).length;
        if (bytes<=cap) break;
        if (bytes<=nextProbe && probes<3 && c.getTokenCountAsync) {
            probes++;
            nextProbe=0;
            try {
                const count=await c.getTokenCountAsync(serialized,0);
                if (Number.isFinite(count) && count>0) {
                    if (count<=cap) break;
                    nextProbe=Math.floor(bytes*cap/count);
                }
            } catch { /* The byte ceiling also works offline. */ }
        }
        if (ref.example) ref.example='';
        else if (ref.world.some(w=>w.text?.length>240)) {
            const largest=ref.world.reduce((a,b)=>a.text.length>b.text.length?a:b);
            largest.text=excerpt(largest.text,Math.ceil(largest.text.length/2));
            packet.partial=true;
        } else if (ref.world.length>2) {ref.world.pop();packet.partial=true;}
        else if ([packet.persona,ref.character,ref.setting].some(t=>t.length>110)) {
            const [obj,key]=[[packet,'persona'],[ref,'character'],[ref,'setting']].sort(([a,x],[b,y])=>b[y].length-a[x].length)[0];
            obj[key]=excerpt(obj[key],Math.max(100,Math.ceil(obj[key].length/2)));
            packet.partial=true;
        } else if (ref.world.length>1) {ref.world.pop();packet.partial=true;}
        else if (ref.world[0]?.text.length>90) {
            ref.world[0].text=excerpt(ref.world[0].text,80);packet.partial=true;
        } else if (packet.current.length>2) {
            packet.partial=true;
            packet.current.splice(Math.ceil(packet.current.length/2));
            packet.recent=packet.recent.filter(f=>packet.current.some(r=>r.floor===f));
        } else if (packet.inquiry) {delete packet.inquiry;packet.partial=true;}
        else if (ref.world.length) {ref.world=[];packet.partial=true;}
        else if (packet.expression) {delete packet.expression;packet.partial=true;}
        else if (packet.playerWriting.samples.length) packet.playerWriting.samples.pop();
        else if (ref.voice) ref.voice='';
        else if (packet.current.length) {packet.current.pop();packet.recent=packet.recent.filter(f=>packet.current.some(r=>r.floor===f));packet.partial=true;}
        else if (packet.persona || ref.character || ref.setting) {packet.persona='';ref.character='';ref.setting='';packet.partial=true;}
        else throw Error('当前上下文预算过小，放不下候选的基本视角材料。');
    }
    return packet;
}

