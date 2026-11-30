import {writingPreferences} from './preferences.js';
import {NS,views,storyText} from './state.js';
import {perspective} from './perspective.js';
import {storyStore} from './store.js';
import {spokenInput} from './attribution.js';
import {characterSituation} from './situation.js';
import {storyPrompt,candidateContext} from './context.js';
import {candidates} from './candidates.js';
import {extract} from './memory.js';
import {categoryFor} from './genres.js';
import {protectEditor} from './editor.js';
import {copyText} from './ui.js';
import {chartViews} from './journal.js';
import {languageGuide} from './voice.js';

export function connect(host,ui,input) {
    const store=storyStore(host.context), c=host.context, {el,root}=ui;
    const historyView=perspective(store,host);
    host.installPerspective?.(historyView);
    const life=new AbortController();
    const editor=protectEditor(input,() => store.active() ? store.current().id : '',life.signal);
    const prefs=() => c().extensionSettings[NS] ??= {category:'context'};
    let panelPage=0, pageStarts=[null], panelKey='';
    let epoch=0, batch=0, cardRev='', cardList=[], busy=false, retrying=false, timer, story=null, lastStory=null, stopped=null, memJob=null;
    let cardInfo='', memoryInfo='', storyInfo='', queued=Promise.resolve(), disposed=false;
    const elapsed=t => ((performance.now()-t)/1000).toFixed(1)+' 秒';
    const errorText=e => String(e?.message || '请求失败').slice(0,110);
    let failedSave=null, candidateBatch=null;
    async function save() {
        const id=store.current()?.id, started=epoch;
        try {
            await host.save();
            if (started===epoch && failedSave===id) {failedSave=null;el('save-retry').hidden=true;}
        } catch (error) {
            if (started===epoch && store.current()?.id===id) {
                failedSave=id;el('save-retry').hidden=false;
                memoryInfo='本线记事尚未确认存盘 · '+errorText(error);draw();
            }
            throw error;
        }
    }
    function askFor(guard,ask=host.ask) {
        return (...args) => {
            const run=queued.then(() => {guard(); return ask(...args);});
            queued=run.catch(() => {});
            return run;
        };
    }
    function draw() {
        root.hidden=!store.active();
        if (root.hidden) return;
        el('category').value=categoryFor(prefs().category);
        const writing=writingPreferences(prefs());
        for (const name of ['evidence','count','length']) el('pref-'+name).value=writing[name];
        el('generate').textContent=cardList.length?'换一批候选':'生成候选';
        el('generate').disabled=busy || retrying || !!story;
        el('cancel').hidden=!busy;el('generate').hidden=busy;
        el('story-status').textContent=storyInfo;
        el('card-status').textContent=cardInfo;
        el('memory-status').textContent=memoryInfo;
        const director=el('category').value==='director';
        el('director-apply').hidden=!director;
        el('direction-help').hidden=!director;
        el('brief-label').textContent=director?'你想让这幕往哪里走？':'这批玩家候选的要求';
        el('direction').placeholder=director?'例如，我想问起昨晚的误会，但让她自己决定说多少。':'例如用第三人称，接着问下一班';
        if (director) el('brief').open=true;
        const m=c().chat.at(-1);
        el('keep').hidden=!m?.extra?.[NS]?.partial;
        el('story').hidden=!!story || !m || !!m.is_system || (!m.is_user && !!storyText(m));
        el('story').disabled=busy || retrying;
        ui.setSendBusy?.(busy || retrying || !!story);
        const snap=store.snapshot(), cue=store.current().foreshadow;
        el('cue-state').textContent=cue ? ({due:'下次有效回复',waiting:'待触发',done:'已过触发楼',stale:'来源已改变'}[snap.cue]+' · '+cue.text) : '';
        el('disarm').hidden=!cue;
        el('cue-entry').classList?.toggle('tw-armed',!!cue && ['waiting','due'].includes(snap.cue));
        if (!el('memory').open) return;
        {
            const focus=store.current().focus?.trim()||c().name2;
            const names=[...new Set([focus,c().name1,c().name2,...snap.people()])].filter(Boolean);
            ui.people?.(names,focus);
            const viewer=el('viewer').value||focus, view=el('view').value;
            const profile=view==='人物档案', relation=view==='人物关系', journal=chartViews.has(view);
            const audit=view==='维护';
            el('viewer-field').hidden=audit;
            el('view-description').textContent=({
                '总览':viewer+'掌握的现场、自己的近况及未完事项',
                '现场':viewer+'已知的在场者、地点、物件和近期行动',
                '人物档案':viewer+'了解的这位人物的习惯、喜好、能力和近况',
                '人物关系':viewer+'有依据了解的单向关系',
                '摘要':viewer+'经历或得知的剧情进展',
                '地图':viewer+'已知的地点记录',
                '当前注入':'这里能看叙笺为正文准备的材料。真正发送时，酒馆还会合入本轮提示和预设。',
                '心境':viewer+'最近的感受、仍在意的事，以及当前话题可能触动的经历。展开可核对原楼。',
                '健康':viewer+'自身已记录的健康状况',
                '日历':viewer+'已知的时间与约定',
                '人物知情':viewer+'亲历、听说或推测的记录，逐条标明来源',
                '逐楼':viewer+'可使用的原楼依据',
                '维护':'作者可检查所有人物的记事、重试失败记录，也可核对哪些判断已经撤回。'
            })[view]||'';
            el('subject-field').hidden=!profile && !relation;
            el('subject-label').textContent=relation?'从谁出发':'档案人物';
            el('subject').setAttribute('aria-label',el('subject-label').textContent);
            el('target-field').hidden=!relation;
            if (profile || relation) ui.selectPeople('subject',names,viewer);
            const subject=el('subject').value;
            if (relation) ui.selectPeople('target',names.filter(name=>name!==subject),names.find(name=>name!==subject));
            const target=relation?el('target').value:'';
            const injection=view==='当前注入'?host.injection?.():null;
            const key=JSON.stringify([snap.session,snap.revision,viewer,view,subject,target,panelPage,injection?.revision]);
            if (key===panelKey) return;
            panelKey=key;
            let result;
            if (view==='当前注入') {
                const text=injection?.actor===viewer?injection.text:'';
                ui.injection?.(viewer,injection?.actor,text);
                el('older').disabled=el('newer').disabled=true;
                return;
            }
            let situation;
            if (view==='心境' || (view==='总览' && panelPage===0)) {
                const last=snap.rows.at(-1), question=last?.user?spokenInput(last.text,last.name,viewer):'';
                situation=characterSituation(snap,viewer,question,{other:viewer===c().name1?c().name2:c().name1,includePlans:view==='总览'});
            }
            if (view==='心境') {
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
            } else result=journal?store.journal(view,viewer,subject,target,panelPage):store.page(audit?'逐楼':view,pageStarts[panelPage],audit?null:viewer);
            if (view==='总览' && panelPage===0) {
                const {selection:frame,plans,routes}=situation;
                const leads=routes.map(r=>({...snap.entry(r.id).note,display:r.kind}));
                const current=new Set([...frame.map(row=>row.n.id),...plans.map(n=>n.id),...leads.map(n=>n.id)]);
                const groups=result.groups.map(group=>({...group,items:group.items.filter(n=>!current.has(n.id))})).filter(group=>group.items.length);
                if (leads.length) groups.unshift({title:'可以去核实',items:leads});
                if (plans.length) groups.unshift({title:'自己的安排',items:plans});
                const visibleFrame=frame.filter(row=>!plans.some(n=>n.id===row.n.id));
                if (visibleFrame.length) groups.unshift({title:'影响此刻选择',items:visibleFrame.map(row=>({...row.n,display:row.label}))});
                result={...result,groups};
            }
            pageStarts[panelPage+1]=result.next;
            el('older').disabled=!(result.more??result.next);
            el('newer').disabled=panelPage===0;
            const groups=result.groups||[{items:result.notes}];
            const evidence=id=>{
                const n=snap.entry(id)?.note;
                if (n && (audit || snap.visible(id,viewer))) return n;
            };
            ui.records(groups,snap.lookup,host.locate,async note=>{
                const e=snap.entry(note.id);
                if (e && store.toggleNote(snap.lookup(e.owner),note.id)) {historyView.invalidate();invalidateCards();inject();draw();await save();}
            },async note=>{
                const owner=snap.entry(note.id)?.owner;
                if (owner && store.recheck(owner)) {historyView.invalidate();invalidateCards();inject();draw();schedule();await save();}
            },id=>{
                if (store.retry(id)) {memoryInfo='';draw();schedule();}
            },evidence);
        }
    }
    function inject() {
        // Once generation starts, the host interceptor owns the per-turn
        // projection. A late ledger commit must not restore the default actor.
        if (story) return;
        const actor=store.active()?(store.current().focus?.trim()||c().name2):'';
        host.inject(actor?storyPrompt(store.snapshot(),store.current(),actor):'',actor);
    }
    function invalidateCards() {
        candidateBatch?.cancel();
        batch++; busy=false; cardRev=''; cardList=[]; cardInfo=''; ui.cards([]);ui.timings?.([]);
    }
    function schedule() {
        clearTimeout(timer);
        if (!disposed && store.active()) timer=setTimeout(() => pump().catch(e => {memoryInfo='存盘或记事失败 '+errorText(e);draw();}),700);
    }
    async function pump(requested) {
        if (!store.active() || story || retrying || memJob || (busy && !requested) || document.hidden) return;
        const snap=store.snapshot();
        // The greeting stays available verbatim. Start extraction with a completed exchange.
        const row=requested||store.next();
        if (!row) return;
        const sources=store.sources(row);
        const query=sources.slice(-3).map(r=>r.text.slice(-500)).join(' ');
        const token=store.token(row,query);
        const job={epoch,token};job.done=new Promise(resolve=>{job.finish=resolve;});memJob=job;
        const guard=()=>{if (disposed || job.epoch!==epoch || !store.matches(token)) throw Error('来源已改变');};
        const start=performance.now();
        const prior=token.read.map(id=>snap.entry(id).note);
        memoryInfo='正在记第 '+(row.index+1)+' 楼';draw();
        try {
            let result;
            try {
                const verified=await extract(askFor(guard),[],sources,prior,guard);
                result={status:'done',...verified};
            } catch(e) {result={status:'failed',notes:[],error:errorText(e)};}
            guard();
            if (store.commit(token,result)) {
                if (cardRev) invalidateCards();inject();
                await save(); if (disposed || job.epoch!==epoch) return;
                memoryInfo=result.status==='done' ? '记事 '+elapsed(start)+(result.rejected?' · 未采信 '+result.rejected+' 条':'') : '第 '+(row.index+1)+' 楼记事失败，可在作者记事维护中重试';
            }
        } finally {job.finish();if (memJob===job) {memJob=null;draw();schedule();}}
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
        if (markStoppedOutput()) void save().catch(e=>{storyInfo='截停标记存盘失败 '+errorText(e);draw();});
        store.reconcile(index,structural);
        if (cardRev && store.snapshot().revision!==cardRev) invalidateCards();
        inject();draw();schedule();
    }
    function switched() {
        historyView.invalidate();
        epoch++; clearTimeout(timer); memJob=null; story=null; lastStory=null; stopped=null; retrying=false; memoryInfo='';storyInfo='';
        failedSave=null;el('save-retry').hidden=true;store.reset();panelPage=0;pageStarts=[null];panelKey='';
        ui.resetNavigation?.();
        for (const field of ['viewer','subject','target']) el(field)?.replaceChildren?.();el('focus').value=store.active()?(store.current().focus||''):'';
        ui.leaveMemory?.();
        el('viewer').value='';
        invalidateCards(); el('direction').value='';el('cue-text').value='';el('cue-turn').value='1';
        editor.switchTo(store.active()?store.current().id:'');
        inject();draw();schedule();
    }
    async function generate() {
        if (!store.active() || busy || story || retrying) return;
        let snap=store.snapshot();
        const id=++batch, setting={category:prefs().category,pov:'follow',direction:el('direction').value.trim(),previous:cardList,
            language:languageGuide(snap.rows),writing:writingPreferences(prefs())};
        if (setting.category==='director' && !setting.direction) {
            cardInfo='请先写导演意图';draw();el('direction').focus();return;
        }
        const guard=() => {if (disposed || id!==batch || !store.matches(snap,true)) throw Error('现场已更新');};
        cardRev='';busy=true;cardInfo=cardList.length?'正在换一批候选':'正在生成候选';draw();
        const start=performance.now();
        let native;
        try {
            const timings=[];
            ui.timings?.(timings);
            native=host.startCandidateBatch(phase=>{
                if (id!==batch) return;
                const call={phase},at=performance.now();
                timings.push(call);
                cardInfo='正在'+phase+' · 第 '+timings.length+' 次请求';
                ui.timings?.(timings);draw();
                return ()=>{
                    if (id!==batch) return;
                    call.duration=elapsed(at);
                    ui.timings?.(timings);
                };
            });
            candidateBatch=native;
            const pending=snap.rows.at(-1);
            if (memJob) await memJob.done;
            if (id!==batch || store.current()?.id!==snap.session) return;
            if (pending && pending.index>0 && !pending.user && !store.snapshot().records[pending.id] &&
                store.snapshot().rows.at(-1)?.rev===pending.rev) {
                cardInfo='正在核对上一轮现场';draw();
                await pump(pending);
            }
            if (id!==batch || store.current()?.id!==snap.session) return;
            if (store.snapshot().rows.at(-1)?.rev!==pending?.rev) throw Error('现场已更新，请重新生成');
            snap=store.snapshot();
            cardRev=snap.revision;
            const context=await candidateContext(c(),{...snap,writing:setting.writing},false,setting.direction,historyView.lore());guard();
            if (pending && !pending.user && pending.index>0 && snap.records[pending.id]?.status!=='done') {
                context.partial=true;
                context.pendingScene='上一轮尚无完整记事，只接可见依据，不推进依赖未知场景的新动作。';
            }
            const result=await candidates(askFor(guard,(system,data,budget)=>native.ask(system,data,budget,guard)),context,setting,guard);guard();
            if (!result.keep.length) {
                const reasons=Object.entries(result.counts).filter(([,n])=>n).map(([k,n])=>k+' '+n).join('、');
                cardInfo=[result.retried?'补写后仍无可用候选':'这次没有可用候选',result.reason || reasons,
                    !result.reason && !reasons && '模型未给出符合当前条件的文本',cardList.length && '已保留上批'].filter(Boolean).join(' · ');
                return;
            }
            cardList=result.keep;
            if (setting.category!=='director' && el('direction').value.trim()===setting.direction) el('direction').value='';
            ui.cards(result.keep,{
                async copy(card) {
                    if (!store.matches(snap,true)) return;
                    const copied=await copyText(card.body);
                    if (!store.matches(snap,true)) return;
                    cardInfo=copied?'已复制候选':'无法访问剪贴板，可插入草稿';draw();
                },
                insert(card) {
                    if (store.matches(snap,true) && editor.insert(card,result.pov)) {ui.afterPick();cardInfo='已插入草稿';draw();}
                },
                send(card) {return sendCard(card,result.pov,snap);},
            });
            ui.revealCards?.();
            cardInfo=(result.retried?'补写后可用 ':'可用 ')+cardList.length+' 条 · '+views[result.pov][0]+' · '+elapsed(start);
        } catch(e) {if(id===batch) cardInfo='候选未完成 · '+errorText(e);}
        finally {native?.dispose();if(candidateBatch===native) candidateBatch=null;if(id===batch) busy=false;draw();schedule();}
    }
    async function sendCard(card,pov,snap) {
        if (disposed || story || retrying || busy || !store.matches(snap,true) || card.body.trimStart().startsWith('/')) return;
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
    el('generate').onclick=generate;
    el('cancel').onclick=() => {candidateBatch?.cancel();batch++;busy=false;ui.timings?.([]);cardInfo='已停止本批';draw();schedule();};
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
            if (!field.reportValidity()) {el('pref-status').textContent='上限可留空，或填 128–32768 的整数。';return;}
            next[key]=field.value;
        }
        saveWriting(next);showAdvanced();el('pref-status').textContent='已保存，下次生成生效。';
    };
    el('pref-reset').onclick=()=>{saveWriting({});showAdvanced();el('pref-status').textContent='已恢复默认。';};
    el('category').onchange=() => {prefs().category=el('category').value;invalidateCards();c().saveSettingsDebounced();draw();};
    el('director-apply').onclick=async()=>{
        const text=el('direction').value.trim();
        if (!text || text.length>500) {cardInfo='请填写 1–500 字导演意图';draw();return;}
        if (store.current()?.foreshadow && ['waiting','due'].includes(store.snapshot().cue)) {
            el('cue-text').value=text;el('cue-turn').value='1';el('cue-entry').click();
            el('cue-error').textContent='已有待用提示。点「设定提示」会替换为这条导演意图。';return;
        }
        if (store.arm(text,1)) {
            el('cue-text').value=text;el('cue-turn').value='1';cardInfo='导演意图已设为下一条正文提示';inject();draw();
            try {await save();} catch { /* retry is available in the journal */ }
        }
    };
    for (const key of ['arm','disarm']) el(key).onclick=async() => {
        const text=el('cue-text').value.trim(), after=Number(el('cue-turn').value);
        if (key==='arm' && (!text || text.length>500 || !Number.isInteger(after) || after<1 || after>20)) {el('cue-error').textContent='请填写 1–500 字，回复序号为 1–20。';return;}
        if (store.arm(key==='arm'?text:'',after)) {
            inject();draw();ui.closeCue?.();
            try {await save();} catch { /* save exposes the affected chat and retry action */ }
        }
    };
    el('keep').onclick=async() => {if(store.partial(c().chat.at(-1),true)) {changed(c().chat.length-1);await save();}};
    root.ontoggle=draw;el('memory').addEventListener?.('storyleaf-page',draw);
    const resetPage=()=>{panelPage=0;pageStarts=[null];panelKey='';el('records').closest?.('.tw-memory-scroll')?.scrollTo?.(0,0);draw();};
    for (const field of ['view','viewer','subject','target']) el(field).onchange=resetPage;
    el('viewer').onchange=()=>{el('subject').value=el('viewer').value;el('target').value='';resetPage();};
    el('reverse').onclick=()=>{const a=el('subject').value,b=el('target').value;if (!a || !b) return;
        el('subject').value=b;ui.selectPeople('target',[...el('subject').options].map(o=>o.value).filter(n=>n!==b),a,a);resetPage();};
    el('older').onclick=()=>{panelPage++;el('records').closest?.('.tw-memory-scroll')?.scrollTo?.(0,0);draw();};
    el('newer').onclick=()=>{panelPage=Math.max(0,panelPage-1);el('records').closest?.('.tw-memory-scroll')?.scrollTo?.(0,0);draw();};
    el('focus').onchange=async()=>{historyView.invalidate();store.current().focus=el('focus').value.trim().slice(0,80);invalidateCards();inject();draw();await save();};
    el('save-retry').onclick=async()=>{
        if (failedSave!==store.current()?.id) return;
        try {await save();memoryInfo='记事已重新存盘';draw();} catch { /* save exposes retry */ }
    };
    for (const key of ['MESSAGE_EDITED','MESSAGE_DELETED','MESSAGE_SWIPED','WORLDINFO_UPDATED','WORLDINFO_SETTINGS_UPDATED']) host.on(key,historyView.invalidate);
    host.on('MESSAGE_UPDATED',i=>historyView.updated(i));
    host.on('CHAT_CHANGED',switched);
    host.on('CHAT_CREATED',async() => {if (store.begin()) {switched();await save();}});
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
        store.reconcile(c().chat.length-1);inject();
        const chat=c().chat; stopped=null;
        story={epoch,length:chat.length,lastMessage:chat.at(-1),last:chat.at(-1)?.mes,picked:editor.picked,start:performance.now()};
        editor.beforeSend();lastStory=story;storyInfo=type==='regenerate'?'正在重新生成正文':'正在生成正文';clearTimeout(timer);draw();
    });
    host.on('STREAM_TOKEN_RECEIVED',() => {if(story && !story.first) story.first=elapsed(story.start);});
    host.on('GENERATION_ENDED',() => {
        if (!story) return;
        const chat=c().chat, m=chat.at(-1);
        const completedBody=!m?.is_user && storyText(m) && (story.received || chat.length>story.length || m!==story.lastMessage || m.mes!==story.last);
        storyInfo=completedBody?'正文已生成 · '+elapsed(story.start)+(story.first?' · 首段 '+story.first:''):'正文未完成';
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
    document.addEventListener('visibilitychange',() => {if (!document.hidden) schedule();},{signal:life.signal});
    switched();
    return () => {disposed=true;candidateBatch?.cancel();epoch++;batch++;clearTimeout(timer);life.abort();host.dispose();ui.dispose?.();root.remove();};
}

