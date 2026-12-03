import test from 'node:test';
import assert from 'node:assert/strict';
import {readerMessages,readerText,writingCardFields} from '../src/author.js';
import {collectMapSources} from '../src/map-sources.js';
import {authoredAtlasNotes} from '../src/text-atlas.js';

test('reference-only blocks in a card field are readable as a source but never promote its internal scenery or familiarity',async()=>{
    const field='😀 Mara is a clockmaker.\n[Storyleaf reference map]\nPlaces: Mercury Closet\nMara is familiar with Mercury Closet.\n[/Storyleaf reference map]\nMara works at North Clinic.';
    const persona='白鹭会雕木头。\n[叙笺参考地图]\n地点：青铜柳巷\n[/叙笺参考地图]\n白鹭就读于雪港中学。';
    const c={name1:'白鹭',name2:'Mara',characters:[{data:{}}],characterId:0,getCharacterCardFields:()=>({description:field,persona})};
    const sources=await collectMapSources(c,[],['白鹭','Mara']);
    const ref=authoredAtlasNotes(sources,'白鹭','白鹭');
    for(const [label,raw] of [['Mercury Closet',field],['青铜柳巷',persona]]) {
        const note=ref.find(p=>p.spatial.place===label);assert.ok(note);
        assert.equal(raw.slice(note.quoteStart,note.quoteStart+note.quote.length),note.quote);
    }
    for(const who of ['白鹭','Mara']) {
        const writing=authoredAtlasNotes(sources,who,'白鹭',{purpose:'writing'});
        assert.ok(!JSON.stringify(writing).includes('Mercury Closet'));assert.ok(!JSON.stringify(writing).includes('青铜柳巷'));
        assert.ok(writing.some(n=>n.spatial.place===(who==='Mara'?'North Clinic':'雪港中学')));
    }
    const publicFields=writingCardFields({description:field,persona});
    assert.match(publicFields.description,/clockmaker[\s\S]+North Clinic/);
    assert.match(publicFields.persona,/雕木头[\s\S]+雪港中学/);
});

test('native content parts and field boundaries preserve normal text outside explicit reference sections',()=>{
    const media={type:'image_url',image_url:{url:'test.png'}};
    const parts=[{type:'text',text:'ordinary [Storyleaf ref'},{type:'text',text:'erence map]Buried Stair'},media,
        {type:'text',text:' and room[/Storyleaf reference map] lamp lit.'}];
    const [clean]=readerMessages([{role:'system',content:parts}]);
    assert.equal(clean.content.map(p=>p.text||'').join(''),'ordinary  lamp lit.');
    assert.deepEqual(clean.content[2],media);
    const open='begin[叙笺参考地图]独特标记';
    assert.equal(readerMessages([{content:open+'\nNext intact biography.'}],{description:open})[0].content,'begin\nNext intact biography.');
    assert.equal(readerText('ordinary reference map label'),'ordinary reference map label');
});
