const assert=require('node:assert/strict');

module.exports=async function({frame,result}) {
    const board=frame.locator('#tw-atlas'),place=board.locator('select');
    const focused=await place.locator('option:checked').textContent();
    await board.getByRole('button',{name:'在底图上标出 '+focused}).click();
    await board.getByLabel('X (%)',{exact:true}).fill('32.5');
    await board.getByLabel('Y (%)',{exact:true}).fill('67');
    await board.getByRole('button',{name:'保存坐标'}).click();
    const pin=board.locator('.tw-map-pin');
    await pin.waitFor();
    assert.equal(await pin.evaluate(p=>p.style.left),'32.5%');
    assert.equal(await pin.evaluate(p=>p.style.top),'67%');
    const meta=await frame.evaluate(()=>window.fx().chatMetadata.storyleaf.mapBoard);
    assert.equal(meta.placements[0].pins[0].name,focused);
    assert.ok(meta.placements[0].key.startsWith('host/'));
    await frame.locator('#tw-sections button[data-group="现场"]').click();
    await frame.locator('#tw-sections button[data-group="地点与路线"]').click();
    assert.equal(await board.locator('.tw-map-pin').count(),1);
    result.checks.push('A user-positioned map pin survives switching sections and retains its exact normalized coordinates.');
};