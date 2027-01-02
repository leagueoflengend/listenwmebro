const test = require('node:test');
const assert = require('node:assert/strict');
const { Room } = require('../room');
const { attachHandlers } = require('../handlers');

function fixture(options={}) {
    const room = new Room(), clients = new Map();
    let connect, saved = [];
    function broadcast(target, exclude) {
        return { emit(event, data, info) {
            for (const [id, s] of clients)
                if (id !== exclude && (id === target || (target === 'room' && s.inRoom))) s.emit(event, data, info);
        } };
    }
    const io = { on(k, f) { if (k === 'connection') connect = f; }, to: broadcast };
    const server=attachHandlers({ room, io, ...options, adminPassword:'local-admin',
        updateMessage:(m, offset) => {
            assert.equal(saved.at(offset).id, m.id);
            saved[saved.length + offset] = structuredClone(m);
        },
        saveMessage:m => saved.push(structuredClone(m)), replaceMessages:ms => { saved = structuredClone(ms); } });
    function user(id, admin = false, existing, waiting = false) {
        const events = {}, inbox = {};
        const s = { id, on(k,f) { events[k]=f; }, join(){ this.inRoom=true; }, to: k=>broadcast(k,id),
            emit(k,v,info){ inbox[k]=structuredClone(v); if (k === 'notice') inbox.noticeInfo = info; } };
        clients.set(id,s);
        connect(s);
        if (!existing) events.register({ username:id, password:'local-pass' });
        const token = existing?.token || inbox.authResult.token;
        events.join({ token, clientId:id, adminPassword:admin?'local-admin':'' });
        if (!waiting) assert.equal(inbox.joined.account.username,existing?.inbox.joined.account.username || id);
        return { events, inbox, token };
    }
    const a=user('alice',true), b=user('bob');
    return {room,a,b,user,server,saved:()=>saved};
}

test('duplicate account tabs keep one presence, one arrival and one departure', async()=>{
    let finish;
    const {a,b,user}=fixture({scheduleLeave(fn, ms) { assert.equal(ms,8000); finish=fn; return {}; }});
    assert.equal(a.inbox.notice, 'bob vừa vào phòng');
    assert.equal(a.inbox.noticeInfo.kind, 'join');
    assert.ok(Number.isFinite(a.inbox.noticeInfo.at));
    assert.equal(b.inbox.noticeInfo, undefined);
    const previous = b.inbox.notice;
    const second = user('another-tab',false,a);
    assert.equal(b.inbox.users.length,2);
    assert.equal(b.inbox.users[0].isAdmin,true);
    assert.equal(a.inbox.adminState.users.length,3);
    assert.equal(b.inbox.notice,previous);
    second.events.disconnect();
    assert.equal(b.inbox.users.length,2);
    assert.equal(b.inbox.notice,previous);
    a.events.disconnect();
    assert.equal(b.inbox.users.length,1);
    assert.equal(b.inbox.notice,previous);
    assert.equal(b.inbox.roomActivity.people[0].state,'reconnecting');
    finish();
    assert.equal(b.inbox.roomActivity.people.length,1);
    assert.equal(b.inbox.notice, 'alice đã rời phòng');
    assert.equal(b.inbox.noticeInfo.kind, 'leave');
    assert.ok(Number.isFinite(b.inbox.noticeInfo.at));
});

test('admin roster follows registrations and renames; failed promotion keeps room session', async()=>{
    const {a,b}=fixture();
    assert.deepEqual(a.inbox.adminAccounts.map(u=>u.username),['alice','bob']);
    assert.equal(b.inbox.adminAccounts,undefined);
    await a.events.adminRename({username:'bob',displayName:'Bo'});
    assert.equal(a.inbox.adminAccounts[1].displayName,'Bo');
    b.events.join({token:b.token,adminPassword:'wrong'});
    assert.ok(b.inbox.adminJoinError);
    assert.equal(b.inbox.joinError,undefined);
    await b.events.chat('still here');
    assert.equal(a.inbox.chat.message,'still here');
});

