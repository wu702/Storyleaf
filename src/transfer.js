// One recognizer for the just-sent scene and the later ledger. Preserve source
// offsets, require identified participants and an accomplished physical action.
const quotes=/“[^”]*(?:”|$)|「[^」]*(?:」|$)|『[^』]*(?:』|$)|‘[^’]*(?:’|$)|"[^"]*(?:"|$)/gu;
const indirect=/[？?]|(?:如果|假如|倘若|要是|等到.{0,8}再|打算|准备|计划|想要|想把|想将|想过|希望|试图|决定要|将要|正要|本想|差点|能否|能不能|可否|可以把|要把|会把|能把|可把|没有|并未|还没|不要|不会|拒绝|不肯|听说|据说|想象|回忆|记得|梦见)/u;
const direct=/(?:^|[。！？!?.\n])\s*(?:(?:到了|等到)[^。！？?\n，,]{1,16}[，,])?([\p{L}〔〕]{1,16}?)(?:在[^，。！？?\n]{1,18}?)?(?:亲手|已经|随即)?(?:把|将)([\p{L}\p{N}]{1,24}?)(?:(?:交到|交回到|递到|放到|放进|交还到)([\p{L}〔〕]{1,16}?)(?:的)?(?:手里|手中|掌心)|(?:递给了|交给了|还给了|交还给了)([\p{L}〔〕]{1,16}?))(?=[。！!\n]|$)/gu;
const observed=/(?:^|[。！？!?.\n])\s*(我(?:在[^，。！？；\n]{1,14}[，,]\s*)?(?:亲眼)?(?:看见|看到|见到)([\p{L}〔〕]{1,16}?)(?:亲手)?从([\p{L}〔〕]{1,16}?)(?:手中|手里)(?:接回|接过|接下)了?([\p{L}\p{N}]{1,24}))(?=[，。！；,;\n]|$)/gu;
const indirectEnglish=/\b(?:if|unless|would|might|could|should|will|never|not|almost|before|whether|pretended|planned|wanted|supposed|thought|imagined|remembered|heard|said|claimed|dreamed|dreamt)\b|n['’]t\b|\?/iu;
const escapeName=name=>name.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&');

export function witnessedTransfers(sources,previous=[],participants=[]) {
    const names=new Set([...participants,...sources.map(r=>r.name),...previous.flatMap(n=>n.known||[])]);
    const found=[];
    for (const row of sources) {
        const text=row.text.replace(quotes,q=>'\u0000'.repeat(q.length));
        const identify=word=>/^(?:我|I|me)$/u.test(word)?row.name:word;
        function add(match,quote,giver,holder,item,witnessed) {
            const start=match.index+match[0].indexOf(quote);
            const end=text.slice(start).search(/[。！？.!?\n]/u);
            const sentence=text.slice(start,end<0?undefined:start+end+1);
            if (indirect.test(sentence)) return;
            giver=identify(giver);holder=identify(holder);
            if (!names.has(giver) || !names.has(holder) || giver===holder) return;
            found.push({kind:'物品',mode:'state',subject:item,slot:item+'持有人',value:'由'+holder+'持有',
                giver,holder,known:[...new Set(witnessed?[row.name,holder,giver]:[giver,holder])],source:row.id,
                quote,quoteStart:start,knowledge:'直接见闻',retention:'持续',dependsOn:[]});
        }
        // Only source-named parties and an accomplished narrative verb qualify.
        // Masked speech, reported transfers, questions and wishes cannot move an item.
        const namesPattern=[...names].filter(Boolean).sort((a,b)=>b.length-a.length).map(escapeName).join('|');
        if (namesPattern && /\b(?:handed|gave|passed|returned|hand|give|pass)\b/iu.test(text)) {
            const person='(?:'+namesPattern+'|I|me)';
            const en=new RegExp('^(?:(?:At|By|Beside|Near|Outside|Inside) [^,.;!?\\n]{1,80},\\s*)?(?:(I (?:personally )?(?:saw|watched))\\s+)?('+person+')\\s+(handed|gave|passed|returned|hand|give|pass)\\s+(?:(?:the|a|an|my|your|her|his|their)\\s+)?([\\p{L}\\p{N}][\\p{L}\\p{N} ’\\x27-]{0,75}?)\\s+to\\s+('+person+')(?:\\s+(?:by|at|beside|outside|near|inside)\\s+[^.;!?\\n]{1,70})?$','iu');
            const receiverFirst=new RegExp('^('+person+')\\s+(?:handed|gave|passed)\\s+('+person+')\\s+(?:the|a|an|my|your|her|his|their)\\s+([\\p{L}\\p{N}][\\p{L}\\p{N} ’\\x27-]{0,70})$','iu');
            for (const sentence of text.matchAll(/(?:^|(?<=[。！？；;.!?\n]))\s*([^。！？；;.!?\n]+)(?=[。！？；;.!?\n]|$)/gu)) {
                const quote=sentence[1].trim();
                if (indirectEnglish.test(quote) || /[\u0000:：“”]/u.test(quote) || text[sentence.index+sentence[0].length]==='?') continue;
                const match=en.exec(quote);
                if (match && (!!match[1]===/^(?:hand|give|pass)$/iu.test(match[3]))) {
                    add(sentence,quote,match[2],match[5],match[4].trim(),!!match[1]);
                } else {
                    const reversed=receiverFirst.exec(quote);
                    if(reversed) add(sentence,quote,reversed[1],reversed[2],reversed[3].trim(),false);
                }
            }
        }
        for (const match of text.matchAll(direct)) {
            const [,giver,item,intoHand,givenTo]=match;
            add(match,match[0].replace(/^[。！？!?.\s]+/u,''),giver,intoHand||givenTo,item,false);
        }
        if (row.user) for (const match of text.matchAll(observed)) {
            const [,quote,holder,giver,item]=match;
            add(match,quote,giver,holder,item,true);
        }
    }
    return found.slice(-3);
}
