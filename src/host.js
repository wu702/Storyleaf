import {getRegexedString,getRegexScripts,regex_placement} from '/scripts/extensions/regex/engine.js';
import * as worldInfo from '/scripts/world-info.js';
import {candidateBookEntries,referenceMapEntry} from './lore.js';
import {writingBookEntry} from './map-writing.js';
import {collectMapSources} from './map-sources.js';
import {boundCatalogEntries} from './map-catalog.js';
import {installReleaseView} from './release-host.js';
import {getContext,extensionNames} from '/scripts/extensions.js';
import {getCurrentUserHandle} from '/scripts/user.js';
import {savedMemoryHeader} from './memory-checkpoint.js';
import * as app from '/script.js';
import {hasPendingFileAttachment} from '/scripts/chats.js';
import {requestTaskJSON} from './task-model.js';
import {startCandidateBatch,currentPresetSources} from './native-batch.js';

export function tavernHost() {
    const subscriptions = [];
    const key = 'storyleaf_scene_v2';
    function on(name, handler, last=false) {
        const {eventSource,eventTypes} = getContext();
        if (!eventTypes[name]) return;
        if (last && eventSource.makeLast) eventSource.makeLast(eventTypes[name],handler);
        else eventSource.on(eventTypes[name],handler);
        subscriptions.push(() => eventSource.removeListener(eventTypes[name],handler));
    }
    let injected={text:'',actor:'',revision:0};
    const atlasFiles=new Map();
    async function readLocalAtlasFile(file) {
        const ext='third-party/Horae-Scene-Map';
        if (!['index.js','locations.mjs'].includes(file) || !extensionNames.includes(ext) || getContext().extensionSettings?.disabledExtensions?.includes(ext)) return null;
        if (!atlasFiles.has(file)) atlasFiles.set(file,fetch('/scripts/extensions/'+ext+'/'+file,{credentials:'same-origin',redirect:'error'})
            .then(async response=>{if(!response.ok)return null;const text=await response.text();return text.length<300000?text:null;})
            .catch(()=>null));
        return atlasFiles.get(file);
    }
    function inject(text,actor='') {
        if (text!==injected.text || actor!==injected.actor) injected={text,actor,revision:injected.revision+1};
        getContext().setExtensionPrompt(key,text,text ? app.extension_prompt_types.IN_CHAT : app.extension_prompt_types.NONE,1,false,app.extension_prompt_roles.SYSTEM);
    }
    function worldEntrySettings(c,avatar) {
        const scripts=getRegexScripts({allowedOnly:true}).filter(r=>!r.disabled && r.promptOnly &&
            r.placement?.includes(regex_placement.WORLD_INFO));
        const dynamicReplacement=scripts.some(r=>[r.findRegex,r.replaceString,...(r.trimStrings||[])]
            .some(value=>/\{\{(?!\s*(?:user|char)\s*\}\})/iu.test(value||'')));
        return {characterFile:avatar.replace(/\.[^.]+$/u,''),tags:c.tagMap?.[avatar],
            render:(e,text)=>dynamicReplacement?'':getRegexedString(text,regex_placement.WORLD_INFO,{depth:e.position===4?(e.depth??4):null,isMarkdown:false,isPrompt:true}),
            caseSensitive:worldInfo.world_info_case_sensitive,wholeWords:worldInfo.world_info_match_whole_words};
    }
    return {context:getContext,on,inject,injection:()=>injected,checkpointUser:getCurrentUserHandle,
        async savedMemory(chat) {
            const c=getContext(),actor=c.characters?.[c.characterId];
            if(c.groupId || !chat || c.getCurrentChatId()!==chat || !actor?.avatar) return null;
            const response=await fetch('/api/chats/get',{method:'POST',cache:'no-store',headers:c.getRequestHeaders(),signal:AbortSignal.timeout(8000),
                body:JSON.stringify({ch_name:actor.name,avatar_url:actor.avatar,file_name:chat.replace(/\.jsonl$/iu,'')})});
            return savedMemoryHeader(response);
        },
        async mapSources(readers) {
            const c=getContext(),avatar=c.characters?.[c.characterId]?.avatar||'';
            const extraBooks=worldInfo.world_info?.charLore?.find(row=>row.name===avatar.replace(/\.[^.]+$/u,''))?.extraBooks||[];
            const globalBooks=worldInfo.selected_world_info??worldInfo.world_info?.globalSelect;
            const [entries,raw]=await Promise.all([worldInfo.getSortedEntries(),boundCatalogEntries(c,extraBooks,worldInfo.loadWorldInfo,globalBooks)]);
            const liveBooks=new Set(raw.map(e=>e.world));
            const catalogEntries=[...raw,...entries.filter(e=>!liveBooks.has(e.world))];
            return collectMapSources(c,entries,readers,{extraBooks,catalogEntries,globalBooks,readLocalFile:readLocalAtlasFile,renderEntry:worldEntrySettings(c,avatar).render});
        },
        async candidateLore(task) {
            const c=getContext(),avatar=c.characters?.[c.characterId]?.avatar||'';
            const entries=await worldInfo.getSortedEntries();
            return candidateBookEntries(entries.filter(e=>!referenceMapEntry(e)).map(e=>writingBookEntry(e,task.viewer)),task,worldEntrySettings(c,avatar));
        },
        installPerspective(view) {
            subscriptions.push(installReleaseView(view,{context:getContext,on,stop:app.stopGeneration,bias:app.getBiasStrings}));
        },save:() => getContext().saveChat(),
        startCandidateBatch:(onRequest,snapshot)=>startCandidateBatch(getContext(),onRequest,snapshot),
        presetSources:(type='normal')=>currentPresetSources(getContext(),type),
        ask:(...args) => requestTaskJSON(getContext(),...args),
        async locate(index) {
            const find=() => document.querySelector('#chat .mes[mesid="'+index+'"]');
            if (app.isBoundedChatSurfaceView?.()) return app.jumpBoundedChatSurfaceToMessage(index);
            if (!find()) await app.showMoreMessages?.(getContext().chat.length-index);
            find()?.scrollIntoView({block:'center'});
        },
        retryStory:() => app.Generate('regenerate'),
        async sendStory() {
            if (app.isGenerating() || app.online_status==='no_connection') throw Error('宿主暂时无法发送');
            if (hasPendingFileAttachment()) throw Error('输入框有待发送附件，请先处理附件');
            return app.Generate('normal');
        },
        dispose() { for (const off of subscriptions.splice(0)) off(); inject(''); }};
}
