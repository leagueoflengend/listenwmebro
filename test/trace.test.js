const test = require('node:test');
const assert = require('node:assert/strict');
const {edges,attract} = require('../public/trace-math');

test('flat image has no strokes, contrasting step produces a thin outline', () => {
    const n=48, rgba=new Uint8ClampedArray(n*n*4).fill(255);
    assert.equal(edges(rgba,n).some(Boolean),false);
    for (let y=0;y<n;y++) rgba.fill(0,y*n*4,(y*n+n/2)*4);
    const peaks=edges(rgba,n);
    const row=peaks.slice(n*10,n*11);
    assert.equal(row.filter(Boolean).length,1);
    assert.ok(row[23] || row[24]);
});

test('snap moves only nearby points with bounded strength', () => {
    const mask=new Uint8Array(32*32);
    mask[16*32+15]=1;
    assert.deepEqual(attract(mask,32,2,2,8,1),[2,2]);
    assert.deepEqual(attract(mask,32,11.5,16.5,8,0),[11.5,16.5]);
    assert.deepEqual(attract(mask,32,11.5,16.5,8,.5),[13,16.5]);
    assert.deepEqual(attract(mask,32,-12,60,8,1),[-12,60]);
});

test('photo contours keep connected lines, skip isolated noise and limit batches', () => {
    const {contours}=require('../public/trace-math');
    const mask=new Uint8Array(480*480);
    mask[7]=1;
    assert.deepEqual(contours(mask,480),[]);
    mask.fill(1,480,960);
    const list=contours(mask,480);
    assert.ok(list.length>1);
    list.forEach((p,i)=>{
        assert.ok(p.length<=54 && p.length%2===0);
        if(i) assert.deepEqual(p.slice(0,2),list[i-1].slice(-2));
    });
    assert.equal(mask[480],1);
});
