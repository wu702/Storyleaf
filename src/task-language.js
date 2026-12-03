// Choose a language for auxiliary instructions; quote offsets always refer to the original text.
export function taskLanguage(samples, explicit = '') {
    const request = String(explicit || '').trim();
    if (/^(?:en(?:-[a-z]+)?|english|英文|英语)$/iu.test(request)) return 'en';
    if (/^(?:zh(?:-[a-z]+)?|chinese|中文|汉语)$/iu.test(request)) return 'zh';
    const overrides = [...request.matchAll(/(?:请?用|改用|使用|写成|以)\s*(中文|英文|英语|汉语)|(?:write|reply|respond|narrate|answer|draft|switch)\s+(?:(?:to|in)\s+)?(english|chinese)\b/giu)];
    for (const match of overrides.reverse()) {
        const prefix = request.slice(0, match.index);
        if (/(?:不要|不必|别|don't |do not |never )$/iu.test(prefix)) continue;
        return /英文|英语|english/iu.test(match[1] || match[2]) ? 'en' : 'zh';
    }
    const lines = Array.isArray(samples) ? samples : [samples];
    for (let i = lines.length - 1; i >= 0; i--) {
        const line = String(lines[i] || '').trim();
        const han = line.match(/\p{Script=Han}/gu)?.length || 0;
        const words = line.match(/[A-Za-z]+(?:['’][A-Za-z]+)?/gu) || [];
        if (han && han >= words.length) return 'zh';
        if (words.length >= 2 || (words.length === 1 && !han)) return 'en';
        if (han) return 'zh';
    }
    return 'zh';
}
