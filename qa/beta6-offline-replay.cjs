// Node preload for the fictional live-test harness. Replay a recorded model
// response locally and compare the assembled messages; never forward a fetch.
const fs=require('node:fs'),{createHash}=require('node:crypto');
const data=JSON.parse(fs.readFileSync(process.env.STORYLEAF_REPLAY_INPUT,'utf8'));
const checks=[];
const hash=messages=>createHash('sha256').update(JSON.stringify(messages)).digest('hex');
global.fetch=async(url,init)=>{
    if(String(url)!=='https://api.deepseek.com/chat/completions')throw Error('offline: unexpected URL');
    const dto=JSON.parse(init.body),expected=data.requests[checks.length];
    if(!expected || !!dto.stream!==!!expected.stream)throw Error('offline: call sequence changed');
    checks.push({kind:expected.kind,prior:hash(expected.messages),current:hash(dto.messages)});
    fs.writeFileSync(process.env.STORYLEAF_REPLAY_HASHES,JSON.stringify(checks,null,2));
    const model='recorded-fixture';
    if (!dto.stream) return Response.json({model,usage:expected.usage,choices:[{message:{role:'assistant',content:expected.output},finish_reason:'stop'}]});
    const chunk={model,usage:expected.usage,choices:[{index:0,delta:{content:expected.output},finish_reason:null}]};
    return new Response('data: '+JSON.stringify(chunk)+'\n\ndata: [DONE]\n\n',{headers:{'content-type':'text/event-stream'}});
};
