const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createGarden, checkIn, writeDiary, vnDate} = require('../garden');
const {createPlanets} = require('../planet');
const {roll, GOALS} = require('../duo');
const flowers = require('../flowers');
const pets = require('../pets');
const DAY=86400000, MIN=60000, zero=Date.parse('2026-12-28T08:00:00+07:00');
function setup() {
    const users=new Map([['1',{account:'an'}],['2',{account:'vy'}]]);
    const g=createGarden();
    const p=createPlanets(g,x=>x);
    const act=(action,who='an',payload={},t=zero)=>p.act(who,{action,...payload},t,users);
    act('pair','an',{id:'2'});
    act('pair','vy',{id:'1'});
    const view=(t=zero,who='an')=>p.view(who,t,users).rewards;
    const water=t=>['an','vy'].forEach(u=>checkIn(g,u,t));
    const listen=(minutes,t=zero)=>{
        for(let i=0;i<=minutes*4;i++) p.sync(t+i*15000,new Set(['an','vy']),i<minutes*4);
    };
    return {users,g,p,act,view,water,listen,w:g.planets[0]};
}
test('all activities, both players, one payout and one shared chest',()=>{
    const {g,p,act,view,water,listen,w}=setup();
    assert.ok(act('chest').error);
    water(zero);
    listen(120);
    assert.equal(view().pending,65);
    assert.equal(p.mark('an','game',zero,'an'),false);
    assert.equal(p.mark('an','game',zero,'third'),false);
    assert.ok(p.mark('an','game',zero,'vy'));
    for (const u of w.pair) {
        writeDiary(g,u,{note:'hey'},zero);
        p.mark(u,'care',zero);
        w.flowers[w.pair.indexOf(u)]={name:'Lan',picked:true};
        act('gift',u);
    }
    assert.equal(view().pending,120);
    act('task');
    assert.ok(act('task','vy').error);
    assert.equal(g.wallets.an.coins,120);
    act('chest','vy');
    assert.ok(act('chest').error);
    assert.equal(g.wallets.an.coins,120+view().chest.coins);
    assert.equal(g.wallets.vy.coins,g.wallets.an.coins);
    const copy=createPlanets(createGarden(structuredClone(g)),x=>x);
    assert.ok(copy.act('vy',{action:'chest'},zero).error);
    assert.ok(copy.act('an',{action:'task'},zero).error);
    assert.equal(view(zero+DAY).chest,null);
});
test('exact chest distribution and inclusive ranges',()=>{
    const hist={};
    for(let i=0;i<100;i++) {
        let first=true;
        const draw=r=>roll(()=>first?(first=false,(i+.5)/100):r);
        const low=draw(0); first=true;
        const high=draw(.99999);
        const name=[low.name,low.coins,high.coins].join('/');
        hist[name]=(hist[name]||0)+1;
    }
    assert.deepEqual(hist,{'Thường/5/15':60,'Hiếm/20/35':25,'Sử thi/40/70':12,'Huyền thoại/100/150':3});
});
test('Vietnam streaks, carry over pending rewards, grace until midnight, one-time prizes',()=>{
    const {act,view,water,listen,w,g}=setup();
    for(let i=0;i<100;i++) {
        water(zero+i*DAY); listen(5,zero+i*DAY);
    }
    const now=zero+99*DAY;
    assert.equal(view(now).streak,100);
    assert.deepEqual(view(now).milestones,[3,7,14,30,100]);
    assert.ok(w.built.includes('fox') && w.built.includes('lantern'));
    act('task','vy',{},now);
    assert.equal(g.wallets.vy.coins,2110);
    assert.equal(view(now+DAY).streak,100);
    assert.equal(view(now+2*DAY).streak,0);
    for(let i=2;i<=4;i++){water(now+i*DAY);listen(5,now+i*DAY);}
    assert.equal(view(now+4*DAY).streak,3);
    assert.equal(view(now+4*DAY).pending,45);
});
test('old paid day never pays twice; listening counts across midnight',()=>{
    const {w,view,act,water,listen}=setup();
    water(zero);w.day={date:vnDate(zero),ms:5*MIN,paid:true};
    assert.ok(act('task').error);
    listen(6,Date.parse('2026-12-28T23:54:55+07:00'));
    assert.equal(view(zero+DAY).pending,5);
});
test('funds preserve wallet sums, reject stale/double/invalid payments, unlock all purchases',()=>{
    const {g,act,view,w}=setup();
    for(const u of w.pair)g.wallets[u]={coins:40000,food:0,treats:0};
    const money=()=>g.wallets.an.coins+g.wallets.vy.coins;
    const give=(u,id,amount,before,remaining)=>act('fund',u,{id,amount,before,remaining});
    for(const x of ['1',-1,0,0.5,301,NaN,Infinity])assert.ok(give('an','lux',x,0,300).error);
    assert.ok(!give('an','lux',50,0,300).error);
    assert.ok(give('an','lux',50,0,300).error);
    assert.ok(act('refund','vy',{id:'lux'}).error);
    assert.equal(view(zero,'vy').funds[0].theirs,50);
    act('refund','an',{id:'lux',before:50,remaining:250});
    assert.equal(money(),80000);
    for (const [id,,price] of GOALS) {
        assert.ok(!give('vy',id,price/2,0,price).error);
        assert.ok(!give('an',id,price/2,0,price/2).error);
        assert.ok(w.built.includes(id));
        assert.ok(act('refund','an',{id}).error);
        assert.ok(give('an',id,1,0,1).error);
    }
    assert.equal(money(),80000-GOALS.reduce((sum,a)=>sum+a[2],0));
    assert.ok(!act('companion','an',{id:'dragon'}).error);
    assert.ok(act('companion','an',{id:'dragon'}).error);
    act('companion','vy',{id:'dragon'});
    assert.equal(view().pending,10);
});
test('legacy flowers keep payout, new profits cap, ripe pots persist until next day',()=>{
    const {g}=setup();
    for(let i=0;i<3;i++) {
        const f=flowers.plant(g,'an','lotus',zero).flower;
        f.waters=6;
        if (!i) delete f.contract;
    }
    assert.equal(flowers.pick(g,g.flowers[0].id,zero).reward,480);
    assert.equal(flowers.pick(g,g.flowers[0].id,zero).reward,220);
    const last=g.flowers[0].id;
    assert.ok(flowers.pick(g,last,zero).error);
    assert.equal(flowers.pick(g,last,zero+DAY).reward,220);
});
test('cap pet trips and play coins without blocking care',()=>{
    const {g,act}=setup();
    g.wallets.an={coins:1000,food:0,treats:0};
    const pet=pets.buy(g,'an','cat',{},zero).pet;
    pet.xp=2500;
    for(let i=0;i<3;i++) {
        const time=zero+i*60*MIN;
        assert.equal(pets.care(g,'an',pet.id,'play',time).found,i===2?0:5);
        assert.ok(!act('go','an',{id:pet.id},time).error);
        assert.ok(!act('return','vy',{},time+30*MIN).error);
    }
    assert.ok(act('go','an',{id:pet.id},zero+180*MIN).error);
    assert.ok(!act('go','an',{id:pet.id},zero+DAY).error);
});
