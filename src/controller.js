import {uiText} from './i18n.js';
import {usageText,duration} from './metrics.js';
import {writingPreferences} from './preferences.js';
import {NS,views,storyText} from './state.js';
import {perspective} from './perspective.js';
import {storyStore} from './store.js';
import {spokenInput} from './attribution.js';
import {characterSituation} from './situation.js';
import {storyPrompt,candidateContext,currentScene,writingFrame,lastingAddress} from './context.js';
import {candidates} from './candidates.js';
import {extract} from './memory.js';
import {memoryCheckpoints,memoryTaskQuery,memoryProof} from './memory-checkpoint.js';
import {categoryFor} from './genres.js';
import {protectEditor} from './editor.js';
import {copyText} from './ui.js';
import {chartViews} from './journal.js';
import {chatMap} from './chat-map.js';
import {mountTaskApi} from './custom-api-ui.js';
import {languageGuide,taskLanguage} from './voice.js';

export function connect(host,ui,input) {
    const store=storyStore(host.context), c=host.context, {el,root}=ui;
    const historyView=perspective(store,host);
    host.installPerspective?.({...historyView,async prepare(...args) {
        await mapsForTurn(args[0],args[1]);
        return historyView.prepare(...args);
    }});
    const life=new AbortController();
    const closeTaskApi=mountTaskApi(el('version')?.closest?.('.tw-settings-form'),c);
    const editor=protectEditor(input,() => store.active() ? store.current().id : '',life.signal);
    const t=ui.t||((key,values)=>uiText('zh',key,values)), status=ui.status||(text=>text);
    const prefs=() => c().extensionSettings[NS] ??= {category:'context'};
    let panelPage=0, pageStarts=[null], panelKey='',uploadedMap;
    let epoch=0, batch=0, cardRev='', cardList=[], busy=false, retrying=false, timer, story=null, lastStory=null, stopped=null, memJob=null;
    let pendingFill=null, cardError='';
    let cardInfo='', memoryInfo='', storyInfo='', disposed=false;
    let pausedBackground=null,sceneAbort=null,mapRefresh=null,mapVersion=0;
    function clearMapInputs() {
        mapVersion++;
        mapRefresh=null;
        if(store.active()) store.setAuthoredMap?.([],store.current().id);
    }
    function refreshMaps(writer,before=Infinity) {
        if(disposed || !host.mapSources || !store.active()) return;
        const snap=store.snapshot(),session=snap.session;
        const people=[...new Set([c().name1,c().name2,writer,el('viewer')?.value].filter(Boolean))];
        const readers=people.map(viewer=>{
            const rows=before===Infinity?snap.rows:snap.rows.filter(row=>row.index<before);
            const visible=rows.slice(-2).flatMap(row=>(snap.notesAt?.(row)||[])
                .filter(note=>snap.visible(note.id,viewer,before)).map(note=>note.quote));
            const here=snap.sceneAt?.(viewer,before)?.here;
            return {viewer,query:[...visible,here?.building,here?.level,here?.place].filter(Boolean).join(' ').slice(-900)};
        });
        const key=JSON.stringify([session,c().characters?.[c().characterId]?.avatar,readers]);
        if(mapRefresh?.key===key) return mapRefresh.promise;
        const sequence=++mapVersion;
        const promise=Promise.resolve().then(()=>host.mapSources(readers)).then(sources=>{
            if(disposed || sequence!==mapVersion || !store.active() || store.current().id!==session) return;
            if(store.setAuthoredMap(sources,session)) {
                panelKey='';inject();draw();
            }
        }).catch(()=>{
            if(sequence!==mapVersion) return;
            mapRefresh=null;
            if(store.active() && store.current().id===session && store.setAuthoredMap([],session)) {panelKey='';inject();draw();}
        });
        mapRefresh={key,promise};
        return promise;
    }
    async function mapsForTurn(writer,before) {
        let work=refreshMaps(writer,before);
        while (work) {
            await work;
            const latest=mapRefresh?.promise;
            if(!latest || latest===work) return;
            work=latest;
        }
    }
    const elapsed=t => ((performance.now()-t)/1000).toFixed(1)+' 秒';
    const errorText=e => String(e?.message || '请求失败').slice(0,110);
    let failedSave=null, candidateBatch=null,cardEvidence=null;
    const checkpoints=memoryCheckpoints(store,()=>({user:host.checkpointUser?.(),chat:c().getCurrentChatId?.()}));
    let lastVerification=-Infinity;
    async function save(verify=false) {
        const id=store.current()?.id, started=epoch;
        const pending=checkpoints.included(),chat=c().getCurrentChatId?.();
        try {
            await host.save();
            if(started===epoch && store.current()?.id===id && pending.length && host.savedMemory &&
                (verify || pending.length>=6 && performance.now()-lastVerification>15000)) {
                lastVerification=performance.now();
                let metadata;
                try {metadata=await host.savedMemory(chat);} catch {/* A later save or chat reload can still confirm the receipt. */}
                if(started===epoch && store.current()?.id===id) {
                    const confirmed=checkpoints.acknowledge(pending,metadata);
                    if((verify || metadata?.id===id) && confirmed<pending.length) throw Error('尚未读回本线记事');
                }
            }
            if(verify && pending.length && !host.savedMemory) throw Error('宿主暂时无法确认本线记事，已保留回执');
            if (started===epoch && failedSave===id) {failedSave=null;el('save-retry').hidden=true;}
        } catch (error) {
            if (started===epoch && store.current()?.id===id) {
                failedSave=id;el('save-retry').hidden=false;
                memoryInfo='本线记事尚未确认存盘 · '+errorText(error);draw();
            }
            throw error;
        }
    }
    async function confirmOnOpen() {
        const pending=checkpoints.included(),started=epoch,id=store.current()?.id;
        if(!pending.length || !host.savedMemory) return;
        const metadata=await host.savedMemory(c().getCurrentChatId?.());
        if(disposed || epoch!==started || store.current()?.id!==id) return;
        const confirmed=checkpoints.acknowledge(pending,metadata);
        if(metadata?.id===id && confirmed<pending.length) await save(true);
    }
    const foregroundActive=()=>busy || !!story || retrying || document.hidden;
    function wakeBackground() {
        const wake=pausedBackground;
        pausedBackground=null;
        wake?.();
    }
    function draw() {
        if (disposed) return;
        if (!foregroundActive()) wakeBackground();
        root.hidden=!store.active();
        if (root.hidden) return;
        const language=prefs().uiLanguage||'auto';
        if (ui.language?.(language)) panelKey='';
        el('language').value=language;
        el('category').value=categoryFor(prefs().category);
        const writing=writingPreferences(prefs());
        for (const name of ['evidence','count','length']) el('pref-'+name).value=writing[name];
        el('generate').textContent=t(cardList.length?'换一批':'生成候选');
        el('generate').disabled=busy || retrying || !!story;
        el('cancel').hidden=!busy;el('generate').hidden=busy;
        el('story-status').textContent=status(storyInfo);
        el('card-status').textContent=status(cardInfo);
        el('memory-status').textContent=status(memoryInfo);
        el('refill').hidden=!pendingFill || busy;
        el('refill').disabled=retrying || !!story;
        if (pendingFill) el('refill').textContent=status('补 '+Math.max(1,pendingFill.target-pendingFill.accepted.length)+' 张');
        const alerts=[cardError,...[storyInfo,memoryInfo].filter(t=>/失败|未完成|尚未确认存盘/.test(t)).map(t=>t.split(' · 后台第')[0])];
        el('run-error').textContent=alerts.filter(Boolean).map(status).join('　');
        el('pov').value=store.current().playerPov||'follow';
        if (el('player-address')) el('player-address').value=store.current().playerAddress||'auto';
        const director=el('category').value==='director';
        el('director-apply').hidden=!director;
        el('direction-help').hidden=!director;
        el('brief-label').textContent=t(director?'导演意图':'本批要求');
        el('direction').placeholder=t(director?'例如，我想问起昨晚的误会，但让她自己决定说多少。':'例如用第三人称，接着问下一班');
        if (director) el('brief').open=true;
        const m=c().chat.at(-1);
        el('keep').hidden=!m?.extra?.[NS]?.partial;
        el('story').hidden=!!story || !m || !!m.is_system || (!m.is_user && !!storyText(m));
        el('story').disabled=busy || retrying;
        ui.setSendBusy?.(retrying || !!story || (busy && !pendingFill?.accepted.length));
        const snap=store.snapshot(), cue=store.current().foreshadow;
        el('player-heading').textContent=t('为{name}拟回复',{name:c().name1||t('玩家')});
        const note=el('pov-note');
        if (el('pov').value==='follow') {
            const frame=writingFrame(snap.rows,c().name1||'玩家',c().name2||'角色','',Infinity,snap.voiceRevision);
            note.textContent=t(({'awaiting-exchange':'开场就能生成候选。你发言、角色回复后，才开始从你亲写的旁白判断人称。也可在「本批要求」里手选。',
                'no-narration':'尚无可判断人称的玩家旁白。可以照常生成，或在「本批要求」里手选。'})[frame.playerPovState]||'');
        } else note.textContent='';
        note.hidden=!note.textContent;
        el('cue-state').textContent=cue ? (t({due:'下次有效回复',waiting:'待触发',done:'已过触发楼',stale:'来源已改变'}[snap.cue])+' · '+cue.text) : '';
        el('disarm').hidden=!cue;
        el('cue-entry').classList?.toggle('tw-armed',!!cue && ['waiting','due'].includes(snap.cue));
        if (!el('memory').open) return;
        {
            const focus=store.current().focus?.trim()||c().name2;
            const view=el('view').value, lens=el('viewer').value||focus;
            const others=el('view').dataset.group==='维护'?snap.people():(snap.cast?.(lens)||[]).map(p=>p.name);
            const names=[...new Set([lens,c().name1,c().name2,...others])].filter(Boolean);
            ui.people?.(names,lens);
            const viewer=el('viewer').value||lens;
            const profile=view==='人物档案', relation=view==='人物关系', journal=chartViews.has(view);
            el('viewer-field').hidden=false;
            el('view-description').textContent=t(({
                '总览':'{name}掌握的现场与最近进展','人物档案':'{name}了解的人物记录与变化','人物关系':'{name}有依据了解的单向关系',
                '心境':'{name}最近的感受、心事与打算','地图':'{name}已知的位置、旧地与通行条件','日历':'{name}已知的约定、进展与时间',
                '逐楼':'{name}可核对的原楼依据','人物知情':'{name}亲历、听说或推测的记录','维护':'按所选人物核对本线记事、撤回或恢复判断。'
            })[view]||'',{name:viewer});
            el('subject-field').hidden=!profile && !relation;
            el('subject-label').textContent=t(relation?'从谁出发':'档案人物');
            el('subject').setAttribute('aria-label',el('subject-label').textContent);
            el('target-field').hidden=!relation;
            // Authors choose a lens from the full cast. Within that lens only
            // show people this viewer can identify from their own evidence.
            const knownNames=(profile||relation)?[...new Set([viewer,...(snap.cast?.(viewer)||[]).map(person=>person.name)])]:[];
            if (profile || relation) ui.selectPeople('subject',knownNames,viewer);
            const subject=el('subject').value;
            if (relation) ui.selectPeople('target',knownNames.filter(name=>name!==subject),knownNames.find(name=>name!==subject));
            const person=profile?snap.person?.(viewer,subject):null;
            const personText=[person?.status && t(person.status),person?.aliases?.length && t('别名 {names}',{names:person.aliases.join(' / ')})].filter(Boolean).join(' · ');
            el('person-summary').textContent=personText;el('person-summary').hidden=!personText;
            const target=relation?el('target').value:'';
            if(view==='地图' && uploadedMap===undefined && globalThis.location?.origin)
                uploadedMap=chatMap(c().chat,globalThis.location.origin);
            const key=JSON.stringify([snap.session,snap.revision,viewer,view,subject,target,panelPage,language,view==='地图'?uploadedMap:null]);
            if (key===panelKey) return;
            panelKey=key;
            let result;
            let situation;
            if (view==='心境' || (view==='总览' && panelPage===0)) {
                const last=snap.rows.at(-1), question=last?.user?spokenInput(last.text,last.name,viewer):'';
                situation=characterSituation(snap,viewer,question,{other:viewer===c().name1?c().name2:c().name1,includePlans:view==='总览'});
            }
            const recentScene=(view==='现场' || view==='总览') && panelPage===0
                ?currentScene(snap,viewer,c().name1,c().name2).map(item=>{
                    const source=snap.rowAt(item.floor);
                    if (!source) return null;
                    const stored=item.id && snap.entry(item.id)?.note;
                    return stored || {id:source.id+'@'+item.start,source:source.id,sourceRevision:source.rev,
                        subject:item.subject,kind:item.kind,known:[viewer],knowledge:item.knowledge,speaker:item.speaker,
                        quote:item.quote||item.gist,value:item.statement||item.gist||item.quote,mode:item.mode,spatial:item.spatial,sceneOnly:true};
                }).filter(Boolean):[];
            if (view==='地图') {
                result=store.locations(viewer,panelPage);
            } else if (view==='日历') {
                result=store.journal('日历',viewer,'','',panelPage);
            } else if (view==='心境') {
                const selected=situation.selection;
                const groups=[];
                const used=new Set();
                for (const label of new Set(selected.map(x=>x.label))) {
                    const items=selected.filter(x=>x.label===label).map(x=>x.n);
                    if (items.length) {groups.push({title:label,items});for(const n of items) used.add(n.id);}
                }
                const recent=snap.interior(viewer).filter(n=>!used.has(n.id))
                    .sort((a,b)=>snap.lookup(b.source).index-snap.lookup(a.source).index).slice(0,12);
                if (recent.length) groups.push({title:'其他心境记录',items:recent});
                result={groups};
            } else result=journal?store.journal(view==='总览'?'现场总览':view,viewer,subject,target,panelPage):store.page(view,pageStarts[panelPage],viewer);
            if (view==='现场' && panelPage===0 && recentScene.length) {
                const positions=snap.sceneAt(viewer).positions;
                const other=(result.notes||[]).filter(note=>{
                    if (recentScene.some(n=>n.source===note.source && n.subject===note.subject && n.quote===note.quote)) return false;
                    if (note.kind==='在场' && note.mode==='state' && positions.some(p=>p.subject===note.subject)) return false;
                    return note.spatial?.type!=='position';
                });
                result={...result,notes:[...recentScene,...other]};
            }
            if (view==='总览' && panelPage===0) {
                const {selection:frame,plans,routes}=situation;
                const leads=routes.map(r=>({...snap.entry(r.id).note,display:r.kind}));
                const current=new Set([...frame.map(row=>row.n.id),...plans.map(n=>n.id),...leads.map(n=>n.id)]);
                const groups=result.groups.map(group=>({...group,items:group.items.filter(n=>!current.has(n.id))})).filter(group=>group.items.length);
                if (leads.length) groups.unshift({title:'可以去核实',items:leads});
                if (plans.length) groups.unshift({title:'自己的安排',items:plans});
                const visibleFrame=frame.filter(row=>!plans.some(n=>n.id===row.n.id));
                if (visibleFrame.length) groups.unshift({title:'影响此刻选择',items:visibleFrame.map(row=>({...row.n,display:row.label}))});
                const front=['本轮变化'];
                groups.sort((a,b)=>(front.includes(a.title)?0:1)-(front.includes(b.title)?0:1));
                if (recentScene.length) groups.unshift({title:'眼前',items:recentScene.slice(0,5)});
                result={...result,groups};
            }
            pageStarts[panelPage+1]=result.next;
            el('older').disabled=!(result.more??result.next);
            el('newer').disabled=panelPage===0;
            const groups=result.groups||[{items:result.notes}];
            const evidence=id=>{
                const n=snap.entry(id)?.note;
                if (n && snap.visible(id,viewer)) return n;
            };
            const overviewLocations=view==='总览' && panelPage===0?store.locations(viewer,0):null;
            ui.records(groups,id=>snap.lookup(id)||snap.mapSource?.(id),host.locate,async note=>{
                const e=snap.entry(note.id);
                if (e && store.toggleNote(snap.lookup(e.owner),note.id)) {historyView.invalidate();invalidateCards();inject();draw();await save();}
            },async note=>{
                const owner=snap.entry(note.id)?.owner;
                if (owner && store.recheck(owner)) {historyView.invalidate();invalidateCards();inject();draw();schedule();await save();}
            },id=>{
                if (store.retry(id)) {memoryInfo='';draw();schedule();}
            },evidence,{overview:view==='总览' && panelPage===0,viewer,sessionId:snap.session,atlas:result.atlas,
                referenceAtlas:view==='地图'?store.referenceLocations?.().atlas:undefined,mapPlayer:c().name1,
                sourceMap:view==='地图'?uploadedMap||'':'',
                sceneAt:(view==='地图'||overviewLocations)?snap.sceneAt(viewer):undefined,
                sceneFacts:overviewLocations?{locations:overviewLocations.groups,atlas:overviewLocations.atlas,sceneAt:snap.sceneAt(viewer),
                    people:(snap.cast?.(viewer)||[]).filter(p=>p.status==='在场').map(p=>p.name)}:undefined,
                map:store.current().mapBoard,saveMap:async next=>{
                    if (!store.active() || store.current().id!==snap.session) throw Error(t('故事已切换'));
                    store.current().mapBoard=next;
                    await save();
                }});
        }
    }
    function inject() {
        // Once generation starts, the host interceptor owns the per-turn
        // projection. A late ledger commit must not restore the default actor.
        if (story) return;
        const actor=store.active()?c().name2:'';
        host.inject(actor?storyPrompt(store.snapshot(),store.current(),actor):'',actor);
    }
    function invalidateCards() {
        sceneAbort?.abort();
        candidateBatch?.cancel();
        batch++; pendingFill=null;cardError='';busy=false; cardEvidence=null; cardRev=''; cardList=[]; cardInfo='';ui.cards([]);root.classList?.remove('tw-batch');
    }
    function schedule() {
        clearTimeout(timer);
        if (!disposed && store.active()) timer=setTimeout(() => pump().catch(e => {memoryInfo='存盘或记事失败 '+errorText(e);draw();}),700);
    }
    async function pump() {
        if (!store.active() || foregroundActive() || memJob) return;
        const snap=store.snapshot();
        // The greeting stays available verbatim. Start extraction with a completed exchange.
        const row=store.next();
        if (!row) return;
        const sources=store.sources(row);
        const query=memoryTaskQuery(sources);
        const token=store.token(row,query);
        const proof=memoryProof(token,snap);
        const receipts=[];
        const job={abort:new AbortController(),epoch};memJob=job;
        const guard=()=>{if (disposed || job.epoch!==epoch || !store.matches(token)) throw Error('来源已改变');};
        const start=performance.now();
        const prior=token.read.map(id=>snap.entry(id).note);
        memoryInfo='正在记第 '+row.index+' 楼';draw();
        try {
            let result;
            try {
                const verified=await extract(async(system,data,budget)=>{
                    guard();
                    while (foregroundActive()) {
                        await new Promise(resolve=>{pausedBackground=resolve;});
                        guard();
                    }
                    return host.ask(system,data,budget,usage=>receipts.push(usage),job.abort.signal);
                },[],sources,prior,guard,snap.submittedTo);
                result={status:'done',...verified};
            } catch(e) {result={status:'failed',notes:[],error:errorText(e)};}
            if (disposed || job.epoch!==epoch || !store.matches(token)) return;
            if (store.commit(token,result)) {
                checkpoints.write(proof,result);
                if(cardEvidence && !cardEvidence(store.snapshot())) invalidateCards();
                inject();
                await save(); if (disposed || job.epoch!==epoch) return;
                memoryInfo=result.status==='done' ? '记事 '+elapsed(start)+(result.rejected?' · 未采信 '+result.rejected+' 条':'') : '第 '+row.index+' 楼记事失败，可在作者记事维护中重试';
                memoryInfo+=' · 后台第 '+row.index+' 楼 · '+usageText(receipts);
            }
        } finally {if (memJob===job) {memJob=null;if (!disposed) {draw();schedule();}}}
    }
    function markStoppedOutput() {
        if (!stopped || stopped.epoch!==epoch) return false;
        const m=c().chat[stopped.index];
        if (!m || m.is_user || m.is_system || !storyText(m)) return false;
        if (!store.partial(m)) return false;
        stopped=null;
        return true;
    }
    function changed(index,structural=false) {
        if (!store.active()) return;
        uploadedMap=undefined;
        if (markStoppedOutput()) void save().catch(e=>{storyInfo='截停标记存盘失败 '+errorText(e);draw();});
        store.reconcile(index,structural);
        if (cardRev && store.snapshot().timeline!==cardRev) invalidateCards();
        inject();draw();schedule();
    }
    function switched() {
        uploadedMap=undefined;
        mapVersion++;mapRefresh=null;
        historyView.invalidate();historyView.clearTrace();
        memJob?.abort.abort();wakeBackground();
        epoch++; clearTimeout(timer); memJob=null; story=null; lastStory=null; stopped=null; retrying=false; memoryInfo='';storyInfo='';
        failedSave=null;el('save-retry').hidden=true;store.reset();panelPage=0;pageStarts=[null];panelKey='';
        lastVerification=-Infinity;
        const restored=checkpoints.restore();
        ui.resetNavigation?.();ui.timings?.([]);
        for (const field of ['viewer','subject','target']) el(field)?.replaceChildren?.();el('focus').value=store.active()?(store.current().focus||''):'';
        ui.leaveMemory?.();
        el('viewer').value='';
        invalidateCards(); el('direction').value='';el('cue-text').value='';el('cue-turn').value='1';
        editor.switchTo(store.active()?store.current().id:'');
        inject();draw();schedule();
        void refreshMaps();
        if(restored) void save(true).catch(()=>{});
        else void confirmOnOpen().catch(()=>{});
    }
    async function generate(refill=false) {
        if (!store.active() || busy || story || retrying || (refill && !pendingFill)) return;
        const originalEpoch=epoch;
        await mapsForTurn(c().name1,Infinity);
        if(disposed || originalEpoch!==epoch || !store.active() || busy || story || retrying || (refill && !pendingFill)) return;
        let snap=(refill && pendingFill.snapshot)||store.snapshot();
        const direction=el('direction').value.trim();
        const visibleSamples=snap.rows.slice(-6).filter(r=>!r.generated)
            .map(r=>spokenInput(r.text||'',r.name,c().name1));
        const language=taskLanguage(visibleSamples,direction);
        const setting=refill?pendingFill.setting:{category:prefs().category,pov:el('pov').value||'follow',
            playerAddress:store.current().playerAddress||'auto',
            direction,previous:cardList,taskLanguage:language,language:languageGuide(snap.rows,'candidate',c().name1,language),writing:writingPreferences(prefs())};
        if (setting.category==='director' && !setting.direction) {
            cardInfo='请先写导演意图';draw();el('direction').focus();return;
        }
        const correction=!refill && lastingAddress(setting.direction);
        if (correction && correction!==store.current().playerAddress) {
            store.current().playerAddress=setting.playerAddress=correction;
            void save().catch(()=>{}); // The save retry remains available in the panel.
        }
        const run=refill?pendingFill:{setting,player:c().name1,character:c().name2,accepted:[],attemptedPlans:new Set(),target:Number(setting.writing.count)||1,
            calls:[],stages:{现场取材:0,起草:0,审卡:0,补写:0},elapsed:0,availableMs:null};
        const id=++batch, start=performance.now();
        const localRead=new AbortController();sceneAbort=localRead;
        const guard=()=>{if (disposed || id!==batch || c().name1!==run.player || c().name2!==run.character ||
            !store.matches(snap,true)) throw Error('现场已更新');};
        guard.signal=localRead.signal;
        const progress=()=>run.accepted.length?'已出 '+run.accepted.length+'/'+run.target+' 张，正在补 '+(run.target-run.accepted.length)+' 张':
            refill?'正在补卡':'正在生成候选';
        pendingFill=run;busy=true;cardError='';cardInfo=progress();cardRev=snap.timeline;
        root.classList?.toggle('tw-batch',run.target>1);run.status='生成中';run.started=start;
        const show=()=>{if (id===batch) ui.timings?.(run.calls,{...run,elapsedMs:run.elapsed+(busy?performance.now()-start:0)});};
        let native;
        function present(list,pov) {
            guard();
            run.accepted=list;cardList=list;
            run.availableMs??=run.elapsed+performance.now()-start;
            ui.cards(list,{
                async copy(card) {
                    if (!store.matches(snap,true)) return;
                    const copied=await copyText(card.body);
                    if (store.matches(snap,true)) {cardInfo=copied?'已复制候选':'可选中全文，使用系统复制。';draw();}
                    return copied;
                },
                insert(card) {
                    if (store.matches(snap,true) && editor.insert(card,pov)) {ui.afterPick();cardInfo='已插入草稿';draw();}
                },
                send(card) {return sendCard(card,pov,snap);},
            });
            cardInfo=list.length<run.target?progress():'可用 '+list.length+' 张';
            show();draw();
        }
        try {
            show();draw();
            native=host.startCandidateBatch((phase,_data,_messages,_labels,rules)=>{
                if (id!==batch) return;
                if (phase==='起草' && Array.isArray(rules)) run.presetRules=rules;
                const call={phase},at=performance.now();
                run.calls.push(call);cardInfo=progress();show();draw();
                return usage=>{call.usage=usage;call.duration=duration(performance.now()-at);show();};
            },run.presetSnapshot);
            run.presetSnapshot=native.presetSnapshot;
            candidateBatch=native;
            const readScene=async(system,data,budget)=>{
                const call={phase:'现场取材'},at=performance.now();
                run.calls.push(call);show();
                try {guard();return await host.ask(system,data,budget,usage=>{call.usage=usage;},localRead.signal);}
                finally {call.duration=duration(performance.now()-at);show();}
            };
            if (!run.context) {
                await store.prepareScene(c().name1,Infinity,null,readScene,guard,setting.direction);
                guard();snap=store.snapshot();
                const context=await candidateContext(c(),{...snap,writing:setting.writing},false,setting.direction,host.candidateLore);
                guard();run.snapshot=snap;run.context=context;
                run.stages.现场取材+=performance.now()-start;
            }
            const context=run.context;
            const visibleGuard=()=>{
                guard();
                const now=store.snapshot();
                if(now.revision!==snap.revision && !context.stillVisible(now)) throw Error('取材依据已改变，请重新生成');
            };
            visibleGuard();cardEvidence=context.stillVisible;
            const previousDiagnostics=run.diagnostics;
            const collectDiagnostics=latest=>{
                if (id!==batch || !latest) return;
                const diagnostics={...latest};
                if (previousDiagnostics) {
                    for (const key of ['raw','parsed','kept','duplicates','contentErrors','formatErrors','overflow','local','independent']) {
                        diagnostics[key]=(previousDiagnostics[key]||0)+(latest[key]||0);
                    }
                    diagnostics.cards=[...(previousDiagnostics.cards||[]),...(latest.cards||[])];
                }
                run.diagnostics=diagnostics;
                show();
            };
            const result=await candidates(async(system,data,budget)=>{
                const phase=Array.isArray(data.cards)?'审卡':data.repair?'补写':'起草',at=performance.now();
                try {
                    visibleGuard();
                    const reply=await native.ask(system,data,budget,visibleGuard);visibleGuard();
                    return reply;
                } finally {run.stages[phase]+=performance.now()-at;show();}
            },context,{...setting,refill,accepted:run.accepted,attemptedPlans:run.attemptedPlans,
                sceneKey:[snap.session,snap.timeline,snap.wireFence]},visibleGuard,present,collectDiagnostics);
            collectDiagnostics(result.diagnostics);
            visibleGuard();
            if (result.complete) {
                run.status='已完成 · '+run.accepted.length+' 张';
                pendingFill=null;cardInfo='可用 '+cardList.length+' 张';
                if (setting.category!=='director' && el('direction').value.trim()===setting.direction) el('direction').value='';
            } else {
                run.status='待补写';cardInfo='已出 '+run.accepted.length+'/'+run.target+' 张';
                const reasons=Object.entries(result.counts).filter(([,n])=>n).map(([k,n])=>k+' '+n).join('、');
                cardError=result.reason || (reasons?'未通过审卡 · '+reasons:'本轮未收到更多有效草稿');
                if (!run.accepted.length && cardList.length) cardError+='，上批已保留';
            }
        } catch(e) {
            if (id===batch) {run.status='未完成';cardInfo='已出 '+run.accepted.length+'/'+run.target+' 张';cardError='候选未完成 · '+errorText(e)+(!run.accepted.length && cardList.length?'，上批已保留':'');}
        } finally {
            if (sceneAbort===localRead) sceneAbort=null;
            native?.dispose();if(candidateBatch===native) candidateBatch=null;
            if(id===batch) {run.elapsed+=performance.now()-start;busy=false;show();draw();schedule();}
        }
    }
    function stopBatch() {
        if (!busy) return;
        const run=pendingFill;
        if (run) {
            run.elapsed+=performance.now()-run.started;run.status='已停止 · '+run.accepted.length+' 张可用';
            ui.timings?.(run.calls,{...run,elapsedMs:run.elapsed});
        }
        sceneAbort?.abort();
        candidateBatch?.cancel();batch++;busy=false;cardError='';
        cardInfo=pendingFill?.accepted.length?'已出 '+pendingFill.accepted.length+'/'+pendingFill.target+' 张':'已停止本批';
        draw();schedule();
    }
    async function sendCard(card,pov,snap) {
        if (disposed || story || retrying || !store.matches(snap,true) || card.body.trimStart().startsWith('/')) return;
        if (busy) {
            if (!pendingFill?.accepted.includes(card)) return;
            stopBatch();
        }
        const ticket=editor.stageDirect(card,pov);
        if (!ticket) return;
        const started=epoch;
        retrying=true;draw();
        try {await host.sendStory();}
        catch(e) {
            if (started!==epoch) return;
            storyInfo=(ticket.sent?'正文未完成 · ':'发送未完成 · ')+errorText(e);
            if (story) {story=null;changed(c().chat.length-1);}
        } finally {
            if (started===epoch) {
                editor.restoreDirect(ticket);retrying=false;
                if (ticket.sent) ui.afterPick();
                draw();schedule();
            }
        }
    }
    el('generate').onclick=()=>generate();
    el('refill').onclick=()=>generate(true);
    el('cancel').onclick=stopBatch;
    el('pov').onchange=async()=>{
        const pov=el('pov').value;
        if (!store.active() || !Object.hasOwn(views,pov)) return;
        store.current().playerPov=pov;
        invalidateCards();draw();
        try {await save();} catch { /* the journal contains the save retry */ }
    };
    if (el('player-address')) el('player-address').onchange=async()=>{
        const value=el('player-address').value;
        if (!store.active() || !['auto','you','third'].includes(value)) return;
        store.current().playerAddress=value;
        invalidateCards();draw();
        try {await save();} catch { /* the journal offers a retry */ }
    };
    el('story').onclick=async() => {
        if (story || retrying || busy || el('story').hidden) return;
        const started=epoch;
        retrying=true;draw();
        try {await host.retryStory();}
        catch(e) {
            if (started!==epoch) return;
            storyInfo='正文未完成 · '+errorText(e);
            if (story) {editor.afterSend();story=null;changed(c().chat.length-1);}
        } finally {
            if (started===epoch) {retrying=false;draw();schedule();}
        }
    };
    function saveWriting(values) {
        const settings=prefs();
        delete settings.customBody;
        for (const key of advancedFields) delete settings[key];
        Object.assign(settings,writingPreferences(values));
        c().saveSettingsDebounced();
        panelKey='';inject();draw();
    }
    for (const name of ['evidence','count','length']) {
        el('pref-'+name).onchange=()=>saveWriting({...prefs(),[name]:el('pref-'+name).value});
    }
    const advancedFields=['bodyTokens','cardTokens','bodyStyle','cardStyle'];
    function showBodyFields() {
        const enabled=el('pref-customBody').checked;
        el('body-fields').hidden=!enabled;el('body-fields').disabled=!enabled;
    }
    el('pref-customBody').onchange=showBodyFields;
    root.addEventListener?.('storyleaf-language',()=>{panelKey='';draw();});
    el('language').onchange=()=>{
        const value=el('language').value;
        prefs().uiLanguage=['zh','en'].includes(value)?value:'auto';
        c().saveSettingsDebounced();panelKey='';draw();
    };
    function showAdvanced() {
        const writing=writingPreferences(prefs());
        el('pref-customBody').checked=!!writing.customBody;showBodyFields();
        for (const key of advancedFields) el('pref-'+key).value=writing[key]??'';
        el('pref-status').textContent='';
    }
    el('settings-entry').addEventListener?.('click',showAdvanced);
    el('pref-save').onclick=()=>{
        const next={...prefs(),customBody:el('pref-customBody').checked};
        for (const key of advancedFields) {
            const field=el('pref-'+key);
            if (!field.reportValidity()) {el('pref-status').textContent=t('上限可留空，或填 128–32768 的整数。');return;}
            next[key]=field.value;
        }
        saveWriting(next);showAdvanced();el('pref-status').textContent=t('已保存，下次生成生效。');
    };
    el('pref-reset').onclick=()=>{saveWriting({});showAdvanced();el('pref-status').textContent=t('已恢复默认。');};
    el('category').onchange=() => {prefs().category=el('category').value;invalidateCards();c().saveSettingsDebounced();draw();};
    el('director-apply').onclick=async()=>{
        const text=el('direction').value.trim();
        if (!text || text.length>500) {cardInfo='请填写 1–500 字导演意图';draw();return;}
        if (store.current()?.foreshadow && ['waiting','due'].includes(store.snapshot().cue)) {
            el('cue-text').value=text;el('cue-turn').value='1';el('cue-entry').click();
            el('cue-error').textContent=t('已有待用提示。点「设定提示」会替换为这条导演意图。');return;
        }
        if (store.arm(text,1)) {
            el('cue-text').value=text;el('cue-turn').value='1';cardInfo='导演意图已设为下一条正文提示';inject();draw();
            try {await save();} catch { /* retry is available in the journal */ }
        }
    };
    for (const key of ['arm','disarm']) el(key).onclick=async() => {
        const text=el('cue-text').value.trim(), after=Number(el('cue-turn').value);
        if (key==='arm' && (!text || text.length>500 || !Number.isInteger(after) || after<1 || after>20)) {el('cue-error').textContent=t('请填写 1–500 字，回复序号为 1–20。');return;}
        if (store.arm(key==='arm'?text:'',after)) {
            inject();draw();ui.closeCue?.();
            try {await save();} catch { /* save exposes the affected chat and retry action */ }
        }
    };
    el('keep').onclick=async() => {if(store.partial(c().chat.at(-1),true)) {changed(c().chat.length-1);await save();}};
    root.ontoggle=draw;el('memory').addEventListener?.('storyleaf-page',draw);
    const resetPage=()=>{panelPage=0;pageStarts=[null];panelKey='';el('records').closest?.('.tw-memory-scroll')?.scrollTo?.(0,0);draw();void refreshMaps();};
    for (const field of ['view','viewer','subject','target']) el(field).onchange=resetPage;
    el('viewer').onchange=()=>{el('subject').value=el('viewer').value;el('target').value='';resetPage();};
    el('reverse').onclick=()=>{const a=el('subject').value,b=el('target').value;if (!a || !b) return;
        el('subject').value=b;ui.selectPeople('target',[...el('subject').options].map(o=>o.value).filter(n=>n!==b),a,a);resetPage();};
    el('older').onclick=()=>{panelPage++;el('records').closest?.('.tw-memory-scroll')?.scrollTo?.(0,0);draw();};
    el('newer').onclick=()=>{panelPage=Math.max(0,panelPage-1);el('records').closest?.('.tw-memory-scroll')?.scrollTo?.(0,0);draw();};
    el('focus').onchange=async()=>{
        store.current().focus=el('focus').value.trim().slice(0,80);
        el('viewer').replaceChildren?.();resetPage();await save();
    };
    el('save-retry').onclick=async()=>{
        if (failedSave!==store.current()?.id) return;
        try {await save(true);memoryInfo='记事已重新存盘';draw();} catch { /* save exposes retry */ }
    };
    for (const key of ['MESSAGE_EDITED','MESSAGE_DELETED','MESSAGE_SWIPED']) host.on(key,historyView.invalidate);
    for (const key of ['WORLDINFO_UPDATED','WORLDINFO_SETTINGS_UPDATED','CHARACTER_EDITED','PERSONA_CHANGED','PERSONA_UPDATED','PERSONA_RENAMED','PERSONA_DELETED']) {
        host.on(key,()=>{
            if (!store.active()) return;
            clearMapInputs();
            historyView.invalidate();historyView.clearTrace();invalidateCards();panelKey='';
            inject();draw();void refreshMaps();
        });
    }
    host.on('MESSAGE_UPDATED',i=>historyView.updated(i));
    host.on('CHAT_CHANGED',switched);
    host.on('CHAT_CREATED',async() => {if (store.begin()) {switched();await save();}});
    host.on('IMPERSONATE_READY',text=>editor.hostDraft(text));
    host.on('MESSAGE_SENT',i => {
        if (!store.active()) return;
        const m=c().chat[i]; if (m) {store.noteDraft(m,story?.picked || editor.picked);editor.sent(m.mes);}
        changed(i);
    });
    for (const key of ['MESSAGE_EDITED','MESSAGE_UPDATED','MESSAGE_DELETED','MESSAGE_SWIPED','MESSAGE_RECEIVED']) host.on(key,i=>{
        const m=c().chat.at(-1);
        if (story && key==='MESSAGE_RECEIVED' && i===c().chat.length-1 && !m?.is_user && storyText(m)) story.received=true;
        changed(Number.isInteger(i)?i:undefined,key==='MESSAGE_DELETED');
    });
    host.on('GENERATION_STARTED',(type,_args,dry) => {
        if (dry || ['quiet','impersonate'].includes(type) || !store.active()) return;
        historyView.clearTrace();
        store.reconcile(c().chat.length-1);inject();
        const chat=c().chat; stopped=null;
        story={epoch,length:chat.length,lastMessage:chat.at(-1),last:chat.at(-1)?.mes,picked:editor.picked,start:performance.now()};
        editor.beforeSend();lastStory=story;storyInfo=type==='regenerate'?'正在重新生成正文':'正在生成正文';clearTimeout(timer);draw();
    });
    host.on('STREAM_TOKEN_RECEIVED',text => {if(story && !story.first && typeof text==='string' && text.trim()) story.first=elapsed(story.start);});
    host.on('GENERATION_ENDED',() => {
        if (!story) return;
        const chat=c().chat, m=chat.at(-1);
        const completedBody=!m?.is_user && storyText(m) && (story.received || chat.length>story.length || m!==story.lastMessage || m.mes!==story.last);
        storyInfo=completedBody?'正文已生成 · '+elapsed(story.start)+(story.first?' · 首段 '+story.first:''):'正文未完成';
        if (completedBody) {
            storyInfo+=' · 正文 '+usageText([m.extra?.usage??m.extra?.prompt_cache]);
            const read=historyView.trace()?.reading;
            if (read) storyInfo+=' · 正文取材 '+duration(read.ms)+' · '+(read.localOnly?t('本轮使用已有依据'):usageText(read.receipts));
        }
        const completed=story;
        setTimeout(() => {if (lastStory===completed) lastStory=null;},0);
        editor.afterSend();story=null;changed(c().chat.length-1);
    });
    host.on('GENERATION_STOPPED',async() => {
        const prev=story || lastStory, chat=c().chat, m=chat.at(-1);
        if (!prev || prev.epoch!==epoch || !store.active()) return;
        // On Android STOPPED may precede the host replacing '...' with retained prose.
        const changedTail=m && !m.is_user && !m.is_system &&
            (chat.length>prev.length || m!==prev.lastMessage || m.mes!==prev.last);
        if (changedTail || m?.is_user) stopped={epoch,index:m?.is_user ? chat.length : chat.length-1};
        editor.afterSend();story=null;lastStory=null;storyInfo='正文已截停';changed(c().chat.length-1);
    });
    document.addEventListener('visibilitychange',()=>{if (!document.hidden) {if (!foregroundActive()) wakeBackground();schedule();}},{signal:life.signal});
    switched();
    return () => {disposed=true;epoch++;batch++;sceneAbort?.abort();memJob?.abort.abort();wakeBackground();candidateBatch?.cancel();clearTimeout(timer);life.abort();closeTaskApi();host.dispose();ui.dispose?.();root.remove();};
}

