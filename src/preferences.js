// Account preferences affect future writing, never the evidence stored in a chat.
export const evidenceLimits=Object.freeze({
    light:{items:2,characters:240},
    standard:{items:5,characters:480},
    rich:{items:7,characters:720},
});
export function writingPreferences(value={}) {
    const optional=value?.customBody===true?{customBody:true}:{};
    for (const key of ['bodyTokens','cardTokens']) {
        const n=Number(value?.[key]);
        if (Number.isInteger(n) && n>=128 && n<=32768) optional[key]=n;
    }
    for (const key of ['bodyStyle','cardStyle']) {
        if (typeof value?.[key]==='string' && value[key].trim()) optional[key]=value[key].trim().slice(0,500);
    }
    return {
        ...optional,
        evidence:Object.hasOwn(evidenceLimits,value?.evidence)?value.evidence:'standard',
        count:['1','2','3','4'].includes(String(value?.count))?String(value.count):'auto',
        length:['short','expanded'].includes(value?.length)?value.length:'auto',
    };
}

