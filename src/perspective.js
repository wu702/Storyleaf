import {exchangeRows,immediateScene} from './exchange.js';
import {characterWriting} from './author.js';
import {writingCardFields} from './map-writing.js';
import {sharedProgress} from './progress.js';
import {allowedLore,referenceMapEntry} from './lore.js';
export {allowedLore} from './lore.js';
import {inward} from './interior.js';
import {traceRows,sentTrace,makeWireReceipt,wireSourceLabels} from './evidence.js';
import {spokenInput,needsSceneRead,remoteSpeech,sourceAllows} from './attribution.js';
import {characterPhrases,languageGuide} from './voice.js';
import {scopedJudgment} from './journal.js';
import {NS,storyText,views} from './state.js';
import {observedPlaces} from './spatial-observations.js';
import {locationTerms} from './scene-locations.js';
import {routeQuestion} from './geography.js';
import {relationEvidence} from './context.js';
import {taskLanguage} from './task-language.js';
import {storyPrompt,bodyIntent,displacedByTransfer,currentThoughts,currentTurnTerms,currentScene,sceneReferences,evidenceLabel,completeUtterance,playerSamples,useWording,writingFrame,instructedMode,addressInstruction,addressGuide,asksVerbatim,asksSource,outsideSpeech} from './context.js';

const wireBytes=s=>new TextEncoder().encode(s).length;
const wording=text=>text.replace(/[。.!！\s]+$/u,'');

