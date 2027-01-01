const test = require('node:test');
const assert = require('node:assert/strict');
const { createGarden, checkIn } = require('../garden');
const { createPlanets } = require('../planet');
const start = Date.parse('2026-12-28T12:00:00+07:00');
function fixture(t = start) {
    const g = createGarden();
    const users = new Map([['a',{account:'an'}],['a2',{account:'an'}],['b',{account:'binh'}],['c',{account:'chi'}]]);
    const engine = createPlanets(g, u => u);
    const act = (action, id, who = 'an') => engine.act(who, { action, id }, t, users);
    const view = (who = 'an') => engine.view(who,t,users);
    const advance = (seconds, playing = true, names = ['an','binh']) => {
        engine.sync(t,new Set(names),playing);
        while (seconds > 0) {
            const step = Math.min(15, seconds);
            t += step * 1000;
            engine.sync(t,new Set(names),playing);
            seconds -= step;
        }
    };
    const pair = () => { act('pair','b'); act('pair','a','binh'); };
    return { g, engine, users, act, view, advance, pair };
}
test('mutual selection, no pairing with duplicate tab, expires after five minutes', () => {
    const { act, view, advance, pair } = fixture();
    assert.equal(view().candidates.length,2);
    assert.ok(act('pair','a2').error);
    act('pair','b');
    assert.ok(view('binh').candidates[0].waiting);
    advance(301);
    assert.ok(!view('binh').candidates[0].waiting);
    pair();
    assert.equal(view().partner,'binh');
    assert.equal(view('chi').candidates.length,0);
    assert.ok(act('buy','house','chi').error);
});
test('only time playing with the selected partner counts, including partial minutes and reload', () => {
    const { g, engine, users, advance, pair, view } = fixture();
    pair();
    advance(40); advance(100,false); advance(200,true,['an','an','chi']); advance(19);
    assert.equal(view().energy,0);
    advance(1);
    assert.equal(view().energy,1);
    const restored = createPlanets(createGarden(JSON.parse(JSON.stringify(g))), x=>x);
    assert.equal(restored.view('binh',start,users).seconds,60);
    engine.sync(start+9999999,new Set(['an','binh']),true);
    assert.equal(view().seconds,90);
});
test('both check in, reward once each, furniture shared and paid once', () => {
    const { g, act, advance, pair, view } = fixture();
    pair();
    assert.ok(act('buy','house').error);
    advance(300);
    checkIn(g,'an',start);
    assert.ok(act('task').error);
    checkIn(g,'binh',start);
    assert.ok(!act('task').error);
    assert.ok(act('task',null,'binh').error);
    assert.equal(view('binh').coins,15);
    assert.ok(act('buy','lamp').error);
    act('buy','house');
    assert.ok(act('buy','sofa').error);
    act('buy','lamp');
    assert.equal(view().coins,0);
    assert.ok(act('buy','lamp','binh').error);
    assert.deepEqual(view('binh').built,['house','lamp']);
    assert.equal(view('binh').coins,15);
});
test('split listening at midnight in Viet Nam', () => {
    const { pair, advance, view } = fixture(Date.parse('2026-12-28T23:59:55+07:00'));
    pair(); advance(60);
    assert.equal(view().task.minutes,0);
    advance(5);
    assert.equal(view().task.minutes,1);
});
test('trips, flowers and gifts cannot be collected twice or early', () => {
    const { g, act, advance, pair, view } = fixture();
    pair();
    g.pets.push({ id:'cat', owner:'binh', name:'Mít' });
    assert.ok(act('go','fake').error);
    act('go','cat');
    assert.ok(act('return').error);
    advance(1800,false);
    act('return');
    assert.ok(act('return').error);
    assert.equal(view().coins,5);
    act('plant');
    assert.equal(view().coins,0);
    assert.ok(act('pick').error);
    advance(3600,false);
    assert.ok(act('gift').error);
    act('pick'); act('gift');
    assert.ok(act('gift').error);
    assert.equal(view('binh').received.count,1);
    assert.equal(view().received,null);
});

test('room integration: two accounts, real play/pause, duplicate tab, disconnect and save', async () => {
    const { attachHandlers } = require('../handlers');
    const { Room } = require('../room');
    let time = start, connect, saved;
    const now = () => time;
    const room = Object.assign(new Room(now), { mode: 'couple' });
    const sockets = new Map();
    const io = {
        on(event, fn) { if (event === 'connection') connect = fn; },
        to(id) { return { emit(event, data) {
            for (const [sid,s] of sockets) if (id === sid || id === 'room') s.emit(event, data);
        } }; }
    };
    const server = attachHandlers({ io, room, now, saveGarden: g => { saved = structuredClone(g); } });
    function join(id, token) {
        const events = {}, inbox = {};
        const s = { id, join() {}, to: io.to, on(k, fn) { events[k] = fn; }, emit(k,v) { inbox[k] = v; } };
        sockets.set(id,s);
        connect(s);
        if (!token) events.register({ username:id, displayName:id, password:'local-test' });
        events.join({ token:token || inbox.authResult.token });
        assert.ok(inbox.joined.account);
        return { events, inbox };
    }
    const a = join('an'), b = join('binh');
    join('second', a.inbox.authResult.token);
    room.add({ id:'testtrack01', title:'Local test' },'an','an');
    await a.events.planetAction({action:'pair',id:'binh'});
    await b.events.planetAction({action:'pair',id:'an'});
    assert.equal(a.inbox.garden.planet.partner,'binh');
    function tick(n) { for(let i=0;i<n;i++) { time+=15000;server.tick(); } }
    tick(2);
    await b.events.pause({ turn:room.turn, time:30 });
    tick(6);
    await a.events.play({ turn:room.turn, time:30 });
    tick(2);
    assert.equal(a.inbox.planetState.energy,1);
    await a.events.checkIn();
    await b.events.checkIn();
    await a.events.diarySave({note:'A'});
    await b.events.diarySave({note:'B'});
    assert.equal(a.inbox.garden.planet.rewards.pending,20);
    await a.events.gameCreate({type:'ttt'});
    await b.events.gameJoin();
    for (const [id,cell] of [[a,0],[b,3],[a,1],[b,4],[a,2]]) await id.events.gameMove(cell);
    assert.equal(b.inbox.planetState.rewards.pending,30);
    await Promise.all([a.events.planetAction({action:'task'}),b.events.planetAction({action:'task'})]);
    assert.equal(a.inbox.garden.wallet.coins,30);
    assert.equal(b.inbox.garden.wallet.coins,30);
    await b.events.planetAction({action:'fund',id:'lux',amount:20,before:0,remaining:300});
    assert.equal(a.inbox.garden.planet.rewards.funds[0].theirs,20);
    assert.equal(b.inbox.garden.wallet.coins,10);
    b.events.disconnect();
    tick(5);
    await a.events.gardenGet();
    assert.equal(a.inbox.garden.planet.seconds,60);
    assert.equal(saved.planets[0].ms,60000);
});

