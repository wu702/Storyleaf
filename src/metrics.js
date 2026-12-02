export function tokenCounts(usage) {
    const count=n=>Number.isFinite(n) && n>=0?n:undefined;
    const input=count(usage?.prompt_tokens)??count(usage?.promptTokenCount)??count(usage?.input_tokens);
    const output=count(usage?.completion_tokens)??count(usage?.output_tokens)??
        (Number.isFinite(usage?.candidatesTokenCount)?usage.candidatesTokenCount+(usage.thoughtsTokenCount||0):undefined);
    return {input:usage?.input_tokens!==undefined && !('prompt_tokens' in usage) && input!==undefined?
        input+(usage.cache_read_input_tokens||0)+(usage.cache_creation_input_tokens||0):input,output};
}
export function usageText(receipts) {
    if (!receipts.length) return '无模型调用 · 输入 0 / 输出 0 token';
    const totals=receipts.map(tokenCounts);
    function field(key) {
        const known=totals.map(t=>t[key]).filter(Number.isFinite);
        if (!known.length) return '无回执';
        return known.reduce((a,b)=>a+b,0)+(known.length<totals.length?'（另有 '+(totals.length-known.length)+' 次无回执）':'');
    }
    return '输入 '+field('input')+' / 输出 '+field('output')+' token';
}
export function duration(ms) {return (ms/1000).toFixed(2)+' 秒';}