test('queue, favorite, pause, resume, reorder, stale skip and end timer', async()=>{
    const {room,a,b}=fixture();
    await b.events.search('demo');
    assert.equal(b.inbox.searchResults.error,'NoKey');
    await a.events.loop(false);
    for(const id of ['aaaaaaaaaaa','bbbbbbbbbbb','ccccccccccc']) await a.events.add({id,note:'hello'});
    assert.equal(room.queue.length,2);
    assert.equal(b.inbox.playback.current.note,'hello');
    const turn=room.turn;
    await a.events.pause({turn,time:4});
    assert.equal(b.inbox.playback.playing,false);
    await b.events.play({turn,time:5});
    assert.equal(a.inbox.playback.playing,true);
    await b.events.toggleFavorite();
    assert.equal(a.inbox.favorites[0].id,room.current.id);
    await a.events.toggleFavorite();
    assert.equal(b.inbox.favorites.length,0);
    await b.events.move({uid:room.queue[1].uid,to:0});
    await a.events.skip({turn});
    await b.events.skip({turn});
    assert.equal(room.current.id,'ccccccccccc');
    await a.events.sleepTimer({mode:'end'});
    await b.events.ended({turn:room.turn});
    assert.equal(room.current.id,'bbbbbbbbbbb');
    assert.equal(room.playing,false);
    assert.equal(b.inbox.sleepTimer.mode,'off');
});

test('room lock applies to the shared sleep timer', async()=>{
    const {a,b}=fixture();
    await a.events.adminLock(true);
    await b.events.sleepTimer({mode:'end'});
    assert.equal(a.inbox.sleepTimer.mode,'off');
    await a.events.sleepTimer({mode:'end'});
    await b.events.sleepTimer({mode:'off'});
    assert.equal(a.inbox.sleepTimer.mode,'end');
});

test('chat likes survive a fresh history load, replies and pin deletion sync', async()=>{
    const {a,b,saved}=fixture();
    await a.events.chat('hello');
    const id=b.inbox.chat.id;
    await b.events.likeMessage(id);
    assert.equal(a.inbox.messageLiked.likeCount,1);
    assert.equal(saved()[0].likes.length,1);
    await a.events.pinMessage(id);
    assert.equal(b.inbox.pinnedMessage.id,id);
    await b.events.chat({text:'hi',replyTo:{id}});
    assert.equal(a.inbox.chat.replyTo.id,id);
    await a.events.deleteMessage(id);
    assert.equal(b.inbox.pinnedMessage,null);
    assert.equal(b.inbox.messageDeleted,id);
    assert.equal(saved().length,1);
});

test('admin gift goes to selected wallet, adoption and plant are shared, care and watering sync',async()=>{
    const {a,b}=fixture();
    await a.events.adminGive({to:'bob',coins:400});
    assert.equal(b.inbox.garden.wallet.coins,400);
    assert.equal(a.inbox.garden.wallet.coins,0);
    await b.events.shopBuy({item:'cat', name:'Miu'});
    const id=b.inbox.shopBought.pet;
    assert.equal(a.inbox.garden.pets[0].name,'Miu');
    assert.equal(b.inbox.garden.wallet.coins,300);
    await a.events.petCare({id,action:'play'});
    assert.equal(a.inbox.petCared.id,id);
    await b.events.shopBuy({item:'seed-daisy'});
    const flower=b.inbox.shopBought.flower;
    assert.ok(flower);
    assert.equal(a.inbox.garden.flowers[0].id,flower);
    await a.events.flowerWater({id:flower});
    assert.equal(a.inbox.flowerWatered.id,flower);
    assert.deepEqual(a.inbox.garden.flowers.map(f=>f.id),b.inbox.garden.flowers.map(f=>f.id));
});

test('diary, reaction, recap and check-in across two accounts', async()=>{
    const {a,b}=fixture();
    await a.events.adminRoomMode({mode:'couple'});
    await b.events.checkIn();
    assert.equal(b.inbox.garden.checkedIn,true);
    const date=b.inbox.garden.date;
    await b.events.diarySave({date,note:'today'});
    const entry=a.inbox.garden.diary[0];
    assert.equal(entry.note,'today');
    await a.events.diaryReact({date,at:entry.at,type:'love'});
    assert.ok(JSON.stringify(b.inbox.garden.diary[0]).includes('love'));
    await b.events.recapGet({});
    assert.equal(String(b.inbox.recap.year),date.slice(0,4));
});

