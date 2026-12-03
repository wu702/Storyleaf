import * as completion from '/scripts/openai.js';
import {taskApiConnection,requestCustomCompletion} from './custom-api.js';
import {yaml} from '/lib.js';
import {confirmProxy} from './native-batch.js';
import {applyTaskTransport,clearTaskStops} from './preset-scope.js';
import {parseModelReply,requestJSON} from './model.js';

// generateRawData temporarily changes the active host's output limit. A
// background extractor can outlive the click which starts a new story.
// Build its request on a private copy, as the candidate assembler does.
export async function requestTaskJSON(c,system,data,budget,onUsage,signal) {
    const custom=taskApiConnection(c);
    const messages=[{role:'system',content:system},{role:'user',content:JSON.stringify(data)}];
    if (custom) {
        let reply;
        try {reply=await requestCustomCompletion(c,custom,messages,budget,signal);}
        finally {onUsage?.(reply?.usage);}
        return parseModelReply(c,reply);
    }
    if (c.mainApi!=='openai') return requestJSON(c,system,data,budget,onUsage);
    const settings=structuredClone(c.chatCompletionSettings);
    Object.assign(settings,{stream_openai:false,n:1,function_calling:false,enable_web_search:false,request_images:false,openai_max_tokens:budget});
    const scoped=applyTaskTransport(settings,yaml);
    const {generate_data:dto}=await completion.createGenerationParameters(scoped,completion.getChatCompletionModel(scoped),'quiet',messages,
        {agentMode:false,allowToolCalls:false});
    clearTaskStops(dto);
    await confirmProxy(dto.reverse_proxy,c);
    signal?.throwIfAborted();
    let reply;
    try {
        const response=await fetch('/api/backends/chat-completions/generate',{
            method:'POST',headers:c.getRequestHeaders(),body:JSON.stringify(dto),signal,
        });
        if (!response.ok) throw Error('叙笺任务请求失败（HTTP '+response.status+'）');
        reply=await response.json();
        if (reply?.error) throw Error(String(reply.error.message||'模型返回错误').slice(0,140));
    } finally {onUsage?.(reply?.usage??reply?.usageMetadata);}
    return parseModelReply(c,reply);
}
