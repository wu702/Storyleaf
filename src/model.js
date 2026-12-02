import {jsonAnswer} from './state.js';

// Some presets append status panels or commentary to an otherwise valid answer.
// Walk top-level values so braces in dialogue or nested example data stay intact.
function batchAnswer(content,field) {
    const text=String(content??'').trim().replace(/^(?:<(think|thinking)>[\s\S]*?<\/\1>\s*)+/iu,'');
    const problems=field==='cards'?'候选':'审卡';
    const stack=[];
    let quoted=false,escaped=false,start=0,answer;
    for (let i=0;i<text.length;i++) {
        const ch=text[i];
        if (!stack.length) {
            if (ch!=='{' && ch!=='[') continue;
            start=i;
        }
        if (quoted) {
            if (escaped) escaped=false;
            else if (ch==='\\') escaped=true;
            else if (ch==='"') quoted=false;
        } else if (ch==='"') quoted=true;
        else if (ch==='{' || ch==='[') stack.push(ch==='{'?'}':']');
        else if (ch==='}' || ch===']') {
            if (ch!==stack.pop()) throw new SyntaxError(problems+'回复的括号不完整');
            if (stack.length || text[start]!=='{') continue;
            let value;
            try {value=JSON.parse(text.slice(start,i+1));}
            catch {continue;}
            if (!Array.isArray(value?.[field])) continue;
            if (answer) throw new SyntaxError(problems+'回复含有多份结果');
            answer=value;
        }
    }
    if (!answer || stack.length && text.slice(start).includes('"'+field+'"'))
        throw new SyntaxError(problems+'回复缺少完整的 '+field+' 数组');
    return answer;
}

export function parseModelReply(c,reply,field) {
    const content=typeof reply==='string' ? reply :
        reply?.choices?.[0]?.message?.content ?? reply?.choices?.[0]?.text ??
        reply?.candidates?.[0]?.content?.parts?.filter(p=>!p.thought).map(p=>p.text||'').join('') ??
        c.extractMessageFromData?.(reply);
    const text=Array.isArray(content) ? content.filter(p=>p?.type==='text').map(p=>p.text).join('') : content;
    return field ? batchAnswer(text,field) : jsonAnswer(text);
}

export async function requestJSON(c,system,data,budget,onUsage) {
    const request={systemPrompt:system,prompt:JSON.stringify(data),responseLength:budget,trimNames:false};
    let reply;
    try {reply=await (c.generateRawData ? c.generateRawData(request) : c.generateRaw(request));}
    finally {onUsage?.(reply?.usage??reply?.usageMetadata);}
    return parseModelReply(c,reply);
}