test('stubbed search, GIF, and playlist import skip unavailable entries',async()=>{
    const videoId='abcdefghijk';
    const stub=items=>({list:async()=>({data:{items}})});
    const {a,b,room}=fixture({hasKey:true,gifSearch:async q=>[q],youtube:{
        search:stub([{id:{videoId},snippet:{title:'A &amp; B'}}]),
        playlistItems:stub(['Private video','Deleted video','Demo'].map(title=>({snippet:{resourceId:{videoId},title}})))
    }});
    await a.events.search('demo');
    assert.equal(a.inbox.searchResults.items[0].title,'A & B');
    await b.events.gifSearch('cat');
    assert.deepEqual(b.inbox.gifResults.items,['cat']);
    await a.events.add('https://www.youtube.com/playlist?list=PLabcdefghijklmnopqrstuvwx');
    assert.equal(room.current.title,'Demo');
    assert.equal(room.queue.length,0);
});

test('store queues the right chat id and a snapshot of likes for the guarded write',async()=>{
    const calls=[];
    const store=require('../store').createStore({url:'mock',size:10,fetchImpl:async(_,opts)=>{
        calls.push(JSON.parse(opts.body));
        return {ok:true,json:async()=>({result:1})};
    }});
    const msg={id:'item',likes:[{name:'QA'}]};
    const first=store.updateMessage(msg,-2);
    msg.likes=[];
    await Promise.all([first,store.updateMessage(msg,-2)]);
    assert.deepEqual(calls.map(c=>[c[0],c[4],c[5],JSON.parse(c[6]).likes.length]),
        [['EVAL',-2,'item',1],['EVAL',-2,'item',0]]);
});

test('refresh preserves the session and log, visibility follows all tabs', async () => {
    let time = 100000, finish, log;
    const {a,b,user} = fixture({now:()=>time, savePresence:rows=>log=rows,
        scheduleLeave(fn) { finish=fn; return {}; }});
    await a.events.roomAway(true);
    assert.equal(b.inbox.roomActivity.people[0].state,'away');
    a.events.disconnect();
    time += 3000;
    const back = user('reloaded',false,a);
    finish();
    assert.equal(b.inbox.notice,undefined);
    assert.equal(b.inbox.roomActivity.people[0].since,100000);
    assert.equal(b.inbox.roomActivity.people[0].state,'online');
    assert.deepEqual(back.inbox.roomActivityLog,log);
    assert.equal(log.length,2);
    const tab = user('tab',false,a);
    await tab.events.roomAway(true);
    assert.equal(b.inbox.roomActivity.people[0].state,'online');
    await back.events.roomAway(true);
    assert.equal(b.inbox.roomActivity.people[0].state,'away');
});

test('only a paired offline partner gets an invitation, rate limited across tabs', async () => {
    let finish, time=100000;
    const sent=[];
    const {a,b,user}=fixture({now:()=>time, scheduleLeave(fn){finish=fn;return {};},
        push:{accounts:()=>['alice','bob'],send:async (...args)=>{sent.push(args);return [true];}}});
    await a.events.adminRoomMode({mode:'couple'});
    await a.events.invitePartner();
    assert.match(a.inbox.inviteResult,/Ghép đôi/);
    await a.events.planetAction({action:'pair',id:'bob'});
    await b.events.planetAction({action:'pair',id:'alice'});
    await a.events.invitePartner();
    assert.match(a.inbox.inviteResult,/trong phòng/);
    b.events.disconnect();
    await a.events.invitePartner();
    assert.equal(sent.length,0);
    time+=8000;
    finish();
    await a.events.invitePartner({to:'alice'});
    assert.equal(sent[0][0],'bob');
    assert.equal(sent[0][2],300);
    assert.match(a.inbox.inviteResult,/Đã gửi/);
    const tab=user('other',false,a);
    await tab.events.invitePartner();
    assert.equal(sent.length,1);
    time+=300000;
    await tab.events.invitePartner();
    assert.equal(sent.length,2);
});

test('room log restores at most 50 public events', () => {
    const savedPresence=Array.from({length:50},(_,at)=>({name:'An',kind:'leave',at}));
    const {b}=fixture({savedPresence});
    const rows=b.inbox.roomActivityLog;
    assert.equal(rows.length,50);
    assert.equal(rows[0].at,2);
    assert.deepEqual(Object.keys(rows.at(-1)).sort(),['at','kind','name']);
});