export function perspective(store,host) {
    let sentLength=0,epoch=0,receipt=null,reading=null;
    function clearTrace(){receipt=null;reading=null;}
    function invalidate() {sentLength=0;epoch++;}
    function begin(dry=false,writeAs,hostActor) {
        if (!store.active()) return null;
        if (!dry) {invalidate();receipt=null;}
        const session=store.current(), c=host.context();
        const focus=session.focus?.trim()||c.name2, viewer=writeAs||hostActor||focus, player=c.name1, generation=epoch;
        const materials=[],origins=[];
        let writingSamples=[],setup={},scanHistory=[];
        function current() {
            return generation===epoch && store.current()===session && player===host.context().name1 &&
                (hostActor?hostActor===host.context().name2:focus===(session.focus?.trim()||host.context().name2));
        }
        return {
            assertCurrent() {if (!current()) throw Error('发送前故事或视角已改变，请重试。');},
            get writingSamples() {return writingSamples;},
            get scanHistory() {return scanHistory;},
            get setup() {return setup;},
            accept(entry) {
                if (!current()) {if (dry) return false;throw Error('世界书扫描期间故事或视角已改变，请重试。');}
                return !referenceMapEntry(entry) && allowedLore(entry,viewer,[player,c.name2,viewer]);
            },
            project(history,submitted,replacing=false) {
                if (!current()) {if(dry) return [];throw Error('正文组装期间故事或视角已改变，请重试。');}
                const tail=c.chat.at(-1);
                const replacingLast=replacing && tail && !tail.is_user;
                const before=replacingLast?c.chat.length-1:Infinity;
                const snap=store.snapshot(replacingLast), available=new Map(), included=new Set(), output=[],speech=[],observations=[];
                const latest=snap.rows.findLast(row=>row.index<before);
                const visibleInput=latest?.user?spokenInput(latest.text,latest.name,viewer):'';
                const intent=writeAs?'scene':bodyIntent(visibleInput);
                let focused=viewer!==player && ['promises','progress'].includes(intent)
                    ?sharedProgress(snap,viewer,player,visibleInput,intent,before):null;
                const fields=writingCardFields(c.getCharacterCardFields?.()||{},viewer);
                const frame=writingFrame(snap.rows,c.name1,c.name2,fields.mesExamples,before,snap.voiceRevision);
                const override=writeAs===player && (instructedMode(visibleInput,player,c.name2,player,true)?.self || session.playerPov);
                const role=override && override!=='follow' && views[override]?views[override][1]:
                    viewer===player?frame.playerVoice:viewer===c.name2?frame.characterVoice:'';
                const address=viewer===player && (override && override!=='follow'?override:frame.pov)!=='second' && (addressInstruction(visibleInput) ||
                    (['you','third'].includes(session.playerAddress)?session.playerAddress:frame.playerAddress));
                const selected=sceneReferences(snap,viewer,visibleInput,before);
                const located=immediateScene(snap,viewer,player,c.name2,before,visibleInput);
                if (intent==='opening-place' || intent==='recipient') {
                    const refs=relationEvidence(snap,viewer,visibleInput,[...located,...selected.refs],player,c.name2,before).slice(0,6);
                    const en=taskLanguage([visibleInput])==='en';
                    const lead=intent==='recipient'?(en?'Witnessed handoff':'亲历的交付'):(en?'At the first meeting':'初见的情景');
                    const terms=refs.length?lead+' · '+refs.map(r=>r.quote+(r.holder?(en?' → recipient ':' → 接手人 ')+r.holder:'')).join(' / '):
                        (en?'The available evidence does not settle this question. Answer within what you witnessed.':'可见原文尚未证实所问细节。只按自己知道的情况回答。');
                    focused={refs,terms};
                }
                if (focused) materials.push(...focused.refs);
                const clockItem=n=>n.kind==='时间' || /(?:\d+[：:]\d{2}|几点|[一二两三四五六七八九十\d]+(?:点(?:钟|半)?|声(?:钟|铃)))/u.test(n.quote||n.gist||'');
                if (intent==='clock') selected.refs=selected.refs.filter(clockItem);
                const scene=currentScene(snap,viewer,player,c.name2,before,visibleInput,selected,located);
                const currentClock=/第[一二两三四五六七八九十\d]+声(?:钟|铃)/u.test(outsideSpeech(visibleInput)) ||
                    selected.refs.some(n=>n.kind==='时间' && ['世界事实','直接见闻','当面转告'].includes(n.knowledge)) ||
                    (!!fields.scenario && /钟|钟盘/u.test(fields.scenario) && snap.rows.length>2 &&
                        snap.select(viewer,'钟次 时间',before).some(({note})=>note.kind==='时间' && ['世界事实','直接见闻','当面转告'].includes(note.knowledge)));
                const transfers=scene.filter(r=>r.holder && r.floor===latest?.index);
                const selectedIds=new Set(selected.refs.map(n=>n.id).filter(Boolean));
                const near=new Set(exchangeRows(snap.rows,before).map(r=>r.id));
                const thoughts=intent==='clock'||focused?[]:currentThoughts(snap,viewer,before);
                materials.push(...thoughts);
                const question=[visibleInput,...scene.slice(0,6).map(r=>r.quote||r.gist)].filter(Boolean).join(' ');
                const profile=viewer===player?{persona:fields.persona}:viewer===c.name2?{description:fields.description,personality:fields.personality}:{};
                const note=snap.cue==='due'?session.foreshadow?.text:'';
                const represented=new Set();
                setup={turnWriting:['本轮执笔：'+viewer+'。',role,address && addressGuide(address,c.name2),...thoughts.map(n=>'第'+n.floor+'楼'+viewer+'自己的心声：'+n.quote+'。由本人决定是否表达。'),languageGuide(snap.rows.slice(-7).filter(r=>r.index<before),'body',viewer),
                    snap.writing?.customBody && snap.writing.bodyStyle && '玩家指定的正文文风：'+snap.writing.bodyStyle+'。',
                    note && '本条正文要求：'+note].filter(Boolean).join(' '),
                    terms:focused?focused.terms:currentTurnTerms(snap,viewer,intent==='clock'?scene.filter(clockItem):scene,before,represented,visibleInput,r=>materials.push(r)),
                    profile:intent==='clock'||focused?'':characterWriting(profile,viewer,viewer===player?c.name2:player,question),
                    bodyTokens:snap.writing?.customBody?snap.writing.bodyTokens:undefined,currentClock,verbatim:asksVerbatim(visibleInput),sourceQuestion:asksSource(visibleInput)};
                if (intent==='proposal') setup.terms+='\n'+player+'正在提出请求，尚待'+viewer+'答复。';
                if (focused) setup.terms+='\n'+locationTerms(snap.sceneAt?.(viewer,before),taskLanguage([visibleInput])==='en');
                if (intent==='pledge') setup.terms+='\n'+player+'刚作出承诺，实际履行另以行动为据。';
                for (const [key,label] of [['description','描述'],['personality','性格'],['scenario','场景'],['system','主提示'],['jailbreak','历史后提示'],['charDepthPrompt','深度提示'],['persona','玩家设定']]) {
                    if (fields[key]) origins.push({text:fields[key],source:key==='persona'?label:'角色卡 · '+label});
                }
                const input=latest?.user ? c.chat[latest.index] : null;
                const submittedHere=input && input===submitted;
                const marker=input?.extra?.[NS]?.submitted;
                // Replay the exact user input already sent to this role. Older
                // chats, edits and changes of perspective use verified spans.
                const authorized=submittedHere || (replacing && marker?.session===session.id && marker.viewer===viewer &&
                    marker.revision===latest.rev && marker.actor===c.name2 && marker.delegated===!!writeAs);
                if (submittedHere && !dry) input.extra[NS].submitted={session:session.id,viewer,revision:latest.rev,actor:c.name2,delegated:!!writeAs};
                if (writeAs) writingSamples=playerSamples(snap,viewer,before);
                // Notes on a preceding user turn belong to the owner reply.
                for (const owner of snap.rows.slice(-16)) {
                    const notes=snap.records[owner.id]?.notes||[];
                    for (const n of notes) {
                        if (focused || ((!near.has(n.source) || intent==='clock') && !selectedIds.has(n.id))) continue;
                        if (!snap.visible(n.id,viewer,before) || scopedJudgment(n) || inward(n) || n.kind==='判断') continue;
                        const row=snap.lookup(n.source), raw=row && c.chat[row.index];
                        if (displacedByTransfer(n,transfers,row?.index)) continue;
                        if (!raw || storyText(raw)!==row.text || raw.extra?.storyleaf?.id!==row.id ||
                            !Number.isInteger(n.quoteStart) || !row.text.startsWith(n.quote,n.quoteStart)) continue;
                        if (n.mode==='state' && !snap.currentAt(n.id,viewer,before)) continue;
                        if (!useWording(n,snap.rows.at(-1).index-row.index)) continue;
                        if (!available.has(row.id)) available.set(row.id,new Map());
                        const spans=available.get(row.id);
                        const key=JSON.stringify([n.quoteStart,n.quote]);
                        if (!spans.has(key)) spans.set(key,{start:n.quoteStart,quote:n.quote,notes:[]});
                        spans.get(key).notes.push(n);
                    }
                }
                const immediate=focused?[]:[...scene,...located.filter(r=>!scene.some(n=>n.floor===r.floor && n.start===r.start))]
                    .filter(r=>intent!=='clock' || clockItem(r));
                let remaining=3200,submittedRoute=[];
                for (const m of history.slice(-16).reverse()) {
                    const id=m.extra?.storyleaf?.id;
                    const row=id && snap.lookup(id);
                    if (!row || row.index>=before || !row.name || row.user!==!!m.is_user || m.name!==row.name) continue;
                    const raw=c.chat[row.index];
                    if (raw?.extra?.storyleaf?.id!==id || storyText(raw)!==row.text) continue;
                    const parts=[];
                    // A submitted speech is addressed to the writer. Describing
                    // a private movement on that floor does not transmit it.
                    const seesInput=snap.sceneAllows?.(row,viewer,0,row.text.length,before)!==false;
                    const reportsRoute=routeQuestion(row.text) && observedPlaces(row,[player,c.name2],snap.previousRow?.(row))
                        .some(n=>n.spatial.type==='route' && n.spatial.access!=='unknown');
                    const sentRemotely=authorized && raw===input && remoteSpeech(row).filter(n=>n.target===viewer && sourceAllows(row,viewer,n.start,n.quote.length));
                    if (sentRemotely?.length && snap.mayUseOwnLine(row.id)) {
                        for (const remote of sentRemotely) {
                            parts.push('['+remote.channel+' · '+remote.speaker+' → '+remote.target+'] '+remote.quote);
                            materials.push({floor:row.index,start:remote.start,quote:remote.quote,reason:'发送给执笔人的远程发言'});
                        }
                    } else if (authorized && raw===input && !needsSceneRead(row.text) && (seesInput||reportsRoute) && snap.mayUseOwnLine(row.id)) {
                        const publicText=spokenInput(row.text,row.name,viewer);
                        if (publicText) {
                            parts.push(publicText);materials.push({floor:row.index,quote:publicText,reason:'本次实发给执笔人物的文字'});
                            if (routeQuestion(publicText)) submittedRoute=observedPlaces(row,[player,c.name2],snap.previousRow?.(row)).filter(n=>
                                n.known.includes(row.name) && n.spatial.type==='route' && n.spatial.access!=='unknown' && publicText.includes(n.quote));
                        }
                    }
                    else {
                        const spans=[...(available.get(id)?.values()||[])];
                        for(const item of immediate.filter(n=>n.floor===row.index && n.quote)) {
                            if(!spans.some(span=>span.start===item.start && wording(span.quote)===wording(item.quote))) {
                                spans.push({start:item.start,quote:item.quote,notes:[item]});
                            }
                        }
                        spans.sort((a,b)=>a.start-b.start || b.quote.length-a.quote.length);
                        const walked=routeQuestion(visibleInput)?observedPlaces(row,[player,c.name2,viewer],snap.previousRow?.(row))
                            .filter(n=>n.spatial.type==='route' && n.spatial.from && n.spatial.to && n.known.includes(viewer)):[];
                        let routeEnd=-1;
                        for (const span of spans) {
                            if (snap.sceneAllows?.(row,viewer,span.start,span.quote.length,before)===false) continue;
                            // Keep a complete witnessed itinerary once. Shorter
                            // reader pieces inside that same source range add no
                            // new narrative. Attributed speech keeps its speaker.
                            if (span.start+span.quote.length<=routeEnd && span.notes.every(n=>!n.speaker && !n.partialHearing &&
                                !['猜测','说者声称','当面转告'].includes(n.knowledge) && n.kind!=='发言')) continue;
                            const labels=[...new Set(span.notes.map(evidenceLabel))].join(' / ');
                            const fragment='[第'+(row.index)+'楼 · 楼作者 '+row.name+' · '+labels+'] '+span.quote;
                            const size=wireBytes(fragment);
                            if (size>remaining) continue;
                            const spoken=span.notes.filter(n=>n.kind==='发言');
                            if (spoken.length) {
                                // Keep archival markup out of the assistant's example replies.
                                for (const n of spoken) speech.push({kind:n.kind,knowledge:n.knowledge,speaker:n.speaker,speakerNamed:n.speakerNamed,
                                    target:n.target,condition:n.condition,value:n.value,whole:completeUtterance(row.text,span.start,span.quote),floor:row.index,author:row.name,start:span.start,quote:span.quote});
                            } else if (writeAs || span.notes.some(n=>n.partialHearing || n.speaker || n.knowledge==='猜测' || n.knowledge==='说者声称')) {
                                observations.push(fragment);
                            } else if (!parts.some(p=>wording(p)===wording(span.quote))) parts.push(span.quote);
                            materials.push({...span.notes[0],floor:row.index,start:span.start,quote:span.quote});
                            if (span.notes.some(n=>n.spatial?.type==='route' && n.spatial.from && n.spatial.to &&
                                ['世界事实','直接见闻'].includes(n.knowledge) && !n.speaker) ||
                                walked.some(n=>n.quoteStart===span.start && n.quote===span.quote)) routeEnd=span.start+span.quote.length;
                            remaining-=size;
                            for (const note of span.notes) if(note.id) included.add(note.id);
                        }
                    }
                    if (parts.length) {
                        const text=parts.join('\n');
                        output.push({name:row.name,is_user:row.user,mes:text,extra:{},index:m.index});
                        origins.push({text,role:row.user?'user':'assistant',source:'聊天原文 · 第'+row.index+'楼'});
                    }
                }
                if (!dry) {
                    const style=writeAs?{owner:c.name2,phrases:characterPhrases(fields.personality)}:undefined;
                    const inject=focused?'':storyPrompt(snap,{...session,focus:viewer},viewer,included,speech,observations.reverse(),style,{latest,before,immediate,represented,submittedRoute,participants:[player,c.name2],material:selected,onReferences:refs=>materials.push(...refs),onExpression:guide=>{setup.expression=guide;},
                        onRecall:line=>{if(line) setup.turnWriting+=' '+line;}});
                    host.inject(inject,viewer);
                    origins.push({text:inject,source:'叙笺 · 可知现场'});
                    if (setup.expression) origins.push({text:inject.replace(setup.expression,'').trim(),source:'叙笺 · 可知现场'});
                }
                const byFloor=new Map();
                for (const ref of materials) {
                    const row=snap.rowAt(ref.floor);
                    const text=ref.gist||ref.quote;
                    if (!row || !text || row.index>=before) continue;
                    if (!byFloor.has(row.index)) byFloor.set(row.index,{name:row.name,is_user:row.user,parts:new Set()});
                    byFloor.get(row.index).parts.add(text);
                }
                scanHistory=[...byFloor].sort(([a],[b])=>a-b).slice(-16).map(([index,r])=>({
                    index,name:r.name,is_user:r.is_user,mes:[...r.parts].join('\n'),extra:{}}));
                return output.reverse();
            },
            commit(messages=[],additional=[]) {
                if (dry) return;
                if (!current()) throw Error('发送前故事或视角已改变，请重试。');

                const snapshot=store.snapshot();
                const trace=traceRows(snapshot,viewer,[...materials,...writingSamples.map(n=>({floor:n.floor,quote:n.text,reason:'玩家文风样本'}))]);
                const sources=wireSourceLabels(messages,[...origins,...additional]);
                receipt={session,viewer,reading,items:sentTrace(trace,messages),wire:makeWireReceipt(messages,viewer,snapshot,sources)};
                sentLength=c.chat.length;
            },
        };
    }
    async function prepare(viewer,before,submitted,signal) {
        if(!host.ask) return;
        const snap=store.snapshot();
        const guard=()=>{signal?.throwIfAborted();if(!store.matches(snap,true)) throw Error('现场已改变');};
        guard.signal=signal;
        const receipts=[],start=performance.now();
        let localOnly=false;
        guard();
        await store.prepareScene(viewer,before,submitted && !needsSceneRead(submitted.mes)?submitted.extra?.[NS]?.id:null,
            async(system,data,budget)=>{
                try {
                    const result=await host.ask(system,data,budget,usage=>receipts.push(usage),signal);
                    if(Array.isArray(result?.spans))return result;
                } catch {guard();}
                // No additional span is admitted when the optional reader is unavailable.
                // Keep the normal host reply usable with its verified and local evidence.
                localOnly=true;
                return {spans:[]};
            },guard,
            submitted && spokenInput(submitted.mes,submitted.name,viewer));
        guard();
        reading={ms:performance.now()-start,receipts,localOnly};
    }
    return {begin,prepare,invalidate,clearTrace,presetSources:type=>host.presetSources?.(type)||[],
        trace:()=>receipt?.session===store.current()?receipt:null,updated(i){if(sentLength && (!Number.isInteger(i)||i<sentLength)) invalidate();}};
}