test('admin unpair: admin only, exact pair, refunds, archive and re-pair', async () => {
    const { attachHandlers } = require('../handlers');
    const { Room } = require('../room');
    const { createGarden } = require('../garden');
    let connect, saved;
    const sockets = new Map();
    const io = {
        on(event, fn) { if (event === 'connection') connect = fn; },
        to(id) { return { emit(event, data) {
            for (const [sid,s] of sockets) if (id === sid || id === 'room') s.emit(event, data);
        } }; }
    };
    const now = () => start;
    attachHandlers({ io, room:Object.assign(new Room(now), { mode: 'couple' }), now, adminPassword:'local-admin', saveGarden: g => { saved = structuredClone(g); },
        savedGarden: { wallets:{ an:{coins:5,food:0,treats:0} }, planets:[
            { pair:['test','an'], ms:180000, built:['lux'], trip:null, flowers:[null,null], gifts:[null,null], funds:{ lux:[100,200], fountain:[7,20] } },
            { pair:['x','y'], ms:0, built:[], trip:null, flowers:[null,null], gifts:[null,null] }] } });
    function join(id, extra = {}) {
        const events = {}, inbox = {};
        const s = { id, join() {}, to: io.to, on(k, fn) { events[k] = fn; }, emit(k,v) { inbox[k] = v; } };
        sockets.set(id,s);
        connect(s);
        events.register({ username:id, displayName:id, password:'local-test' });
        events.join({ token:inbox.authResult.token, ...extra });
        assert.ok(inbox.joined.account);
        return { events, inbox };
    }
    const an = join('an'), other = join('test');
    await an.events.adminUnpair({ pair:['test','an'] });
    assert.equal(saved,undefined);
    assert.equal(an.inbox.adminState,undefined);
    const boss = join('boss', { adminPassword:'local-admin' });
    assert.equal(boss.inbox.adminState.pairs.length,2);
    for (const pair of [undefined, 'test', ['test'], ['test','x']]) await boss.events.adminUnpair({ pair });
    assert.equal(saved,undefined);
    await boss.events.adminUnpair({ pair:['test','an'] });
    assert.deepEqual(saved.planets.map(w => w.pair),[['x','y']]);
    assert.equal(saved.wallets.an.coins,25);
    assert.equal(saved.wallets.test.coins,7);
    assert.equal(saved.planetArchive[0].ms,180000);
    assert.equal(createGarden(saved).planetArchive.length,1);
    assert.ok(an.inbox.planetState.candidates);
    assert.equal(boss.inbox.adminState.pairs.length,1);
    await an.events.planetAction({ action:'pair', id:'boss' });
    await boss.events.planetAction({ action:'pair', id:'an' });
    assert.equal(an.inbox.garden.planet.partner,'boss');
    assert.equal(boss.inbox.adminState.pairs.length,2);
});

test('same-day re-pair cannot duplicate claims and outstanding rewards reach both wallets',()=>{
    const g=createGarden(), users=new Map([['a',{account:'an'}],['b',{account:'binh'}]]);
    const p=createPlanets(g,x=>x);
    const link=(first,second,time)=>{
        p.act(users.get(first).account,{action:'pair',id:second},time,users);
        p.act(users.get(second).account,{action:'pair',id:first},time,users);
        p.sync(time,new Set(),false);
    };
    const claim=time=>p.act('an',{action:'task'},time,users);
    for(const name of ['an','binh']) checkIn(g,name,start);
    link('a','b',start);
    assert.ok(claim(start).both);
    assert.equal(g.wallets.an.coins,10);
    g.planets[0].credit=3;
    g.planets[0].day.pending=7;
    g.planets[0].day.trips=3;
    g.planets[0].day.chest={name:'QA',coins:5};
    p.unpair(['an','binh'],start);
    link('b','a',start);
    assert.ok(claim(start).error);
    assert.equal(g.planets[0].day.trips,3);
    assert.equal(g.planets[0].day.chest.coins,5);
    for(const name of ['an','binh']) assert.equal(g.wallets[name].coins,20);
    const tomorrow=start+86400000;
    for(const name of ['an','binh']) checkIn(g,name,tomorrow);
    assert.ok(claim(tomorrow).both);
    assert.equal(g.wallets.an.coins,30);
});