test('only admin changes the shared scene, lighting and effects; rejoin and restore keep them', async () => {
    let saved;
    const {a,b,user,room}=fixture({saveRoom:state=>saved=structuredClone(state)});
    const initial = b.inbox.roomTheme;
    assert.deepEqual(initial,{choice:'default', key:'default',light:false,effect:'off'});
    for (const change of [{choice:'tet'},{light:true},{effect:'rain'}]) {
        await b.events.adminTheme(change);
        assert.match(b.inbox.problem,/Admin/);
        assert.deepEqual(room.theme,initial);
    }
    for (const change of [{choice:'invalid'},{light:'false'},{effect:'invalid'}]) await a.events.adminTheme(change);
    assert.deepEqual(room.theme,initial);
    await a.events.adminTheme({choice:'tet'});
    await a.events.adminTheme({light:true});
    await a.events.adminTheme({effect:'stars'});
    const expected = {choice:'tet',key:'tet',light:true,effect:'stars'};
    assert.deepEqual(b.inbox.roomTheme,expected);
    assert.deepEqual(a.inbox.roomTheme,expected);
    assert.deepEqual(user('late').inbox.roomTheme,expected);
    b.events.join({token:b.token,clientId:'bob'});
    assert.deepEqual(b.inbox.roomTheme,expected);
    const restored = new Room();
    restored.restore(saved);
    assert.deepEqual(restored.theme,expected);
    restored.restore({...saved, theme:undefined});
    assert.deepEqual(restored.theme,initial);
});

test('auto uses admin mood only and sends the resolved scene to everyone', async () => {
    const {a,b,user}=fixture();
    await a.events.status('🎧 Đang chill');
    await a.events.adminTheme({choice:'auto'});
    assert.equal(b.inbox.roomTheme.key,'stars');
    await b.events.status('💻 Đang làm việc');
    assert.equal(a.inbox.roomTheme.key,'stars');
    await a.events.status('😴 Buồn ngủ');
    assert.deepEqual(b.inbox.roomTheme,{choice:'auto',key:'snow',light:false,effect:'snow'});
    assert.deepEqual(user('later').inbox.roomTheme,b.inbox.roomTheme);
    await a.events.status('khác');
    assert.equal(b.inbox.roomTheme.key,'default');
});

test('manual fireworks broadcast one validated position and seed to the room, with a burst limit', async () => {
    const {a,b,user}=fixture();
    for (const x of [-1,1.1,NaN,Infinity,'0.5',null,{x:.4}]) await b.events.yardFirework(x);
    assert.equal(a.inbox.yardFirework,undefined);
    await b.events.yardFirework(.72);
    const shot=a.inbox.yardFirework;
    assert.equal(shot.x,.72);
    assert.deepEqual(shot,b.inbox.yardFirework);
    assert.ok(Number.isInteger(shot.seed) && shot.seed>=0 && shot.seed<65536);
    assert.ok(Number.isFinite(shot.at));
    for(let i=0;i<7;i++) await b.events.yardFirework(0);
    await b.events.yardFirework(1);
    assert.equal(a.inbox.yardFirework.x,0);
    await a.events.yardFirework(1);
    assert.equal(b.inbox.yardFirework.x,1);
    assert.equal(user('late').inbox.yardFirework,undefined);
});

test('drawing guides go only to admin sockets, including after promotion', async () => {
    const {a,b,user}=fixture();
    assert.equal(a.inbox.adminDrawGuides.length,4);
    assert.equal(b.inbox.adminDrawGuides,undefined);
    const second=user('otherTab',false,a);
    assert.equal(second.inbox.adminDrawGuides,undefined);
    await a.events.adminPromote({sid:'bob',on:true});
    assert.deepEqual(b.inbox.adminDrawGuides,a.inbox.adminDrawGuides);
    await a.events.adminPromote({sid:'bob',on:false});
    assert.equal(b.inbox.adminRole,false);
    assert.equal(second.inbox.adminDrawGuides,undefined);
});

