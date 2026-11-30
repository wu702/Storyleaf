import {installReleaseView} from './release-host.js';
import {getContext} from '/scripts/extensions.js';
import * as app from '/script.js';
import {hasPendingFileAttachment} from '/scripts/chats.js';
import {requestJSON} from './model.js';
import {startCandidateBatch} from './native-batch.js';

export function tavernHost() {
    const subscriptions = [];
    const key = 'storyleaf_scene_v2';
    function on(name, handler) {
        const {eventSource,eventTypes} = getContext();
        if (!eventTypes[name]) return;
        eventSource.on(eventTypes[name],handler);
        subscriptions.push(() => eventSource.removeListener(eventTypes[name],handler));
    }
    let injected={text:'',actor:'',revision:0};
    function inject(text,actor='') {
        if (text!==injected.text || actor!==injected.actor) injected={text,actor,revision:injected.revision+1};
        getContext().setExtensionPrompt(key,text,text ? app.extension_prompt_types.IN_CHAT : app.extension_prompt_types.NONE,1,false,app.extension_prompt_roles.SYSTEM);
    }
    return {context:getContext,on,inject,injection:()=>injected,
        installPerspective(view) {
            subscriptions.push(installReleaseView(view,{context:getContext,on,stop:app.stopGeneration,bias:app.getBiasStrings}));
        },save:() => getContext().saveChat(),
        startCandidateBatch:onRequest=>startCandidateBatch(getContext(),onRequest),
        ask:(...args) => requestJSON(getContext(),...args),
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
