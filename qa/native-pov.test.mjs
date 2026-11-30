import test from 'node:test';
import assert from 'node:assert/strict';
import {writingFrame} from '../src/context.js';

const forms=[
    ['你把灯收好。','second','你'],
    ['他抬起手，望向她。','third','他'],
    ['她握住纸条，看了他一眼。','third','她'],
    ['守门人转身以后，兰舟抬起灯。','third','兰舟'],
    ['抬起灯，低声问：“我可以进来吗？”','omit',undefined],
    ['You step closer.','second','You'],
    ['She turns to the boat.','third','She'],
    ['兰舟は扉を開けた。','third','兰舟'],
];
for (const [text,pov,subject] of forms) {
    test('player narration remains anchored after character addresses them: '+text,()=>{
        const frame=writingFrame([{index:1,name:'兰舟',user:true,text},{index:2,name:'守门人',user:false,text:'我低头看着你。'}],'兰舟','守门人');
        assert.equal(frame.pov,pov);
        assert.equal(frame.playerSubject,subject);
    });
}