test('photo strokes require an admin on the shared board and are echoed without source metadata', async()=>{
    const {a,b}=fixture();
    await a.events.drawGet();
    await b.events.drawGet();
    const raw={auto:true,id:'photo_001',c:'#111111',w:2,p:[1,2,3,4]};
    await b.events.drawStart(raw);
    assert.equal(a.inbox.drawStroke,undefined);
    await a.events.drawStart(raw);
    assert.deepEqual(b.inbox.drawStroke,a.inbox.drawStroke);
    assert.equal(b.inbox.drawStroke.auto,undefined);
    assert.deepEqual(b.inbox.drawStroke.p,raw.p);
    await a.events.guessStart({rounds:2});
    await a.events.drawStart({...raw,id:'photo_002'});
    assert.equal(b.inbox.drawStroke.id,raw.id);
});

test('friends mode filters old pages and photos, only admin can share and restore history', async () => {
    let snapshot;
    const old = '2023-01-02';
    const savedGarden = { diary: { [old]: { alice: { note: 'old', photo: 'old-photo', at: 100 } } } };
    const {a,b,room,user} = fixture({savedGarden, loveSince:'2022-03-04', saveRoom:s=>snapshot=structuredClone(s)});
    assert.equal(room.mode,'friends');
    assert.equal(b.inbox.roomMode.loveSince,'');
    assert.equal(a.inbox.garden.diary[0].note,'old');
    assert.deepEqual(b.inbox.garden.diary,[]);
    assert.equal(b.inbox.garden.planet,null);
    assert.ok(!b.inbox.garden.shop.some(i=>i.wear==='hearts'));
    await b.events.recapGet({year:'2023'});
    assert.ok(!JSON.stringify(b.inbox.recap).includes('old-photo'));
    await b.events.adminRoomMode({mode:'couple'});
    await a.events.adminRoomMode({mode:'oops'});
    assert.equal(room.mode,'friends');
    await b.events.diarySave({mode:'friends',note:'Bob'});
    assert.equal(a.inbox.garden.calendar[a.inbox.garden.date]?.note,undefined);
    await a.events.diarySave({mode:'friends',note:'Alice'});
    assert.deepEqual(b.inbox.garden.diary.map(e=>e.note),['Bob']);
    await a.events.adminRoomMode({mode:'couple'});
    assert.equal(b.inbox.roomMode.loveSince,'2022-03-04');
    assert.deepEqual(b.inbox.garden.diary.map(e=>e.note).sort(),['Alice','Bob','old']);
    await b.events.recapGet({year:'2023'});
    assert.ok(JSON.stringify(b.inbox.recap).includes('old-photo'));
    const restored = new Room();
    restored.restore(snapshot);
    assert.equal(restored.mode,'couple');
    const c = user('carol');
    assert.equal(c.inbox.roomMode.mode,'couple');
    assert.equal(c.inbox.garden.diary.length,3);
    await a.events.adminRoomMode({mode:'friends'});
    await b.events.diarySave({mode:'couple',note:'stale'});
    assert.equal(snapshot.mode,'friends');
    assert.deepEqual(c.inbox.garden.diary,[]);
    assert.deepEqual(b.inbox.garden.diary.map(e=>e.note),['Bob']);
    assert.deepEqual(a.inbox.garden.diary.map(e=>e.note),['Alice','old']);
});

test('owner controls the gate and switches while a helper can admit but cannot promote or edit balances',async()=>{
    const {a,b,user}=fixture();
    await a.events.adminPromote({sid:'bob',on:true});
    const c=user('carol');
    await b.events.adminPromote({sid:'carol',on:true});
    assert.equal(c.inbox.adminRole,undefined);
    await b.events.adminKick({sid:'alice'});
    assert.equal(a.inbox.kicked,undefined);
    await b.events.adminGive({to:'bob',coins:200});
    await b.events.pro({action:'asset',kind:'coins',key:'bob',previous:0,value:200});
    assert.equal(b.inbox.garden.wallet.coins,0);
    assert.equal(b.inbox.proState.accounts,undefined);
    await a.events.pro({action:'options',key:'gate',value:true});
    const d=user('dan',false,null,true);
    assert.equal(d.inbox.joined,undefined);
    assert.equal(d.inbox.garden,undefined);
    assert.ok(d.inbox.waitingApproval);
    await c.events.pro({action:'admit',sid:'dan',ok:true});
    assert.equal(d.inbox.joined,undefined);
    await b.events.pro({action:'admit',sid:'dan',ok:true});
    assert.equal(d.inbox.joined.account.username,'dan');
    assert.equal(d.inbox.joined.owner,false);
    for(const [key,event] of [['diary','diarySave'],['chat','chat'],['game','gameCreate'],['draw','drawGet']]){
        await a.events.pro({action:'options',key,value:false});
        await c.events[event]({});
        assert.match(c.inbox.problem,/tắt/);
    }
    await a.events.pro({action:'undo',id:a.inbox.proState.log[0].id});
    assert.equal(b.inbox.roomOptions.draw,true);
});

