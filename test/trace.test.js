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

test('color bands skip white paper, preserve colors and fit the board limit', () => {
    const {colorBands}=require('../public/trace-math');
    const n=48, pixels=new Uint8ClampedArray(4*n*n).fill(255);
    assert.deepEqual(colorBands(pixels,n,100),[]);
    for(let y=0;y<24;y++)for(let x=0;x<40;x++) pixels.set(x<20?[255,0,0,255]:[0,0,255,255],4*(y*n+x));
    const fills=colorBands(pixels,n,1000);
    assert.deepEqual(fills.map(s=>s.c).sort(),['#0000ff','#ff0000']);
    for(const s of fills){
        assert(s.bands && s.p.length<=600);
        for(let i=0;i<s.p.length;i+=4) assert(s.p[i+2]<=40 && s.p[i+3]<=24);
    }
    assert.equal(colorBands(pixels,n,1),null);
});
test('one undo removes an entire saved photo without touching hand strokes or the other person',()=>{
    const {createBoard}=require('../board');
    const board=createBoard(),group='1234567890abcdef12';
    const pen={p:[2,3,4,5],c:'#ff0000',w:4};
    board.start('a',{...pen,id:'hand-a'});
    board.start('a',{...pen,id:'color1',auto:true,bands:true,group});
    board.start('b',{...pen,id:'hand-b'});
    board.start('a',{...pen,id:'border',auto:true,group});
    const again=createBoard(board.snapshot());
    assert(again.view().strokes[1].bands);
    assert.equal(again.extend('a',{id:'color1',p:[1,2]}),null);
    assert.equal(again.undo('b',group),null);
    assert.deepEqual(again.undo('a'),['color1','border']);
    assert.deepEqual(again.view().strokes.map(s=>s.id),['hand-a','hand-b']);
    assert.equal(again.undo('a'),'hand-a');
});