test('admin purchase rollback checks conflicts and restores only affected assets',async()=>{
    const {a,b}=fixture();
    await a.events.adminGive({to:'bob',coins:400});
    await b.events.shopBuy({item:'cat',name:'Miu'});
    const purchase=a.inbox.proState.log[0];
    assert.equal(purchase.canUndo,true);
    const pet=a.inbox.proState.accounts.find(x=>x.key==='bob').pets[0];
    assert.equal(pet.name,'Miu');
    const extra={action:'asset',key:'bob',pet:pet.id};
    await a.events.pro({...extra,kind:'level',value:2});
    const level=a.inbox.proState.log[0];
    await a.events.pro({...extra,kind:'wear',item:'hat',add:true});
    const hat=a.inbox.proState.log[0];
    await a.events.pro({action:'undo',id:purchase.id});
    assert.match(a.inbox.problem,/đã đổi/);
    for(const id of [hat.id,level.id,purchase.id]) await a.events.pro({action:'undo',id});
    assert.equal(b.inbox.garden.pets.length,0);
    assert.equal(b.inbox.garden.wallet.coins,400);
    await a.events.pro({action:'asset',kind:'coins',key:'bob',previous:400,value:254});
    assert.equal(b.inbox.garden.wallet.coins,254);
    await a.events.pro({action:'asset',kind:'coins',key:'bob',previous:400,value:0});
    assert.equal(b.inbox.garden.wallet.coins,254);
});

test('backups swap board and garden separately without rolling back diaries',async()=>{
    let stored;
    const {a,b}=fixture({saveBackup:s=>stored=structuredClone(s)});
    const backup=type=>a.events.pro({action:'backup',type});
    const restore=type=>a.events.pro({action:'restore',type,id:stored[type].id,current:a.inbox.proState.current[type]});
    await a.events.adminGive({to:'bob',coins:254});
    await backup('assets');
    await b.events.diarySave({note:'new diary'});
    await a.events.adminGive({to:'bob',coins:100});
    await restore('assets');
    assert.equal(b.inbox.garden.wallet.coins,254);
    assert.equal(b.inbox.garden.diary[0].note,'new diary');
    assert.equal(stored.assets.data.diary,undefined);
    await restore('assets');
    assert.equal(b.inbox.garden.wallet.coins,354);
    await b.events.drawGet();
    const stroke={id:'manual_001',c:'#123456',w:2,p:[1,2,3,4]};
    await b.events.drawStart(stroke);
    await backup('board');
    await b.events.drawStart({...stroke,id:'manual_002'});
    await a.events.pro({action:'stroke',id:stroke.id});
    assert.equal(b.inbox.drawState.strokes[0].id,'manual_002');
    await a.events.pro({action:'undo',id:a.inbox.proState.log[0].id});
    assert.equal(b.inbox.drawState.strokes.length,2);
    await restore('board');
    assert.equal(b.inbox.drawState.strokes.length,1);
    assert.equal(b.inbox.drawState.strokes[0].id,stroke.id);
    await restore('board');
    assert.equal(b.inbox.drawState.strokes.length,2);
});

test('timed party, gift codes and boosts use server time and pay once across sessions',async()=>{
    let time=Date.now();
    const {a,b,user}=fixture({now:()=>time});
    const tab=user('bob2',false,b);
    await a.events.pro({action:'code',code:'music',amount:20,limit:2});
    await b.events.pro({action:'redeem',code:'music'});
    await tab.events.pro({action:'redeem',code:'music'});
    assert.equal(b.inbox.garden.wallet.coins,20);
    await a.events.pro({action:'show',kind:'party',amount:10,delay:5,effect:'fireworks'});
    const {id}=b.inbox.roomOptions.live;
    assert.equal(a.inbox.roomOptions.live.id,id);
    await b.events.pro({action:'claim',id});
    assert.equal(b.inbox.garden.wallet.coins,20);
    time+=6000;
    await b.events.pro({action:'claim',id});
    const coins=b.inbox.garden.wallet.coins;
    assert.ok(coins>20 && coins<=30);
    await tab.events.pro({action:'claim',id});
    assert.equal(b.inbox.garden.wallet.coins,coins);
    await a.events.pro({action:'options',key:'double',value:1});
    await b.events.checkIn();
    await a.events.adminRipen();
    await b.events.harvest();
    assert.equal(b.inbox.garden.wallet.coins,coins+50);
    time+=86400001;
    await a.events.pro({action:'claim',id});
    await a.events.pro({action:'redeem',code:'MUSIC'});
    assert.equal(a.inbox.garden.wallet.coins,0);
});

test('planet construction can be granted, revoked and refunded by rolling back a purchase',async()=>{
    const {a,b}=fixture();
    await a.events.adminRoomMode({mode:'couple'});
    await a.events.planetAction({action:'pair',id:'bob'});
    await b.events.planetAction({action:'pair',id:'alice'});
    const asset={action:'asset',kind:'building',item:'castle',key:'bob'};
    const built=()=>a.inbox.proState.accounts.find(x=>x.key==='bob').built;
    await a.events.pro({...asset,add:true});
    assert.ok(built().includes('castle'));
    await a.events.pro({...asset,add:false});
    assert.ok(!built().includes('castle'));
    await a.events.adminGive({to:'bob',coins:400});
    await b.events.planetAction({action:'fund',id:'lux',amount:300,before:0,remaining:300});
    assert.ok(built().includes('lux'));
    assert.equal(b.inbox.garden.wallet.coins,100);
    await a.events.pro({action:'undo',id:a.inbox.proState.log[0].id});
    assert.equal(b.inbox.garden.wallet.coins,400);
    assert.ok(!built().includes('lux'));
});

test('restore a cleared queue and keep room options across restart',async()=>{
    let savedPro;
    const {room,a}=fixture({savePro:s=>savedPro=structuredClone(s)});
    for(const id of ['aaaaaaaaaaa','bbbbbbbbbbb']) await a.events.add({id});
    await a.events.adminClearQueue();
    assert.equal(room.queue.length,0);
    await a.events.pro({action:'undo',id:a.inbox.proState.log[0].id});
    assert.equal(room.queue[0].id,'bbbbbbbbbbb');
    await a.events.pro({action:'options',key:'style',title:'Coffee',accent:'#aaaabb',background:''});
    await a.events.pro({action:'options',key:'chat',value:false});
    const {a:next,b}=fixture({savedPro});
    assert.equal(b.inbox.roomOptions.title,'Coffee');
    assert.equal(b.inbox.roomOptions.chat,false);
    await next.events.pro({action:'undo',id:next.inbox.proState.log[0].id});
    assert.equal(b.inbox.roomOptions.chat,true);
    assert.equal(b.inbox.proState,undefined);
});

test('Studio verifies roles and syncs sky, profile, effects and wallet charts',async()=>{
    let time=Date.now();
    const {a,b,user,server}=fixture({now:()=>time});
    const scene={action:'scene',weather:'snow',sky:'day'};
    await b.events.worldCommand(scene);
    assert.equal(a.inbox.world.weather,'clear');
    await a.events.worldCommand(scene);
    assert.equal(b.inbox.world.weather,'snow');
    await a.events.worldCommand({action:'effect',kind:'duck',duration:30,count:50});
    const c=user('cara');
    assert.equal(c.inbox.world.effect.count,50);
    await a.events.adminPromote({sid:'cara',on:true});
    await c.events.worldCommand({action:'switch',key:'pet',on:true});
    assert.equal(a.inbox.world.pet,false);
    await a.events.worldCommand({action:'profile',key:'bob',badge:'🏆',title:'DJ',color:'#cccccc',rare:'🔮'});
    await b.events.chat({text:'Hi'});
    assert.equal(a.inbox.chat.profile.title,'DJ');
    await a.events.adminGive({to:'bob',coins:400});
    await b.events.shopBuy({item:'cat',name:'Miu'});
    time+=31000;server.worldTick();
    assert.equal(c.inbox.worldStats.ledger,undefined);
    assert.equal(b.inbox.worldStats,undefined);
    assert.equal(a.inbox.worldStats.ledger.bob[0].income,400);
    assert.equal(a.inbox.worldStats.ledger.bob[0].spent,400-b.inbox.garden.wallet.coins);
    assert.equal(user('dave').inbox.world.effect,null);
});

test('freeze and growth settings affect garden actions, quests pay once per account per day',async()=>{
    let time=Date.now(),saved;
    const {a,b,user}=fixture({now:()=>time,saveGarden:g=>saved=structuredClone(g)});
    const tab=user('bob2',false,b);
    const toggle=(key,on)=>a.events.worldCommand({action:'switch',key,on});
    await a.events.worldCommand({action:'task',kind:'checkIn',coins:15,goal:1});
    await toggle('plant',true);
    await toggle('frozen',true);
    await b.events.checkIn();
    assert.equal(b.inbox.garden.checkedIn,false);
    await toggle('frozen',false);
    await b.events.checkIn(); await tab.events.checkIn();
    assert.equal(saved.growth,10);
    assert.equal(tab.inbox.garden.wallet.coins,15);
    time+=86400000;
    await b.events.checkIn();
    assert.equal(b.inbox.garden.wallet.coins,30);
    await a.events.adminGive({to:'bob',coins:400});
    await b.events.shopBuy({item:'cat',name:'Miu'});
    const id=saved.pets[0].id;
    await toggle('pet',true);
    await b.events.petCare({id,action:'play'});
    assert.equal(saved.pets[0].xp,25);
    const previous=b.inbox.garden.pets[0].playIn;
    await toggle('frozen',true);
    time+=3600000;
    await toggle('frozen',false);
    assert.equal(b.inbox.garden.pets[0].playIn,previous);
});

test('scheduled events run once and expired events are skipped',async()=>{
    let time=Date.now(),saved;
    const {a,b,server}=fixture({now:()=>time,saveGarden:g=>saved=structuredClone(g)});
    const schedule=()=>a.events.worldCommand({action:'schedule',kind:'party',amount:20,at:time+5000});
    await schedule();
    assert.equal(saved.world.jobs.length,1);
    server.worldTick();
    assert.equal(b.inbox.roomOptions.live,null);
    time+=5001;
    server.worldTick();
    const first=b.inbox.roomOptions.live;
    assert.equal(first.kind,'party');
    assert.equal(saved.world.jobs.length,0);
    await schedule();
    time+=360000;
    server.worldTick();
    assert.equal(saved.world.jobs.length,0);
    assert.equal(b.inbox.roomOptions.live.id,first.id);
});

test('each backup category retains three distinct points and allows picking an older one',async()=>{
    const {a,b}=fixture();
    const ids=[];
    for(let i=1;i<=4;i++){
        await a.events.adminGive({to:'bob',coins:1});
        await a.events.pro({action:'backup',type:'assets'});
        ids.push(a.inbox.proState.backups.assets.id);
    }
    const {backups,current}=a.inbox.proState;
    assert.deepEqual(backups.assets.previous.map(p=>p.id),[ids[2],ids[1]]);
    await a.events.pro({action:'restore',type:'assets',id:ids[1],current:current.assets});
    assert.equal(b.inbox.garden.wallet.coins,2);
});

test('listening missions credit minutes once per account and survive a restart',async()=>{
    let time=Date.now(),savedGarden;
    const {a,b,user,server}=fixture({now:()=>time,saveGarden:g=>savedGarden=structuredClone(g)});
    user('bob2',false,b);
    await a.events.worldCommand({action:'task',kind:'listen',goal:1,coins:12});
    await a.events.add({id:'aaaaaaaaaaa'});
    for(let i=0;i<4;i++){time+=15000;server.tick();}
    assert.equal(b.inbox.garden.wallet.coins,12);
    const resumed=fixture({now:()=>time,savedGarden});
    assert.equal(resumed.b.inbox.quests.tasks[0].value,1);
    assert.equal(resumed.b.inbox.garden.wallet.coins,12);
});
