const test = require('node:test');
const assert = require('node:assert');
const { Room } = require('../room');
const { attachHandlers, decodeEntities } = require('../handlers');
const { parseVideoId, parsePlaylistId } = require('../public/youtube-id');
const { parseGifUrl, createGiphySearch } = require('../gifs');
const { createStore } = require('../store');

const song = n => ({ id: `video00000${n}`, title: `Bài ${n}` });
const ids = room => [room.current, ...room.queue].map(v => v.title);

function roomWith(count) {
    const room = new Room();
    for (let i = 1; i <= count; i++) room.add(song(i), 'An');
    return room;
}

test('bài đầu tự phát, bài sau chỉ xếp hàng', () => {
    assert.deepStrictEqual(ids(roomWith(3)), ['Bài 1', 'Bài 2', 'Bài 3']);
});

test('nhiều máy cùng báo hết bài chỉ chuyển một bài', () => {
    const room = roomWith(3);
    const turn = room.turn;
    assert.strictEqual(room.next(turn), true);
    assert.strictEqual(room.next(turn), false);
    assert.strictEqual(room.next(turn), false);
    assert.strictEqual(room.current.title, 'Bài 2');
});

test('lặp: bài phát xong xuống cuối, hết vòng vẫn phát tiếp', () => {
    const room = roomWith(3);
    room.next(room.turn);
    assert.deepStrictEqual(ids(room), ['Bài 2', 'Bài 3', 'Bài 1']);
    for (let i = 0; i < 20; i++) room.next(room.turn);
    assert.strictEqual(room.queue.length, 2);
    assert.strictEqual(room.playing, true);
});

test('lặp với một bài: phát lại bằng lượt mới', () => {
    const room = roomWith(1);
    const turn = room.turn;
    room.next(turn);
    assert.strictEqual(room.current.title, 'Bài 1');
    assert.strictEqual(room.turn, turn + 1);
});

test('tắt lặp: hết danh sách thì dừng', () => {
    const room = roomWith(1);
    room.setLoop(false);
    room.next(room.turn);
    assert.strictEqual(room.current, null);
    assert.strictEqual(room.playing, false);
});

test('xoá bài đang phát thì không quay lại vòng lặp', () => {
    const room = roomWith(2);
    room.dropCurrent(room.turn);
    assert.deepStrictEqual(ids(room), ['Bài 2']);
});

test('di chuyển, xoá, trộn hàng đợi', () => {
    const room = roomWith(4);
    room.move(room.queue[2].uid, 0);
    assert.deepStrictEqual(room.queue.map(v => v.title), ['Bài 4', 'Bài 2', 'Bài 3']);
    room.remove(room.queue[1].uid);
    assert.deepStrictEqual(room.queue.map(v => v.title), ['Bài 4', 'Bài 3']);
    room.shuffle(() => 0);
    assert.deepStrictEqual(room.queue.map(v => v.title).sort(), ['Bài 3', 'Bài 4']);
    assert.strictEqual(room.move(999, 0), false);
    assert.strictEqual(room.move(room.queue[0].uid, 'x'), false);
});

test('thời gian phát chạy khi đang phát, đứng yên khi dừng', () => {
    let now = 0;
    const room = new Room(() => now);
    room.add(song(1), 'An');
    now = 5000;
    assert.strictEqual(room.position(), 5);
    room.setPlayback(room.turn, false, 7);
    now = 60000;
    assert.strictEqual(room.position(), 7);
    assert.strictEqual(room.setPlayback(room.turn, true, NaN), false);
    assert.strictEqual(room.setPlayback(room.turn - 1, true, 1), false);
});

test('đọc được các kiểu link YouTube', () => {
    const id = 'dQw4w9WgXcQ';
    for (const url of [
        `https://youtu.be/${id}`,
        `https://youtu.be/${id}?si=abc`,
        `youtu.be/${id}`,
        `https://www.youtube.com/watch?v=${id}&list=xyz`,
        `https://m.youtube.com/watch?app=desktop&v=${id}`,
        `https://music.youtube.com/watch?v=${id}`,
        `https://www.youtube.com/shorts/${id}`,
        `https://www.youtube.com/live/${id}`
    ]) assert.strictEqual(parseVideoId(url), id, url);

    for (const bad of ['sơn tùng', `https://example.com/watch?v=${id}`, 'https://youtu.be/ngắn', null])
        assert.strictEqual(parseVideoId(bad), null);
});

test('giải mã tiêu đề', () => {
    assert.strictEqual(decodeEntities('Tom &amp; Jerry&#39;s &quot;a&quot;'), 'Tom & Jerry\'s "a"');
});

// socket.io giả để kiểm tra phần xử lý sự kiện
function fakeServer() {
    const log = [];
    let onConnection;
    const io = {
        on: (_, fn) => { onConnection = fn; },
        to: target => ({ emit: (event, data) => log.push({ target, event, data }) })
    };
    const connect = id => {
        const handlers = {};
        onConnection({
            id,
            join() {},
            on: (event, fn) => { handlers[event] = fn; },
            emit: (event, data) => log.push({ target: id, event, data }),
            to: io.to
        });
        return (event, data) => handlers[event](data);
    };
    return { io, log, connect };
}

test('chưa vào phòng thì không điều khiển được; dữ liệu lỗi không làm sập', async () => {
    const { io, log, connect } = fakeServer();
    const room = new Room();
    attachHandlers({ io, room, youtube: {}, hasKey: false });
    const send = connect('a');

    await send('add', 'dQw4w9WgXcQ');
    assert.strictEqual(room.current, null);

    send('join', null);
    for (const event of ['add', 'skip', 'ended', 'play', 'pause', 'move', 'remove', 'chat', 'search', 'loop'])
        await send(event, null);
    assert.strictEqual(room.current, null);

    await send('add', 'https://youtu.be/dQw4w9WgXcQ');
    assert.strictEqual(room.current.id, 'dQw4w9WgXcQ');
    assert.strictEqual(room.current.addedBy, 'Khách');

    await send('search', 'abc');
    assert.strictEqual(log.findLast(e => e.event === 'searchResults').data.error, 'NoKey');
});

test('tên trong chat do server quyết định và chống spam', async () => {
    const { io, log, connect } = fakeServer();
    attachHandlers({ io, room: new Room(), youtube: {}, hasKey: false });
    const send = connect('a');
    send('join', { name: 'An', clientId: 'an' });
    for (let i = 0; i < 8; i++) await send('chat', `tin ${i}`);
    const chats = log.filter(e => e.event === 'chat');
    assert.strictEqual(chats.length, 5);
    assert.strictEqual(chats[0].data.name, 'An');
});

test('avatar chỉ nhận thỏ hoặc ngựa, đổi được sau khi vào và hiện trong chat', async () => {
    const { io, log, connect } = fakeServer();
    attachHandlers({ io, room: new Room(), youtube: {}, hasKey: false });
    const an = connect('a');
    an('join', { name: 'An', clientId: 'an', avatar: '🐰' });
    const binh = connect('b');
    binh('join', { name: 'Bình', clientId: 'binh', avatar: '<img>' });
    assert.deepStrictEqual(last(log, 'users'), [{ name: 'An', avatar: '🐰' }, { name: 'Bình', avatar: '' }]);

    await binh('avatar', '🐴');
    assert.deepStrictEqual(last(log, 'users')[1], { name: 'Bình', avatar: '🐴' });
    await an('chat', 'chào');
    assert.strictEqual(last(log, 'chat').avatar, '🐰');
});

const last = (log, event, target) => log.findLast(e => e.event === event && (!target || e.target === target))?.data;

test('mật khẩu phòng: sai thì không vào, không điều khiển được', async () => {
    const { io, log, connect } = fakeServer();
    const room = new Room();
    attachHandlers({ io, room, youtube: {}, hasKey: false, password: 'bimat' });
    const send = connect('a');
    assert.strictEqual(last(log, 'config').needPassword, true);

    for (const bad of [null, { name: 'X' }, { name: 'X', password: 'sai' }, { name: 'X', password: ['bimat'] }])
        send('join', bad);
    await send('add', 'dQw4w9WgXcQ');
    assert.strictEqual(room.current, null);
    assert.strictEqual(last(log, 'joined'), undefined);
    assert.strictEqual(log.some(e => e.event === 'history'), false);

    send('join', { name: 'An', password: 'bimat' });
    await send('add', 'dQw4w9WgXcQ');
    assert.strictEqual(room.current.addedBy, 'An');
});

test('dò mật khẩu quá nhiều bị chặn', () => {
    const { io, log, connect } = fakeServer();
    attachHandlers({ io, room: new Room(), youtube: {}, hasKey: false, password: 'bimat' });
    const send = connect('a');
    for (let i = 0; i < 30; i++) send('join', { password: `sai${i}` });
    send('join', { password: 'bimat' });
    assert.match(last(log, 'joinError'), /quá nhiều/);
});

test('người vào sau thấy lịch sử, không lộ clientId của người khác', async () => {
    const { io, log, connect } = fakeServer();
    attachHandlers({ io, room: new Room(), youtube: {}, hasKey: false });
    const an = connect('a');
    an('join', { name: 'An', clientId: 'id-an' });
    await an('chat', 'chào');
    await an('chat', 'https://media.giphy.com/media/abc123/giphy.gif');

    const binh = connect('b');
    binh('join', { name: 'Bình', clientId: 'id-binh' });
    const history = last(log, 'history', 'b');
    assert.deepStrictEqual(history.map(m => [m.message, m.gif, m.mine]), [
        ['chào', undefined, false],
        [undefined, 'https://media.giphy.com/media/abc123/giphy.gif', false]
    ]);
    assert.strictEqual(JSON.stringify(history).includes('id-an'), false);

    an('join', { name: 'An', clientId: 'id-an' });
    assert.strictEqual(last(log, 'history', 'a')[0].mine, true);
});

// Redis giả: chỉ hiểu các lệnh store.js dùng
function fakeRedis() {
    const list = [];
    const values = {};
    const run = ([command, key, a]) => {
        if (command === 'SET') values[key] = a;
        if (command === 'GET') return { result: values[key] ?? null };
        if (command === 'RPUSH') list.push(a);
        if (command === 'LTRIM') list.splice(0, Math.max(0, list.length + a));
        return { result: command === 'LRANGE' ? list.slice(a) : 'OK' };
    };
    return async (url, { body }) => {
        const commands = JSON.parse(body);
        return { ok: true, json: async () => url.endsWith('/pipeline') ? commands.map(run) : run(commands) };
    };
}

test('khởi động lại server vẫn còn lịch sử chat, chỉ giữ số tin giới hạn', async () => {
    const fetchImpl = fakeRedis();
    const options = { url: 'https://redis.example/', token: 't', size: 2, fetchImpl };
    const store = createStore(options);
    let saving;
    const first = fakeServer();
    attachHandlers({ io: first.io, room: new Room(), youtube: {}, hasKey: false,
        saveMessage: entry => { saving = store.save(entry); } });
    const an = first.connect('a');
    an('join', { name: 'An', clientId: 'id-an' });
    for (const text of ['một', 'hai', 'ba']) await an('chat', text);
    await saving;

    const second = fakeServer();
    attachHandlers({ io: second.io, room: new Room(), youtube: {}, hasKey: false,
        savedMessages: await createStore(options).load() });
    second.connect('b')('join', { name: 'An', clientId: 'id-an' });
    assert.deepStrictEqual(last(second.log, 'history').map(m => [m.message, m.mine]),
        [['hai', true], ['ba', true]]);
});

test('khởi động lại server vẫn còn hàng đợi, bài đang phát tạm dừng đúng chỗ', async () => {
    const options = { url: 'https://redis.example', token: 't', size: 2, fetchImpl: fakeRedis() };
    const store = createStore(options);
    let saving;
    let now = 0;
    const before = new Room(() => now);
    const { io, connect } = fakeServer();
    attachHandlers({ io, room: before, youtube: {}, hasKey: false,
        saveRoom: snapshot => { saving = store.saveRoom(snapshot); } });
    const an = connect('a');
    an('join', { name: 'An' });
    await an('add', 'dQw4w9WgXcQ');
    await an('add', 'aaaaaaaaaaa');
    await an('loop', false);
    now = 9000;
    await an('pause', { turn: before.turn, time: 42 });
    await saving;

    const after = new Room();
    after.restore(await createStore(options).loadRoom());
    assert.deepStrictEqual(ids(after), ids(before));
    assert.deepStrictEqual([after.loop, after.playing, after.position()], [false, false, 42]);
    assert.strictEqual(after.next(before.turn), false);
    const added = after.add(song(3), 'An');
    assert.strictEqual(new Set([after.current, ...after.queue].map(v => v.uid)).size, 3, String(added.item.uid));
});

test('chưa có gì được lưu thì phòng bắt đầu trống', () => {
    const room = new Room();
    room.restore(null);
    assert.deepStrictEqual([room.current, room.queue, room.loop], [null, [], true]);
});

test('không đọc được hàng đợi thì không ghi đè lên bản đã lưu', async t => {
    t.mock.method(console, 'error', () => {});
    let calls = 0;
    const store = createStore({ url: 'https://redis.example', token: 't', size: 2,
        fetchImpl: async () => { calls++; throw new Error('mất mạng'); } });
    assert.strictEqual(await store.loadRoom(), null);
    await store.saveRoom(new Room().snapshot());
    assert.strictEqual(calls, 1);
});

test('Upstash lỗi thì server vẫn chạy', async t => {
    t.mock.method(console, 'error', () => {});
    const store = createStore({ url: 'https://redis.example', token: 't', size: 2,
        fetchImpl: async () => { throw new Error('mất mạng'); } });
    assert.deepStrictEqual(await store.load(), []);
    await store.save({ message: 'a' });
});

test('chỉ nhận cảm xúc trong danh sách và có giới hạn', async () => {
    const { io, log, connect } = fakeServer();
    attachHandlers({ io, room: new Room(), youtube: {}, hasKey: false });
    const send = connect('a');
    send('join', { name: 'An' });
    await send('react', '<script>');
    for (let i = 0; i < 20; i++) await send('react', '🔥');
    assert.strictEqual(log.filter(e => e.event === 'reaction').length, 8);
});

test('chỉ nhận GIF từ GIPHY và Tenor', () => {
    assert.strictEqual(parseGifUrl('https://giphy.com/gifs/cat-dance-abc123'),
        'https://media.giphy.com/media/abc123/giphy.gif');
    assert.ok(parseGifUrl('https://media1.giphy.com/media/abc/200w.gif?cid=1'));
    assert.ok(parseGifUrl('https://media.tenor.com/abc/cat.gif'));
    for (const bad of ['http://media.giphy.com/a.gif', 'https://evil.com/a.gif',
        'https://media.giphy.com.evil.com/a.gif', 'xem https://media.giphy.com/a.gif', 'javascript:alert(1)', null])
        assert.strictEqual(parseGifUrl(bad), null, String(bad));
});

test('tìm GIF lọc link lạ', async () => {
    const search = createGiphySearch('khoa-gia', async () => ({
        ok: true,
        json: async () => ({ data: [
            { images: { fixed_width: { url: 'https://media2.giphy.com/media/a/200w.gif' } } },
            { images: { fixed_width: { url: 'https://evil.com/a.gif' } } },
            {}
        ] })
    }));
    assert.deepStrictEqual(await search('mèo'), ['https://media2.giphy.com/media/a/200w.gif']);
});

test('tìm cùng một từ khoá chỉ gọi YouTube một lần, lỗi thì không lưu', async () => {
    const { io, log, connect } = fakeServer();
    let calls = 0;
    let fail = true;
    const youtube = { search: { list: async () => {
        calls++;
        if (fail) throw new Error('mạng lỗi');
        return { data: { items: [{ id: { videoId: 'dQw4w9WgXcQ' }, snippet: { title: 'A &amp; B' } }] } };
    } } };
    attachHandlers({ io, room: new Room(), youtube, hasKey: true });
    const send = connect('a');
    send('join', { name: 'An' });

    await send('search', 'Sơn Tùng');
    assert.strictEqual(last(log, 'searchResults').error, 'SearchFailed');
    fail = false;
    await Promise.all([send('search', 'Sơn Tùng'), send('search', 'sơn   tùng')]);
    await send('search', 'SƠN TÙNG');
    assert.strictEqual(calls, 2);
    assert.strictEqual(last(log, 'searchResults').items[0].title, 'A & B');
});

test('lời nhắn kèm bài và lịch sử vừa nghe', async () => {
    const { io, log, connect } = fakeServer();
    const room = new Room();
    attachHandlers({ io, room, hasKey: false });
    const send = connect('a');
    send('join', { name: 'An' });

    await send('add', { id: 'dQw4w9WgXcQ', note: 'Tặng em bài này' });
    await send('add', { id: '9bZkp7q19f0', note: 'Nghe cho vui' });
    assert.strictEqual(room.current.note, 'Tặng em bài này');
    assert.strictEqual(room.queue[0].note, 'Nghe cho vui');

    send('skip', { turn: room.turn });
    assert.strictEqual(last(log, 'recent')[0].id, 'dQw4w9WgXcQ');
});

test('lưu và bỏ bài yêu thích', () => {
    const { io, log, connect } = fakeServer();
    let saved = [];
    attachHandlers({ io, room: new Room(), hasKey: false, saveFavorites: list => { saved = list; } });
    const send = connect('a');
    send('join', { name: 'An' });

    send('toggleFavorite', { id: 'dQw4w9WgXcQ', title: 'Bài hát hay' });
    assert.strictEqual(saved.length, 1);
    assert.strictEqual(last(log, 'favorites')[0].id, 'dQw4w9WgXcQ');

    send('toggleFavorite', { id: 'dQw4w9WgXcQ', title: 'Bài hát hay' });
    assert.strictEqual(saved.length, 0);
});

test('hẹn giờ ngủ hết bài thì tự tạm dừng', () => {
    const { io, log, connect } = fakeServer();
    const room = new Room();
    room.add({ id: 'dQw4w9WgXcQ', title: 'Bài 1' }, 'An');
    room.add({ id: '9bZkp7q19f0', title: 'Bài 2' }, 'An');
    attachHandlers({ io, room, hasKey: false });
    const send = connect('a');
    send('join', { name: 'An' });

    send('sleepTimer', { mode: 'end' });
    assert.strictEqual(last(log, 'sleepTimer').mode, 'end');
    send('ended', { turn: room.turn });
    assert.strictEqual(room.current.id, '9bZkp7q19f0');
    assert.strictEqual(room.playing, false);
    assert.strictEqual(last(log, 'sleepTimer').mode, 'off');
});

test('trạng thái tâm trạng, gửi ôm, đang gõ, trả lời và thả tim tin nhắn', () => {
    const { io, log, connect } = fakeServer();
    attachHandlers({ io, room: new Room(), hasKey: false });
    const a = connect('a');
    const b = connect('b');
    a('join', { name: 'An', clientId: 'c1', status: '🎧 Đang chill' });
    b('join', { name: 'Bình', clientId: 'c2' });

    assert.strictEqual(last(log, 'users')[0].status, '🎧 Đang chill');
    b('status', '💭 Đang nhớ');
    assert.strictEqual(last(log, 'users')[1].status, '💭 Đang nhớ');

    a('nudge');
    assert.strictEqual(last(log, 'nudge').name, 'An');

    a('typing', true);
    assert.deepStrictEqual(last(log, 'typing'), { name: 'An', typing: true });

    b('chat', 'Hi anh');
    const original = last(log, 'chat');
    a('chat', { text: 'Hello em', replyTo: { id: original.id, name: 'Tên giả', text: 'Nội dung giả' } });
    const msg = log.filter(e => e.event === 'chat').pop().data;
    assert.deepStrictEqual(msg.replyTo, { id: original.id, name: 'Bình', text: 'Hi anh' });

    b('likeMessage', msg.id);
    const liked = log.filter(e => e.event === 'messageLiked' && e.target === 'b').pop().data;
    assert.strictEqual(liked.likeCount, 1);
    assert.strictEqual(liked.likedByMe, true);

    b('likeMessage', msg.id);
    const unliked = log.filter(e => e.event === 'messageLiked' && e.target === 'b').pop().data;
    assert.strictEqual(unliked.likeCount, 0);
    assert.strictEqual(unliked.likedByMe, false);
});

test('đọc link playlist YouTube và thêm nhiều bài vào hàng đợi', async () => {
    assert.strictEqual(parsePlaylistId('https://www.youtube.com/playlist?list=PL1234567890abcdef'), 'PL1234567890abcdef');
    assert.strictEqual(parsePlaylistId('https://music.youtube.com/playlist?list=OLAK5uy_abc12345'), 'OLAK5uy_abc12345');
    assert.strictEqual(parsePlaylistId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL1234567890abcdef'), null);

    const { io, log, connect } = fakeServer();
    const room = new Room();
    const youtube = {
        playlistItems: {
            list: async () => ({
                data: {
                    items: [
                        { snippet: { title: 'Bài 1', resourceId: { videoId: 'dQw4w9WgXcQ' } } },
                        { snippet: { title: 'Private video', resourceId: { videoId: '9bZkp7q19f0' } } },
                        { snippet: { title: 'Bài 2', resourceId: { videoId: '9bZkp7q19f0' } } }
                    ]
                }
            })
        }
    };
    attachHandlers({ io, room, youtube, hasKey: true });
    const send = connect('a');
    send('join', { name: 'An', avatar: '🐱' });
    assert.strictEqual(last(log, 'users')[0].avatar, '🐱');

    await send('add', { id: 'https://www.youtube.com/playlist?list=PL1234567890abcdef', note: 'List chill' });
    assert.strictEqual(room.current.id, 'dQw4w9WgXcQ');
    assert.strictEqual(room.current.note, 'List chill');
    assert.strictEqual(room.queue.length, 1);
    assert.strictEqual(room.queue[0].id, '9bZkp7q19f0');
});

test('chỉ admin mới có quyền xoá tin nhắn', () => {
    const { io, log, connect } = fakeServer();
    let replaced = null;
    attachHandlers({ io, room: new Room(), hasKey: false, adminPassword: 'secret-admin', replaceMessages: list => { replaced = [...list]; } });
    const user = connect('u');
    const admin = connect('a');

    user('join', { name: 'Bạn gái', adminPassword: 'wrong' });
    assert.strictEqual(last(log, 'joinError'), 'Sai mật khẩu Admin');

    user('join', { name: 'Bạn gái' });
    admin('join', { name: 'Anh', adminPassword: 'secret-admin' });
    assert.strictEqual(log.filter(e => e.event === 'joined' && e.target === 'a').pop().data.isAdmin, true);

    user('chat', 'Tin nhắn cần xoá');
    const msg = log.filter(e => e.event === 'chat').pop().data;

    user('deleteMessage', msg.id);
    assert.strictEqual(last(log, 'problem'), 'Chỉ Admin mới có quyền xoá tin nhắn');

    admin('deleteMessage', msg.id);
    assert.strictEqual(last(log, 'messageDeleted'), msg.id);
    assert.strictEqual(replaced.length, 0);
});

test('admin ghim tin nhắn, dọn chat và config có loveSince', () => {
    const { io, log, connect } = fakeServer();
    let replaced = null;
    attachHandlers({
        io, room: Object.assign(new Room(), { mode: 'couple' }), hasKey: false,
        adminPassword: 'adm', loveSince: '2024-02-14',
        replaceMessages: list => { replaced = [...list]; }
    });
    const user = connect('u');
    const admin = connect('a');
    assert.strictEqual(last(log, 'config').loveSince, '2024-02-14');

    user('join', { name: 'Em' });
    admin('join', { name: 'Anh', adminPassword: 'adm' });

    user('chat', 'Tối nay 9h nghe tiếp nhé');
    const msg = log.filter(e => e.event === 'chat').pop().data;

    user('pinMessage', msg.id);
    assert.strictEqual(last(log, 'problem'), 'Chỉ Admin mới có quyền ghim tin nhắn');

    admin('pinMessage', msg.id);
    assert.strictEqual(last(log, 'pinnedMessage').text, 'Tối nay 9h nghe tiếp nhé');

    admin('clearChat');
    assert.deepStrictEqual(replaced, []);
    assert.strictEqual(last(log, 'pinnedMessage'), null);
});

// ---------- Mini game ----------
const games = require('../games');
const An = { id: 'an', name: 'An' };
const Binh = { id: 'binh', name: 'Bình' };

test('tic-tac-toe: đúng lượt, thắng theo hàng, không đánh đè', () => {
    const g = games.createGame('ttt', An);
    assert.strictEqual(g.status, 'waiting');
    assert.ok(games.joinGame(g, An));                 // không tự chơi với mình
    assert.strictEqual(games.joinGame(g, Binh), null);
    assert.strictEqual(g.status, 'playing');
    assert.ok(games.play(g, 'binh', 0).error);        // chưa tới lượt
    games.play(g, 'an', 0);
    assert.ok(games.play(g, 'binh', 0).error);        // ô đã có quân
    games.play(g, 'binh', 3);
    games.play(g, 'an', 1);
    games.play(g, 'binh', 4);
    games.play(g, 'an', 2);
    assert.strictEqual(g.status, 'over');
    assert.strictEqual(g.winner, 0);
    assert.deepStrictEqual(g.line, [0, 1, 2]);
    assert.ok(games.play(g, 'binh', 5).error);
    assert.match(games.summary(g), /An thắng Bình/);
    assert.ok(games.joinGame(g, { id: 'c', name: 'C' }));
});

test('tic-tac-toe: hoà khi kín bàn, chơi lại đổi người đi trước', () => {
    const g = games.createGame('ttt', An);
    games.joinGame(g, Binh);
    // X O X / X O O / O X X
    for (const [p, cell] of [['an', 0], ['binh', 1], ['an', 2], ['binh', 4], ['an', 3], ['binh', 5], ['an', 7], ['binh', 6], ['an', 8]])
        assert.deepStrictEqual(games.play(g, p, cell), {});
    assert.strictEqual(g.winner, 'draw');
    assert.ok(games.rematch(g, 'nguoi-xem'));
    assert.strictEqual(games.rematch(g, 'an'), null);
    assert.strictEqual(g.status, 'playing');
    assert.strictEqual(g.turn, 1);
    assert.ok(g.board.every(c => c === null));
});

test('oẳn tù tì: giấu lựa chọn đến khi cả hai chọn, thắng 2 ván là thắng', () => {
    const g = games.createGame('rps', An);
    games.joinGame(g, Binh);
    assert.ok(games.play(g, 'an', 'bomb').error);
    assert.deepStrictEqual(games.play(g, 'an', 'rock'), {});
    assert.ok(games.play(g, 'an', 'paper').error);    // không đổi ý được

    const binhView = games.viewGame(g, 'binh');
    assert.strictEqual(binhView.myPick, null);
    assert.deepStrictEqual(binhView.picked, [true, false]);
    assert.ok(!JSON.stringify(binhView).includes('rock'));
    assert.strictEqual(games.viewGame(g, 'an').myPick, 'rock');

    const { round } = games.play(g, 'binh', 'scissors');
    assert.deepStrictEqual(round, { round: 1, picks: ['rock', 'scissors'], winner: 0 });
    games.play(g, 'an', 'paper'); games.play(g, 'binh', 'paper');      // hoà không tính điểm
    assert.deepStrictEqual(g.score, [1, 0]);
    games.play(g, 'an', 'rock'); games.play(g, 'binh', 'paper');
    games.play(g, 'an', 'scissors'); games.play(g, 'binh', 'rock');
    assert.strictEqual(g.status, 'over');
    assert.strictEqual(g.winner, 1);
    assert.match(games.summary(g), /Bình thắng An 2–1/);
    assert.strictEqual(games.viewGame(g, 'khach').me, -1);
});

test('game qua socket: mời, nhận lời, đánh, người xem không huỷ được', async () => {
    const { io, log, connect } = fakeServer();
    attachHandlers({ io, room: new Room(), youtube: {}, hasKey: false });
    const an = connect('a'); const binh = connect('b'); const cuong = connect('c');
    an('join', { name: 'An', clientId: 'an' });
    binh('join', { name: 'Bình', clientId: 'binh' });
    cuong('join', { name: 'Cường', clientId: 'cuong' });
    const lastGame = target => log.findLast(e => e.event === 'game' && e.target === target).data;

    await an('gameCreate', { type: 'nope' });
    assert.strictEqual(lastGame('a'), null);
    await an('gameCreate', { type: 'rps' });
    assert.strictEqual(lastGame('b').status, 'waiting');
    await cuong('gameCreate', { type: 'ttt' });         // đang có ván thì không tạo mới
    assert.strictEqual(lastGame('c').type, 'rps');
    await binh('gameJoin');
    await an('gameMove', 'rock');
    assert.strictEqual(lastGame('b').myPick, null);
    assert.strictEqual(lastGame('a').myPick, 'rock');
    await cuong('gameClose');
    assert.strictEqual(lastGame('c').status, 'playing');
    await binh('gameClose');
    assert.strictEqual(lastGame('c'), null);
});

// ---------- Tài khoản & khu vườn ----------
const { createAccounts } = require('../accounts');
const gardenLib = require('../garden');
const DAY = 86400000;
const noon = Date.UTC(2026, 0, 10, 5);      // 12h trưa giờ Việt Nam

test('tài khoản: đăng ký, đăng nhập, token, đăng xuất', () => {
    let saved = null;
    const acc = createAccounts(null, { onChange: d => { saved = JSON.parse(JSON.stringify(d)); } });
    assert.ok(acc.register({ username: 'A', password: '123456' }).error);          // quá ngắn
    assert.ok(acc.register({ username: 'an nguyen', password: '123456' }).error);  // có dấu cách
    assert.ok(acc.register({ username: 'an', password: '123' }).error);
    const { token, account } = acc.register({ username: 'An_99', password: 'matkhau', displayName: 'An' });
    assert.deepStrictEqual(account, { username: 'an_99', displayName: 'An', avatar: '' });
    assert.ok(acc.register({ username: 'an_99', password: 'khac123' }).error);     // trùng tên
    assert.ok(!JSON.stringify(saved).includes('matkhau'));                         // không lưu mật khẩu gốc
    assert.ok(!JSON.stringify(saved).includes(token));                             // không lưu token gốc

    assert.strictEqual(acc.fromToken(token).displayName, 'An');
    assert.ok(acc.login({ username: 'an_99', password: 'sai-roi' }).error);
    assert.ok(acc.login({ username: 'khong-co', password: 'matkhau' }).error);
    const second = acc.login({ username: 'AN_99', password: 'matkhau' });
    assert.strictEqual(second.account.username, 'an_99');

    // Tải lại từ dữ liệu đã lưu vẫn đăng nhập được
    const reloaded = createAccounts(saved);
    assert.strictEqual(reloaded.fromToken(token).username, 'an_99');
    reloaded.logout(token);
    assert.strictEqual(reloaded.fromToken(token), null);
    assert.ok(reloaded.fromToken(second.token));
});

test('khu vườn: 1 lần/ngày, chuỗi ngày, cả hai cùng tưới được gấp đôi', () => {
    const g = gardenLib.createGarden(null);
    assert.deepStrictEqual(gardenLib.checkIn(g, 'an', noon), { gained: 1, together: false, streak: 1 });
    assert.ok(gardenLib.checkIn(g, 'an', noon + 3600000).error);
    assert.deepStrictEqual(gardenLib.checkIn(g, 'binh', noon), { gained: 2, together: true, streak: 1 });
    assert.strictEqual(g.growth, 3);

    const view = gardenLib.viewGarden(g, 'an', u => u.toUpperCase(), noon);
    assert.strictEqual(view.stage.name, 'Nảy mầm');
    assert.strictEqual(view.checkedIn, true);
    assert.deepStrictEqual(view.today, ['AN', 'BINH']);
    assert.strictEqual(view.date, '2026-01-10');
    assert.deepStrictEqual(view.calendar['2026-01-10'], { me: true, count: 2 });
    assert.deepStrictEqual(view.me, { streak: 1, total: 1 });
    assert.strictEqual(gardenLib.viewGarden(g, null, undefined, noon).calendar['2026-01-10'].me, false);
    assert.strictEqual(gardenLib.viewGarden(g, 'khach', undefined, noon).checkedIn, false);

    // 23h59 và 0h01 giờ Việt Nam là hai ngày khác nhau
    const lateNight = Date.UTC(2026, 0, 10, 16, 59);
    assert.ok(gardenLib.checkIn(g, 'an', lateNight).error);
    assert.strictEqual(gardenLib.checkIn(g, 'an', lateNight + 120000).streak, 2);

    // Tưới đủ 7 ngày liên tiếp thì được thưởng
    for (let d = 2; d < 6; d++) gardenLib.checkIn(g, 'an', noon + d * DAY);
    assert.strictEqual(gardenLib.checkIn(g, 'an', noon + 6 * DAY).gained, 3);

    // Bỏ lỡ một ngày thì chuỗi về 0; quá 3 ngày cây khát nước
    const later = gardenLib.viewGarden(g, 'an', undefined, noon + 10 * DAY);
    assert.strictEqual(later.people.find(p => p.name === 'an').streak, 0);
    assert.strictEqual(later.thirsty, true);
    assert.strictEqual(gardenLib.checkIn(g, 'an', noon + 10 * DAY).streak, 1);
});

test('tài khoản qua socket: cần mật khẩu phòng, token vào thẳng, khách không tưới được', () => {
    const { io, log, connect } = fakeServer();
    let garden = null;
    attachHandlers({ io, room: new Room(), youtube: {}, hasKey: false, password: 'bimat', now: () => noon,
        saveGarden: g => { garden = g; } });
    const last = (event, target) => log.findLast(e => e.event === event && (!target || e.target === target))?.data;

    const a = connect('a');
    a('register', { username: 'an', password: 'matkhau', displayName: 'An', roomPassword: 'sai' });
    assert.strictEqual(last('authError', 'a'), 'Sai mật khẩu phòng');
    a('register', { username: 'an', password: 'matkhau', displayName: 'An', roomPassword: 'bimat', avatar: '🐰' });
    const { token } = last('authResult', 'a');

    // Có token thì không cần nhập lại mật khẩu phòng, tên lấy từ tài khoản
    a('join', { name: 'Giả mạo', token, clientId: 'a' });
    assert.strictEqual(last('joined', 'a').account.displayName, 'An');
    assert.deepStrictEqual(last('users').map(u => u.name), ['An']);
    a('checkIn');
    assert.strictEqual(garden.growth, 1);
    assert.strictEqual(last('garden', 'a').checkedIn, true);
    assert.match(log.findLast(e => e.event === 'notice').data, /An đã tưới cây/);

    const b = connect('b');
    b('join', { token: 'token-gia' });
    assert.ok(last('sessionExpired', 'b'));
    b('join', { name: 'Khách', password: 'bimat', clientId: 'b' });
    b('checkIn');
    assert.match(last('problem', 'b'), /Tạo tài khoản/);
    assert.strictEqual(garden.growth, 1);
});

const petsLib = require('../pets');

test('thu hoạch: chia xu theo công tưới, cây lùi về Ra hoa', () => {
    const g = gardenLib.createGarden(null);
    assert.ok(petsLib.harvest(g).error);                         // chưa có trái
    gardenLib.checkIn(g, 'an', noon);
    gardenLib.checkIn(g, 'binh', noon);
    gardenLib.checkIn(g, 'an', noon + DAY);
    assert.deepStrictEqual(g.cycle, { an: 2, binh: 1 });
    g.growth = petsLib.FRUIT_AT;
    assert.strictEqual(petsLib.viewPets(g, 'an').myShare, 30);
    assert.deepStrictEqual(petsLib.harvest(g, noon).rewards, { an: 30, binh: 25 });
    assert.strictEqual(g.growth, petsLib.FRUIT_AT - petsLib.REGROW);
    assert.strictEqual(gardenLib.viewGarden(g, 'an', undefined, noon).stage.name, 'Ra hoa');
    assert.deepStrictEqual(g.cycle, {});
    assert.ok(petsLib.harvest(g).error);                         // hái rồi thì phải tưới lại

    // Dữ liệu cũ chưa có "cycle" thì lấy tổng số lần tưới
    const old = gardenLib.createGarden({ growth: 70, people: { an: { total: 4 } } });
    assert.deepStrictEqual(petsLib.harvest(old).rewards, { an: 40 });
});

test('shop và thú cưng: mua, cho ăn, cho bánh, chơi có giờ nghỉ, lớn dần', () => {
    const HOUR = 3600000;
    const g = gardenLib.createGarden(null);
    assert.ok(petsLib.buy(g, 'an', 'dog').error);                // chưa có xu
    assert.ok(petsLib.buy(g, 'an', 'rong-bay').error);
    g.wallets.an = { coins: 150, food: 0, treats: 0 };
    const { pet } = petsLib.buy(g, 'an', 'dog', { name: '  Bông\u0007 ', color: 'nau' }, noon);
    assert.deepStrictEqual([pet.name, pet.color, g.wallets.an.coins], ['Bông', 'nau', 50]);
    assert.strictEqual(petsLib.buy(g, 'an', 'cat', { color: 'tim' }).error, 'Chưa đủ xu, cần 100 xu 🪙');
    petsLib.buy(g, 'an', 'food', {}, noon);
    petsLib.buy(g, 'an', 'treat', {}, noon);
    assert.deepStrictEqual(g.wallets.an, { coins: 20, food: 5, treats: 1 });

    // Ăn xong còn no thì chưa ăn tiếp được; gần một ngày sau thì đói
    assert.ok(!petsLib.care(g, 'an', pet.id, 'feed', noon).error);
    assert.match(petsLib.care(g, 'an', pet.id, 'feed', noon + HOUR).error, /no căng bụng/);
    const hungry = petsLib.viewPets(g, 'an', u => u, noon + 20 * HOUR).pets[0];
    assert.strictEqual(hungry.mood, 'hungry');
    assert.ok(!petsLib.care(g, 'an', pet.id, 'feed', noon + 20 * HOUR).error);
    assert.strictEqual(g.wallets.an.food, 3);

    // Người kia không có bánh; chơi thì mỗi người 1 lần/giờ
    assert.ok(petsLib.care(g, 'binh', pet.id, 'treat', noon).error);
    assert.ok(!petsLib.care(g, 'an', pet.id, 'play', noon + 20 * HOUR).error);
    assert.match(petsLib.care(g, 'an', pet.id, 'play', noon + 20.5 * HOUR).error, /30 phút/);
    assert.ok(!petsLib.care(g, 'binh', pet.id, 'play', noon + 20.5 * HOUR).error);
    assert.ok(petsLib.care(g, 'an', 'khong-co', 'play').error);

    // Chăm đủ thì lên cấp
    pet.xp = 55;
    assert.strictEqual(petsLib.care(g, 'an', pet.id, 'treat', noon + 21 * HOUR).grew, true);
    const view = petsLib.viewPets(g, 'binh', u => u.toUpperCase(), noon + 21 * HOUR);
    assert.deepStrictEqual([view.pets[0].levelName, view.pets[0].owner, view.wallet.coins], ['Nhỡ nhỡ', 'AN', 10]);       // cả nhà được quà lên cấp
    assert.ok(!('played' in view.pets[0]));                       // không gửi dữ liệu thô ra ngoài
});

test('bé lên nhiều cấp: quà cho cả nhà, cấp cao nhặt được xu, Huyền thoại vẫn lên sao', () => {
    const g = gardenLib.createGarden(null);
    const pet = { id: 'be1', kind: 'cat', color: 'cam', name: 'Mướp', owner: 'an', born: noon, xp: 345, full: 50, fullAt: noon, happy: 50, happyAt: noon, played: {} };
    g.pets.push(pet);
    // Mốc cũ giữ nguyên nên không bé nào bị tụt cấp
    assert.deepStrictEqual(petsLib.LEVELS.filter(l => ['Nhỡ nhỡ', 'Trưởng thành'].includes(l.name)).map(l => l.at), [60, 180]);
    const up = petsLib.care(g, 'binh', 'be1', 'play', noon);
    assert.deepStrictEqual([up.grew, up.levelName, up.gift, up.found], [true, 'Lanh lợi', 30, 0]);
    assert.deepStrictEqual([g.wallets.an.coins, g.wallets.binh.coins], [30, 30]);
    assert.strictEqual(petsLib.care(g, 'an', 'be1', 'play', noon).found, 1);
    assert.strictEqual(g.wallets.an.coins, 31);

    pet.xp = 2500 + 495;
    const legend = petsLib.viewPets(g, 'an', u => u, noon).pets[0];
    assert.deepStrictEqual([legend.level, legend.stars, legend.next], [9, 0, { name: '1 sao', gift: 5, xp: 5 }]);
    const star = petsLib.care(g, 'binh', 'be1', 'play', noon + 2 * 3600 * 1000);
    assert.deepStrictEqual([star.grew, star.stars, star.gift, star.found], [false, 1, 5, 5]);
    assert.deepStrictEqual([g.wallets.an.coins, g.wallets.binh.coins], [36, 40]);
    const after = petsLib.viewPets(g, 'an', u => u, noon).pets[0];
    assert.deepStrictEqual([after.stars, after.progress, after.next.name], [1, 0, '2 sao']);
});

test('thú cưng qua socket: khách không mua được, thu hoạch báo xu cho từng người', () => {
    const { io, log, connect } = fakeServer();
    let saved = null;
    attachHandlers({ io, room: new Room(), youtube: {}, hasKey: false, now: () => noon,
        savedGarden: { growth: 59, people: {}, cycle: {} }, saveGarden: g => { saved = g; } });
    const last = (event, target) => log.findLast(e => e.event === event && (!target || e.target === target))?.data;

    const a = connect('a');
    a('register', { username: 'an', password: 'matkhau', displayName: 'An' });
    a('join', { token: last('authResult', 'a').token, clientId: 'a' });
    const b = connect('b');
    b('join', { name: 'Khách', clientId: 'b' });

    a('checkIn');
    assert.match(log.findLast(e => e.event === 'notice').data, /Thu hoạch/);
    assert.strictEqual(last('garden', 'a').harvestReady, true);
    b('harvest');
    assert.match(last('problem', 'b'), /Tạo tài khoản/);
    a('harvest');
    assert.deepStrictEqual(last('coinsEarned', 'a'), { coins: 25, reason: 'harvest' });
    assert.strictEqual(last('coinsEarned', 'b'), undefined);
    assert.strictEqual(saved.wallets.an.coins, 25);
    assert.match(log.findLast(e => e.event === 'notice').data, /An \+25/);

    a('shopBuy', { item: 'food' });
    assert.ok(last('shopBought', 'a'));
    assert.strictEqual(last('garden', 'a').wallet.food, 5);
    a('shopBuy', { item: 'dog' });
    assert.match(last('problem', 'a'), /Chưa đủ xu/);
});

test('thỏ và đồ cho bé: mua cho đúng bé, không mua trùng, cởi rồi mặc lại', () => {
    const g = gardenLib.createGarden(null);
    g.wallets.an = { coins: 300, food: 0, treats: 0 };
    const { pet } = petsLib.buy(g, 'an', 'rabbit', { name: 'Bun', color: 'xam' }, noon);
    assert.deepStrictEqual([pet.kind, pet.color], ['rabbit', 'xam']);
    assert.strictEqual(petsLib.buy(g, 'an', 'rabbit', { color: 'tim' }).pet.color, 'trang');   // màu lạ thì lấy màu đầu

    assert.match(petsLib.buy(g, 'an', 'bow', {}).error, /Chọn một bé/);
    assert.ok(!petsLib.buy(g, 'an', 'bow', { petId: pet.id, color: 'do' }).error);
    assert.match(petsLib.buy(g, 'an', 'bow', { petId: pet.id, color: 'do' }).error, /có món này rồi/);
    assert.ok(!petsLib.buy(g, 'an', 'hat', { petId: pet.id, color: 'cam' }).error);         // mũ không có màu
    assert.strictEqual(g.wallets.an.coins, 300 - 200 - 30 - 40);

    let view = petsLib.viewPets(g, 'an').pets.find(p => p.id === pet.id);
    assert.deepStrictEqual(view.wear, { bow: 'do', hat: true });
    assert.ok(!petsLib.wear(g, pet.id, 'hat', false).error);
    view = petsLib.viewPets(g, 'an').pets.find(p => p.id === pet.id);
    assert.deepStrictEqual([view.wear, view.owned], [{ bow: 'do' }, ['bow', 'hat']]);
    assert.ok(!petsLib.wear(g, pet.id, 'hat', true).error);
    assert.match(petsLib.wear(g, pet.id, 'glasses', true).error, /chưa có/);
    assert.ok(petsLib.wear(g, pet.id, '__proto__', true).error);
    assert.ok(petsLib.wear(g, 'khong-co', 'hat', true).error);
    // Mua lại món đã cởi thì mặc lại luôn, không bị trừ xu nếu trùng
    petsLib.wear(g, pet.id, 'bow', false);
    assert.match(petsLib.buy(g, 'an', 'bow', { petId: pet.id, color: 'do' }).error, /có món này rồi/);
    assert.ok(!petsLib.buy(g, 'an', 'bow', { petId: pet.id, color: 'hong' }).error);
    assert.deepStrictEqual(petsLib.viewPets(g, 'an').pets.find(p => p.id === pet.id).wear, { bow: 'hong', hat: true });
});

test('đồ cho bé qua socket: tặng đồ có thông báo, khách không thay đồ được', () => {
    const { io, log, connect } = fakeServer();
    attachHandlers({ io, room: new Room(), youtube: {}, hasKey: false, now: () => noon,
        savedGarden: { growth: 0, people: {}, cycle: {}, wallets: { an: { coins: 200, food: 0, treats: 0 } } }, saveGarden: () => {} });
    const last = (event, target) => log.findLast(e => e.event === event && (!target || e.target === target))?.data;
    const a = connect('a');
    a('register', { username: 'an', password: 'matkhau', displayName: 'An' });
    a('join', { token: last('authResult', 'a').token, clientId: 'a' });
    const b = connect('b');
    b('join', { name: 'Khách', clientId: 'b' });

    a('shopBuy', { item: 'rabbit', name: 'Bun' });
    assert.deepStrictEqual(last('shopBought', 'a').adopted, true);
    assert.match(log.findLast(e => e.event === 'notice').data, /một bé thỏ tên Bun/);
    const id = last('garden', 'a').pets[0].id;
    a('shopBuy', { item: 'glasses', petId: id });
    assert.strictEqual(last('shopBought', 'a').adopted, false);
    assert.match(log.findLast(e => e.event === 'notice').data, /tặng Bun kính tròn/);
    assert.deepStrictEqual(last('garden', 'b').pets[0].wear, { glasses: true });

    b('petWear', { id, slot: 'glasses', on: false });
    assert.match(last('problem', 'b'), /Tạo tài khoản/);
    a('petWear', { id, slot: 'glasses', on: false });
    assert.deepStrictEqual(last('garden', 'b').pets[0].wear, {});
});

test('admin: tặng xu cho tài khoản, cho cây ra trái; người thường không làm được', () => {
    const { io, log, connect } = fakeServer();
    let saved = null;
    attachHandlers({ io, room: new Room(), youtube: {}, hasKey: false, now: () => noon, adminPassword: 'boss-pass',
        savedGarden: { growth: 3, people: {}, cycle: {} }, saveGarden: g => { saved = g; } });
    const last = (event, target) => log.findLast(e => e.event === event && (!target || e.target === target))?.data;

    const a = connect('a');
    a('register', { username: 'an', password: 'matkhau', displayName: 'An' });
    a('join', { token: last('authResult', 'a').token, clientId: 'a' });
    a('adminGive', { to: 'an', coins: 500 });
    assert.match(last('problem', 'a'), /Chỉ Admin/);
    a('adminRipen');
    assert.match(last('problem', 'a'), /Chỉ Admin/);
    a('adminAccounts');
    assert.strictEqual(last('adminAccounts', 'a'), undefined);

    const boss = connect('boss');
    boss('join', { name: 'Boss', clientId: 'boss', adminPassword: 'boss-pass' });
    boss('adminAccounts');
    assert.deepStrictEqual(last('adminAccounts', 'boss'), [{ username: 'an', displayName: 'An' }]);   // không lộ mật khẩu
    boss('adminGive', { to: 'khong-co', coins: 5 });
    assert.match(last('problem', 'boss'), /Không có tài khoản/);
    boss('adminGive', { to: '__proto__', coins: 5 });
    assert.match(last('problem', 'boss'), /Không có tài khoản/);
    boss('adminGive', { to: 'an', coins: -5, food: 'abc' });
    assert.match(last('problem', 'boss'), /Nhập số/);
    boss('adminGive', { to: 'an', coins: 999999, food: 3.7, treats: 0 });
    assert.deepStrictEqual(saved.wallets.an, { coins: 10000, food: 3, treats: 0 });
    assert.strictEqual(last('garden', 'a').wallet.coins, 10000);
    assert.match(log.findLast(e => e.event === 'notice').data, /Admin Boss vừa tặng An 10000 xu, 3 bữa ăn/);

    boss('adminRipen');
    assert.strictEqual(last('garden', 'a').harvestReady, true);
    boss('adminRipen');
    assert.match(last('problem', 'boss'), /có trái rồi/);
});

const { createPhotos, decodePhoto } = require('../photos');
const jpeg = (size = 100) => 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(size)]).toString('base64');

test('nhật ký: ghi chú + ảnh, sửa, xoá, không viết cho ngày tương lai', () => {
    const g = gardenLib.createGarden(null);
    assert.ok(gardenLib.writeDiary(g, 'an', { note: '   ' }, noon).error);                  // trống
    assert.ok(gardenLib.writeDiary(g, 'an', { date: '2026-01-11', note: 'mai' }, noon).error);
    assert.ok(gardenLib.writeDiary(g, 'an', { date: '10/01/2026', note: 'x' }, noon).error);
    assert.ok(gardenLib.writeDiary(g, 'an', { date: '2026-02-31', note: 'x' }, noon).error);

    assert.deepStrictEqual(gardenLib.writeDiary(g, 'an', { note: ' Hôm nay vui ', photo: 'p1' }, noon),
        { created: true, removed: false, removedPhoto: null });
    // Sửa chữ, giữ ảnh cũ
    assert.strictEqual(gardenLib.writeDiary(g, 'an', { note: 'Sửa lại' }, noon).created, false);
    assert.strictEqual(g.diary['2026-01-10'].an.photo, 'p1');
    // Đổi ảnh thì báo ảnh cũ để xoá
    assert.strictEqual(gardenLib.writeDiary(g, 'an', { note: 'Sửa lại', photo: 'p2' }, noon).removedPhoto, 'p1');
    // Ngày trước vẫn viết được; ghi chú dài bị cắt
    gardenLib.writeDiary(g, 'binh', { date: '2026-01-09', note: 'x'.repeat(900) }, noon);
    assert.strictEqual(g.diary['2026-01-09'].binh.note.length, gardenLib.NOTE_MAX);

    const view = gardenLib.viewGarden(g, 'an', u => u.toUpperCase(), noon);
    assert.deepStrictEqual(view.diary.map(e => [e.date, e.name, e.mine, e.photo]),
        [['2026-01-10', 'AN', true, 'p2'], ['2026-01-09', 'BINH', false, null]]);
    assert.strictEqual(view.calendar['2026-01-09'].note, true);         // có nhật ký dù chưa tưới

    // Xoá hết chữ và ảnh thì xoá trang
    assert.deepStrictEqual(gardenLib.writeDiary(g, 'an', { note: '', photo: null }, noon),
        { created: false, removed: true, removedPhoto: 'p2' });
    assert.strictEqual(g.diary['2026-01-10'], undefined);
});

test('nhật ký: thả cảm xúc, đổi, gỡ, giữ khi sửa trang', () => {
    const g = gardenLib.createGarden(null);
    gardenLib.writeDiary(g, 'an', { note: 'Hôm nay vui' }, noon);
    const at = g.diary['2026-01-10'].an.at;
    const ref = { date: '2026-01-10', at };

    assert.ok(gardenLib.reactDiary(g, 'binh', { ...ref, type: 'angry' }).error);          // loại lạ
    assert.ok(gardenLib.reactDiary(g, 'binh', { date: '2026-01-10', at: 1, type: 'like' }).error);
    assert.ok(gardenLib.reactDiary(g, 'binh', { date: '2026-01-09', at, type: 'like' }).error);

    assert.deepStrictEqual(gardenLib.reactDiary(g, 'binh', { ...ref, type: 'love' }), { reaction: 'love', owner: 'an' });
    assert.strictEqual(gardenLib.reactDiary(g, 'an', { ...ref, type: 'haha' }).reaction, 'haha');
    // Mỗi người một cảm xúc: đổi sang loại khác
    gardenLib.reactDiary(g, 'binh', { ...ref, type: 'wow' });
    // Sửa trang vẫn giữ cảm xúc
    gardenLib.writeDiary(g, 'an', { note: 'Sửa lại' }, noon + 1000);
    const view = gardenLib.viewGarden(g, 'binh', u => u.toUpperCase(), noon);
    assert.deepStrictEqual(view.diary[0].reactions,
        [{ type: 'wow', name: 'BINH', me: true }, { type: 'haha', name: 'AN', me: false }]);
    // Thả lại đúng loại đang chọn thì gỡ
    assert.strictEqual(gardenLib.reactDiary(g, 'binh', { ...ref, type: 'wow' }).reaction, null);
    assert.strictEqual(gardenLib.reactDiary(g, 'an', { ...ref, type: 'haha' }).reaction, null);
    assert.strictEqual(g.diary['2026-01-10'].an.reactions, undefined);
    assert.deepStrictEqual(gardenLib.viewGarden(g, 'an', undefined, noon).diary[0].reactions, []);
});

test('ảnh: chỉ nhận JPEG thật, có giới hạn dung lượng', async () => {
    assert.ok(decodePhoto(jpeg()));
    assert.strictEqual(decodePhoto('data:image/svg+xml;base64,' + Buffer.from('<svg/>').toString('base64')), null);
    assert.strictEqual(decodePhoto('data:image/jpeg;base64,' + Buffer.from('<html>').toString('base64')), null);
    assert.strictEqual(decodePhoto(jpeg(600 * 1024)), null);
    assert.strictEqual(decodePhoto(42), null);

    const saved = new Map();
    const photos = createPhotos({ save: (id, b64) => saved.set(id, b64), load: async id => saved.get(id) || null,
        remove: id => saved.delete(id), maxCached: 1 });
    const a = photos.add(decodePhoto(jpeg()));
    const b = photos.add(decodePhoto(jpeg(50)));
    assert.match(a, /^[a-f0-9]{24}$/);
    assert.strictEqual((await photos.get(a)).length, 104);             // hết chỗ trong bộ nhớ thì tải lại từ kho
    assert.strictEqual(await photos.get('../etc/passwd'), null);
    photos.remove(b);
    assert.strictEqual(await photos.get(b), null);
});

test('nhật ký qua socket: cần tài khoản, ảnh lỗi bị từ chối, đổi ảnh thì xoá ảnh cũ', () => {
    const { io, log, connect } = fakeServer();
    const removed = [];
    const store = new Map();
    const photos = createPhotos({ save: (id, b64) => store.set(id, b64), remove: id => { removed.push(id); store.delete(id); } });
    attachHandlers({ io, room: Object.assign(new Room(), { mode: 'couple' }), youtube: {}, hasKey: false, now: () => noon, photos });
    const last = (event, target) => log.findLast(e => e.event === event && (!target || e.target === target))?.data;

    const a = connect('a');
    a('register', { username: 'an', password: 'matkhau', displayName: 'An' });
    a('join', { token: last('authResult', 'a').token, clientId: 'a' });

    a('diarySave', { note: 'Ngày đầu tiên', photo: 'data:image/png;base64,AAAA' });
    assert.match(last('problem', 'a'), /Ảnh không hợp lệ/);
    assert.strictEqual(store.size, 0);

    a('diarySave', { note: 'Ngày đầu tiên', photo: jpeg() });
    assert.ok(last('diarySaved', 'a'));
    const first = last('garden', 'a').diary[0];
    assert.strictEqual(first.note, 'Ngày đầu tiên');
    assert.ok(store.has(first.photo));
    assert.match(log.findLast(e => e.event === 'notice').data, /An vừa viết nhật ký/);

    // Ngày tương lai bị từ chối và ảnh vừa gửi không bị bỏ lại trong kho
    a('diarySave', { date: '2027-01-01', note: 'x', photo: jpeg() });
    assert.match(last('problem', 'a'), /Chưa tới ngày/);
    assert.strictEqual(store.size, 1);

    a('diarySave', { note: 'Đổi ảnh', photo: jpeg(10) });
    assert.deepStrictEqual(removed.slice(-1), [first.photo]);
    assert.strictEqual(store.size, 1);

    const b = connect('b');
    b('join', { name: 'Khách', clientId: 'b' });
    b('diarySave', { note: 'hi' });
    assert.match(last('problem', 'b'), /Tạo tài khoản/);
    assert.strictEqual(last('garden', 'b').diary[0].mine, false);
});

test('admin quyền lực: khoá nhạc, cấm chat, đuổi, chặn, trao quyền, thông báo', () => {
    const { io, log, connect } = fakeServer();
    const room = new Room();
    attachHandlers({ io, room, youtube: {}, hasKey: false, adminPassword: 'boss' });
    const last = (event, target) => log.findLast(e => e.event === event && (!target || e.target === target))?.data;

    const em = connect('em');
    em('join', { name: 'Em', clientId: 'em' });
    const boss = connect('boss');
    boss('join', { name: 'Boss', clientId: 'boss', adminPassword: 'boss' });
    room.add(song(1), 'Em'); room.add(song(2), 'Em'); room.add(song(3), 'Em');

    // Người thường không dùng được lệnh Admin
    em('adminLock', { on: true });
    assert.match(last('problem', 'em'), /Chỉ Admin/);
    assert.strictEqual(last('adminState', 'em'), undefined);
    assert.ok(last('adminState', 'boss').users.some(u => u.sid === 'em'));

    // Khoá điều khiển nhạc
    boss('adminLock', { on: true });
    assert.strictEqual(last('roomLock'), true);
    em('skip', { turn: room.turn });
    assert.match(last('problem', 'em'), /khoá điều khiển/);
    assert.strictEqual(room.current.title, 'Bài 1');
    em('pause', { turn: room.turn, time: 3 });
    assert.strictEqual(room.playing, true);
    assert.strictEqual(last('playback', 'em').playing, true);       // kéo máy về trạng thái chung
    boss('adminPlayNow', { uid: room.queue[1].uid });
    assert.strictEqual(room.current.title, 'Bài 3');
    boss('adminLock', { on: false });
    em('skip', { turn: room.turn });
    assert.notStrictEqual(room.current.title, 'Bài 3');
    boss('adminClearQueue');
    assert.strictEqual(room.queue.length, 0);

    // Cấm chat
    boss('adminMute', { sid: 'em', on: true });
    em('chat', 'alo');
    assert.match(last('problem', 'em'), /cấm chat/);
    boss('adminMute', { sid: 'em', on: false });
    em('chat', 'alo');
    assert.strictEqual(last('chat').message, 'alo');

    // Thông báo
    boss('adminAnnounce', 'Tối nay 9h nghe nhạc nhé');
    assert.deepStrictEqual(last('announce'), { text: 'Tối nay 9h nghe nhạc nhé', by: 'Boss' });

    // Không tự đuổi mình
    boss('adminKick', { sid: 'boss' });
    assert.match(last('problem', 'boss'), /chính mình/);

    // Trao quyền rồi thu lại
    boss('adminPromote', { sid: 'em', on: true });
    assert.strictEqual(last('adminRole', 'em'), true);
    em('adminLock', { on: true });
    assert.strictEqual(last('roomLock'), true);
    boss('adminPromote', { sid: 'em', on: false });
    assert.strictEqual(last('adminRole', 'em'), false);

    // Đuổi: vào lại được
    boss('adminKick', { sid: 'em' });
    assert.match(last('kicked', 'em'), /mời ra khỏi phòng/);
    assert.ok(!last('adminState', 'boss').users.some(u => u.sid === 'em'));
    em('chat', 'vẫn ở đây?');
    assert.notStrictEqual(last('chat').message, 'vẫn ở đây?');
    em('join', { name: 'Em', clientId: 'em' });
    assert.strictEqual(last('joined', 'em').isAdmin, false);

    // Chặn: không vào lại được cho tới khi bỏ chặn
    boss('adminBan', { sid: 'em' });
    assert.match(last('kicked', 'em'), /chặn/);
    em('join', { name: 'Em', clientId: 'em' });
    assert.match(last('joinError', 'em'), /chặn/);
    const { key } = last('adminState', 'boss').bans[0];
    boss('adminUnban', { key });
    em('join', { name: 'Em', clientId: 'em' });
    assert.ok(last('adminState', 'boss').users.some(u => u.sid === 'em'));
});

test('admin quản lý tài khoản: thu xu, đổi tên, đặt lại mật khẩu, đăng xuất mọi máy', () => {
    const { io, log, connect } = fakeServer();
    attachHandlers({ io, room: new Room(), youtube: {}, hasKey: false, adminPassword: 'boss' });
    const last = (event, target) => log.findLast(e => e.event === event && (!target || e.target === target))?.data;

    const a = connect('a');
    a('register', { username: 'an', password: 'matkhau', displayName: 'An' });
    const token = last('authResult', 'a').token;
    a('join', { token, clientId: 'a' });
    const boss = connect('boss');
    boss('join', { name: 'Boss', clientId: 'boss', adminPassword: 'boss' });

    boss('adminGive', { to: 'an', coins: 100 });
    boss('adminTake', { to: 'an', coins: 250 });
    assert.strictEqual(last('garden', 'a').wallet.coins, 0);       // không xuống dưới 0
    assert.match(last('adminDone', 'boss'), /thu lại của An 100 xu/);

    boss('adminRename', { username: 'an', displayName: 'Bé An' });
    assert.ok(last('users').some(u => u.name === 'Bé An'));

    boss('adminResetPassword', { username: 'an', password: '123' });
    assert.match(last('problem', 'boss'), /6 đến 100/);
    boss('adminResetPassword', { username: 'an', password: 'matkhaumoi' });
    assert.match(last('kicked', 'a'), /đổi mật khẩu/);
    a('join', { token, clientId: 'a' });
    assert.match(last('sessionExpired', 'a'), /hết/);               // phiên cũ đã bị huỷ
    a('login', { username: 'an', password: 'matkhau' });
    assert.match(last('authError', 'a'), /Sai/);
    a('login', { username: 'an', password: 'matkhaumoi' });
    a('join', { token: last('authResult', 'a').token, clientId: 'a' });

    boss('adminLogoutAccount', { username: 'an' });
    assert.match(last('kicked', 'a'), /đăng xuất/);
    assert.match(last('adminDone', 'boss'), /khỏi 1 máy/);
    boss('adminLogoutAccount', { username: '__proto__' });
    assert.match(last('problem', 'boss'), /Không có tài khoản/);
});

test('thú cưng mới đắt hơn, mua được và hiện đúng loài', () => {
    const g = gardenLib.createGarden(null);
    const prices = Object.fromEntries(petsLib.SHOP.filter(i => i.pet).map(i => [i.id, i.price]));
    for (const kind of ['hamster', 'fox', 'penguin', 'panda']) assert.ok(prices[kind] > prices.dog, kind);
    g.wallets.an = { coins: prices.panda - 1, food: 0, treats: 0 };
    assert.match(petsLib.buy(g, 'an', 'panda').error, /Chưa đủ xu/);
    g.wallets.an.coins = prices.panda;
    const { pet } = petsLib.buy(g, 'an', 'panda', { color: 'hong' }, noon);
    assert.deepStrictEqual([pet.kind, pet.color, pet.name, g.wallets.an.coins], ['panda', 'hong', 'Trúc', 0]);
    assert.strictEqual(petsLib.viewPets(g, 'an').pets[0].kind, 'panda');
    // Capybara là bé đắt nhất shop
    assert.strictEqual(Math.max(...Object.values(prices)), prices.capybara);
    g.wallets.an.coins = prices.capybara;
    assert.strictEqual(petsLib.buy(g, 'an', 'capybara', { color: 'tim' }, noon).pet.color, 'nau');
});

const flowersLib = require('../flowers');

test('vườn hoa: mua hạt là gieo, tưới có giờ nghỉ, nở thì hái, xu về người gieo', () => {
    const HOUR = 3600000;
    const g = gardenLib.createGarden(null);
    const rose = flowersLib.FLOWER_KINDS.rose;
    assert.ok(rose.reward > rose.price);
    g.wallets.an = { coins: rose.price, food: 0, treats: 0 };
    const { flower } = petsLib.buy(g, 'an', 'seed-rose', {}, noon);
    assert.strictEqual(g.wallets.an.coins, 0);
    assert.strictEqual(petsLib.viewPets(g, 'an', u => u, noon).flowers[0].stageName, 'Hạt mới gieo');
    assert.match(flowersLib.pick(g, flower.id).error, /chưa nở/);

    let t = noon;
    assert.ok(!flowersLib.water(g, flower.id, t).error);
    assert.match(flowersLib.water(g, flower.id, t + HOUR).error, /phút nữa/);   // 2 tiếng một lần
    for (let i = 1; i < rose.waters; i++) {
        t += 2 * HOUR;
        const r = flowersLib.water(g, flower.id, t);
        assert.ok(!r.error);
        assert.strictEqual(r.bloomed, i === rose.waters - 1);
    }
    assert.strictEqual(petsLib.viewPets(g, 'an', u => u, t).flowers[0].stage, 3);
    assert.match(flowersLib.water(g, flower.id, t + 3 * HOUR).error, /nở rồi/);

    const picked = flowersLib.pick(g, flower.id);              // ai hái cũng được, xu về người gieo
    assert.deepStrictEqual([picked.owner, picked.reward, g.wallets.an.coins], ['an', rose.reward, rose.reward]);
    assert.strictEqual(g.flowers.length, 0);
    assert.ok(flowersLib.water(g, 'khong-co').error);

    // Hết chậu thì không mua hạt được, và không bị trừ xu
    g.wallets.an.coins = 10000;
    for (let i = 0; i < flowersLib.MAX_FLOWERS; i++) assert.ok(!petsLib.buy(g, 'an', 'seed-daisy').error);
    const before = g.wallets.an.coins;
    assert.match(petsLib.buy(g, 'an', 'seed-daisy').error, /chậu/);
    assert.strictEqual(g.wallets.an.coins, before);

    // Dữ liệu cũ chưa có vườn hoa vẫn đọc được
    assert.deepStrictEqual(gardenLib.createGarden({ growth: 3 }).flowers, []);
});

const listeningLib = require('../listening');

test('đoán ca sĩ từ tên kênh và tiêu đề', () => {
    const { artistOf } = listeningLib;
    assert.strictEqual(artistOf('Chạy Ngay Đi', 'Sơn Tùng M-TP - Topic'), 'Sơn Tùng M-TP');
    assert.strictEqual(artistOf('SƠN TÙNG M-TP | ĐỪNG LÀM TRÁI TIM ANH ĐAU | OFFICIAL MV', 'Sơn Tùng M-TP Official'), 'Sơn Tùng M-TP');
    assert.strictEqual(artistOf('Nàng Thơ | Hoàng Dũng | Official MV', 'Hoàng Dũng'), 'Hoàng Dũng');
    assert.strictEqual(artistOf('Adele - Hello', 'AdeleVEVO'), 'Adele');
    assert.strictEqual(artistOf('Đen ft. MIN - Bài Này Chill Phết (lyrics)', 'Kênh Lời Nhạc'), 'Đen');
    assert.strictEqual(artistOf('Video YouTube (dQw4w9WgXcQ)'), '');
    assert.strictEqual(artistOf('Một bài nào đó', 'Moon in Libra'), '');               // kênh đăng lại, không phải ca sĩ
    assert.strictEqual(artistOf('Đen - Bài Này Chill Phết', 'moon in libra'), 'Đen');
});

test('lịch sử nghe: bài của ngày, dọn bài nghe lướt, đêm khuya nhất', () => {
    const data = listeningLib.createListening(null, noon);
    const a = { ...song(1), artist: 'Đen' };
    const b = { ...song(2), artist: 'MIN' };
    listeningLib.record(data, a, 50, true, noon);
    assert.strictEqual(listeningLib.songOfDay(data, '2026-01-10'), null);       // chưa đủ 1 phút
    listeningLib.record(data, a, 130, true, noon);
    listeningLib.record(data, b, 20, true, noon);
    listeningLib.record(data, { ...b, by: 'an' }, 9999, false, noon);                            // nghe một mình không tính
    assert.deepStrictEqual(listeningLib.songOfDay(data, '2026-01-10'), { id: a.id, title: 'Bài 1', artist: 'Đen', minutes: 3 });

    const late = Date.UTC(2026, 0, 10, 19, 14);     // 02:14 ngày 11 giờ VN
    listeningLib.record(data, a, 60, true, late);
    listeningLib.record(data, b, 60, true, Date.UTC(2026, 0, 11, 16, 0));       // 23:00 thì chưa khuya bằng
    listeningLib.record(data, b, 60, true, Date.UTC(2026, 0, 12, 1, 0));        // 8h sáng không phải là đêm
    assert.strictEqual(data.late['2026'].at, late);
    assert.deepStrictEqual(Object.keys(data.days['2026-01-10']), [a.id]);       // bài nghe 20 giây bị bỏ

    // Quá 30 ngày thì bỏ lịch sử nghe một mình, giữ lịch sử nghe chung
    listeningLib.record(data, a, 60, true, noon + 40 * DAY);
    assert.deepStrictEqual(data.picks, {});
    assert.ok(data.days['2026-01-10']);
    // Lưu rồi tải lại vẫn như cũ
    assert.deepStrictEqual(listeningLib.createListening(JSON.parse(JSON.stringify(data)), noon + 90 * DAY), data);
});

test('gu nhạc của bé: đủ 20 phút, chỉ tính từ ngày về nhà và 30 ngày gần nhất', () => {
    const data = listeningLib.createListening(null, noon);
    const pet = { id: 'abc', owner: 'an', born: noon };
    listeningLib.record(data, { ...song(1), artist: 'Đen', by: 'an' }, 19 * 60, true, noon);
    assert.strictEqual(listeningLib.tasteOf(data, pet, noon), null);
    listeningLib.record(data, { ...song(2), artist: 'ĐEN', by: 'an' }, 60, false, noon);
    assert.deepStrictEqual(listeningLib.tasteOf(data, pet, noon), { artist: 'Đen', minutes: 20, songs: [song(1).id, song(2).id] });
    assert.strictEqual(listeningLib.tasteOf(data, { id: 'moi', owner: 'an', born: noon + DAY }, noon + DAY), null);
    assert.strictEqual(listeningLib.tasteOf(data, pet, noon + 31 * DAY), null);
});

test('xoá gu của bé: quên nhạc cũ kể cả hôm nay, lịch sử nghe vẫn còn', () => {
    const data = listeningLib.createListening(null, noon);
    const pet = { id: 'abc', owner: 'an', born: noon - DAY };
    const s = { ...song(1), artist: 'Đen', by: 'an' };
    listeningLib.record(data, s, 1800, true, noon - DAY);
    listeningLib.record(data, s, 1000, true, noon);
    listeningLib.record(data, s, 1000, false, noon);
    listeningLib.resetTaste(data, pet, noon);
    assert.strictEqual(listeningLib.tasteOf(data, pet, noon), null);
    assert.ok(listeningLib.tasteOf(data, { id: 'khac', owner: 'an', born: noon - DAY }, noon));      // bé khác không đổi
    assert.strictEqual(data.days['2026-01-10'][s.id], 1000);
    listeningLib.record(data, s, 600, true, noon);
    listeningLib.record(data, s, 540, false, noon);
    assert.strictEqual(listeningLib.tasteOf(data, pet, noon), null);                    // mới 19 phút
    listeningLib.record(data, s, 60, true, noon + DAY);
    assert.strictEqual(listeningLib.tasteOf(data, pet, noon + DAY).minutes, 20);
});

test('kênh đăng lại đã lỡ ghi làm ca sĩ thì bé không mê, tổng kết không tính', () => {
    const data = listeningLib.createListening(null, noon);
    const pet = { id: 'abc', owner: 'an', born: noon };
    listeningLib.record(data, { ...song(1), artist: 'moon in libra', by: 'an' }, 3600, true, noon);
    assert.strictEqual(listeningLib.tasteOf(data, pet, noon), null);
    const r = listeningLib.recap(data, gardenLib.createGarden(null), '2026', undefined, noon);
    assert.deepStrictEqual([r.minutes, r.topSongs[0].artist, r.topArtists], [60, '', []]);
    data.songs[song(1).id] = { title: 'Olivia Rodrigo 2026 Playlist 🌸', artist: '𝙼𝚘𝚘𝚗 𝙸𝚗 𝙻𝚒𝚋𝚛𝚊', by: 'an' };     // tên kênh viết bằng ký tự kiểu
    assert.strictEqual(listeningLib.tasteOf(data, pet, noon).artist, 'Olivia Rodrigo');
    assert.strictEqual(listeningLib.artistOf('Nhạc chill', '𝙼𝚘𝚘𝚗 𝙸𝚗 𝙻𝚒𝚋𝚛𝚊'), '');
    data.songs[song(1).id].title = 'MIN - Bài 1';
    assert.strictEqual(listeningLib.tasteOf(data, pet, noon).artist, 'MIN');
});

test('bé của ai thì mê theo nhạc người đó chọn, lịch sử cũ được chia lại', () => {
    const data = listeningLib.createListening(null, noon);
    const mine = { id: 'a', owner: 'an', born: noon };
    const theirs = { id: 'b', owner: 'binh', born: noon };
    listeningLib.record(data, { ...song(1), artist: 'Đen', by: 'an' }, 1800, true, noon);
    assert.strictEqual(listeningLib.tasteOf(data, theirs, noon), null);
    listeningLib.record(data, { ...song(2), artist: 'MIN', by: 'binh' }, 5400, true, noon);
    listeningLib.record(data, { ...song(3), artist: 'Lạ' }, 9000, true, noon);       // khách thêm thì không tính cho bé nào
    assert.strictEqual(listeningLib.tasteOf(data, mine, noon).artist, 'Đen');
    assert.strictEqual(listeningLib.tasteOf(data, theirs, noon).artist, 'MIN');

    const { picks, ...old } = JSON.parse(JSON.stringify(data));
    old.alone = { '2026-01-10': { [song(1).id]: 600 } };
    const moved = listeningLib.createListening(old, noon, new Map([[song(1).id, 'an'], [song(2).id, 'binh']]));
    assert.strictEqual(listeningLib.tasteOf(moved, mine, noon).minutes, 40);
    assert.strictEqual(listeningLib.tasteOf(moved, theirs, noon).artist, 'MIN');
    assert.ok(!('alone' in moved));

    const room = new Room(() => noon);
    room.add(song(1), 'An', 'an');
    room.add(song(2), 'An', 'an');
    assert.ok(!('by' in room.playback().current) && !('by' in room.queueState().queue[0]));     // không lộ tên đăng nhập
    assert.strictEqual(room.snapshot().queue[0].by, 'an');
});

test('tổng kết năm: cộng đúng năm, ảnh nhiều cảm xúc lên trước', () => {
    const data = listeningLib.createListening(null, noon);
    const garden = gardenLib.createGarden(null);
    listeningLib.record(data, { ...song(1), artist: 'Đen' }, 3600, true, noon - 30 * DAY);     // năm 2025
    listeningLib.record(data, { ...song(1), artist: 'Đen' }, 1200, true, noon);
    listeningLib.record(data, { ...song(2), artist: 'MIN' }, 2400, true, noon + DAY);
    gardenLib.writeDiary(garden, 'an', { note: 'a', photo: 'p1' }, noon);
    gardenLib.writeDiary(garden, 'binh', { note: 'b', photo: 'p2' }, noon + 1000);
    gardenLib.reactDiary(garden, 'binh', { date: '2026-01-10', at: noon, type: 'love' });
    const r = listeningLib.recap(data, garden, '2026', u => u.toUpperCase(), noon + DAY);
    assert.strictEqual(r.minutes, 60);
    assert.strictEqual(r.days, 2);
    assert.deepStrictEqual(r.years, ['2026', '2025']);
    assert.deepStrictEqual(r.topSongs.map(s => [s.title, s.minutes]), [['Bài 2', 40], ['Bài 1', 20]]);
    assert.deepStrictEqual(r.topArtists.map(a => a.artist), ['MIN', 'Đen']);
    assert.deepStrictEqual(r.longest, { date: '2026-01-11', minutes: 40 });
    assert.deepStrictEqual(r.photos.map(p => [p.photo, p.name, p.hearts]), [['p1', 'AN', 1], ['p2', 'BINH', 0]]);
    assert.strictEqual(listeningLib.recap(data, garden, '2025', undefined, noon).minutes, 60);
    assert.strictEqual(listeningLib.recap(data, garden, '1999', undefined, noon).year, '2026');
});

test('nghe chung qua socket: cần 2 tài khoản, bé xin bài và được chiều', async () => {
    const { io, log, connect } = fakeServer();
    let time = noon;
    const saves = [];
    const room = new Room(() => time);
    room.mode = 'couple';
    const { tick } = attachHandlers({ io, room, youtube: {}, hasKey: false, now: () => time,
        savedGarden: { pets: [{ id: 'be1', kind: 'dog', color: 'vang', name: 'Cún', owner: 'an', born: noon, xp: 0, full: 80, fullAt: noon, happy: 50, happyAt: noon, played: {} }] },
        saveListening: d => saves.push(JSON.parse(JSON.stringify(d))) });
    const lastOf = (event, target) => log.findLast(e => e.event === event && (!target || e.target === target))?.data;
    const run = seconds => { for (let i = 0; i < seconds; i += 15) { time += 15000; tick(); } };
    assert.strictEqual(saves.length, 1);            // nhớ ngày bắt đầu ghi

    const enter = (sid, username) => {
        const send = connect(sid);
        send('register', { username, password: 'matkhau', displayName: username });
        send('join', { token: lastOf('authResult', sid).token, clientId: sid });
        return send;
    };
    const a = enter('a', 'an');
    room.add({ ...song(1), artist: 'Đen' }, 'An', 'an');
    room.add({ ...song(2), artist: 'Đen' }, 'An', 'an');
    run(300);
    assert.deepStrictEqual(saves.at(-1).days, {});              // mới có một mình An
    const guest = connect('k');
    guest('join', { name: 'Khách', clientId: 'k' });
    run(60);
    assert.deepStrictEqual(saves.at(-1).days, {});              // khách không tính
    const b = enter('b', 'binh');
    run(240);
    assert.strictEqual(saves.at(-1).days['2026-01-10'][song(1).id], 240);
    a('diarySave', { note: 'Hôm nay vui' });
    assert.strictEqual(lastOf('garden', 'b').diary[0].song.title, 'Bài 1');
    // Người viết tự chọn: ẩn, bài khác, hoặc về tự động
    const settle = () => new Promise(r => setImmediate(r));
    a('diarySave', { note: 'Hôm nay vui', song: 'none' });
    assert.ok(!('song' in lastOf('garden', 'b').diary[0]));
    a('diarySave', { note: 'Sửa chữ thôi' });
    assert.strictEqual(lastOf('garden', 'a').diary[0].songPick, 'none');        // không gửi thì giữ lựa chọn cũ
    a('diarySave', { note: 'Hôm nay vui', song: 'https://youtu.be/dQw4w9WgXcQ' });
    await settle();
    assert.deepStrictEqual(lastOf('garden', 'b').diary[0].song, { id: 'dQw4w9WgXcQ', title: 'Video YouTube (dQw4w9WgXcQ)', picked: true });
    a('diarySave', { note: 'Hôm nay vui', song: 'linh tinh' });
    await settle();
    assert.match(lastOf('problem', 'a'), /Link bài hát/);
    a('diarySave', { note: 'Hôm nay vui', song: null });
    assert.strictEqual(lastOf('garden', 'b').diary[0].song.title, 'Bài 1');
    assert.strictEqual(lastOf('petAsk'), undefined);            // bé chưa có gu

    room.setPlayback(room.turn, false, 0);
    run(600);
    b('recapGet', {});
    assert.strictEqual(lastOf('recap', 'b').minutes, 4);        // tạm dừng thì không tính
    guest('recapGet', {});
    assert.match(lastOf('problem', 'k'), /Tạo tài khoản/);

    room.setPlayback(room.turn, true, 0);
    run(900);
    assert.strictEqual(lastOf('garden', 'a').pets[0].taste, null);
    a('gardenGet');
    assert.strictEqual(lastOf('garden', 'a').pets[0].taste.artist, 'Đen');
    assert.strictEqual(lastOf('petAsk'), undefined);            // bài ruột đang nằm sẵn trong hàng đợi

    room.clearQueue();
    listeningAdd(room);
    run(15);
    const ask = lastOf('petAsk');
    assert.strictEqual(ask.song.title, 'Bài 1');
    guest('petTasteReset', { id: 'be1' });
    assert.match(lastOf('problem', 'k'), /Tạo tài khoản/);
    assert.ok(lastOf('garden', 'a').pets[0].taste);
    guest('petAskGrant', { petId: 'be1' });
    assert.match(lastOf('problem', 'k'), /Tạo tài khoản/);
    b('petAskGrant', { petId: 'be1' });
    assert.strictEqual(lastOf('petAsk'), null);
    assert.deepStrictEqual([room.queue.at(-1).title, room.queue.at(-1).addedBy], ['Bài 1', 'Cún']);
    a('petAskGrant', { petId: 'be1' });
    assert.match(lastOf('problem', 'a'), /hết xin/);
    assert.strictEqual(room.queue.filter(v => v.title === 'Bài 1').length, 1);
    a('petTasteReset', { id: 'be1' });
    assert.strictEqual(lastOf('garden', 'b').pets[0].taste, null);
});

// Chuyển sang một bài lạ để bài ruột của bé không còn đang phát
function listeningAdd(room) {
    room.add({ id: 'video000009', title: 'Lạ - Bài lạ', artist: 'Lạ' }, 'An');
    room.dropCurrent(room.turn);
}

test('ảnh tạm trong chat: tự xoá đúng giờ, không lưu lại, người gửi xoá sớm được', async () => {
    const { io, log, connect } = fakeServer();
    let time = noon;
    const saved = [];
    const replaced = [];
    const shots = createPhotos();
    const { tick } = attachHandlers({ io, room: new Room(() => time), youtube: {}, hasKey: false, now: () => time, shots, adminPassword: 'sep',
        saveMessage: m => saved.push(m), replaceMessages: l => replaced.push([...l]) });
    const last = (event, target) => log.findLast(e => e.event === event && (!target || e.target === target))?.data;
    const a = connect('a');
    a('join', { name: 'An', clientId: 'a' });
    const b = connect('b');
    b('join', { name: 'Bình', clientId: 'b', adminPassword: 'sep' });

    a('chat', { photo: 'data:image/png;base64,AAAA' });
    assert.match(last('problem', 'a'), /Ảnh không hợp lệ/);
    a('chat', { photo: jpeg(), minutes: 15, text: 'nè' });
    const first = last('chat', 'b');
    assert.deepStrictEqual([first.message, first.shot.until - time], ['nè', 15 * 60000]);
    a('chat', { photo: jpeg(), minutes: 9999 });
    const second = last('chat', 'b');
    assert.strictEqual(second.shot.until - time, 30 * 60000);
    b('chat', 'tin thường');
    assert.deepStrictEqual(saved.map(m => m.message), ['tin thường']);          // tin có ảnh tạm không được lưu bền

    time += 15 * 60000 - 1; tick();
    assert.ok(await shots.get(first.shot.photo));
    time += 1; tick();
    assert.strictEqual(await shots.get(first.shot.photo), null);
    assert.strictEqual(last('messageDeleted'), first.id);
    assert.ok(await shots.get(second.shot.photo));
    const c = connect('c');
    c('join', { name: 'Chi', clientId: 'c' });
    assert.deepStrictEqual(last('history', 'c').map(m => m.message), ['', 'tin thường']);

    c('deleteMessage', second.id);
    assert.match(last('problem', 'c'), /Chỉ Admin/);
    b('deleteMessage', last('history', 'c')[1].id);
    assert.deepStrictEqual(replaced.at(-1), []);
    a('deleteMessage', second.id);
    assert.strictEqual(await shots.get(second.shot.photo), null);
});

test('sân theo mùa: đúng Noel, giao thừa, Tết', () => {
    const { seasonOf, SEASONS } = require('../public/season');
    const cases = { '2026-12-23': 'noel', '2026-12-31': 'newyear', '2027-01-02': 'newyear', '2027-01-10': 'winter', '2027-01-16': 'tet', '2027-02-16': 'tet',
        '2027-02-17': 'spring', '2027-07-01': 'summer', '2027-10-01': 'autumn', '2040-02-01': 'spring' };
    for (const [date, season] of Object.entries(cases)) {
        assert.strictEqual(seasonOf(date), season, date);
        assert.ok(SEASONS[season]);
        assert.equal(Boolean(SEASONS[season].fireworks), ['newyear', 'tet'].includes(season));
    }
});

test('các bé thân nhau dần theo thời gian hai người cùng ở phòng', () => {
    const g = gardenLib.createGarden(null);
    g.pets.push({ id: 'b', name: 'Bé Dâu' }, { id: 'a', name: 'Chill' });
    assert.deepStrictEqual(petsLib.growBonds(g, 29 * 60), []);
    assert.deepStrictEqual(petsLib.growBonds(g, 60), [{ a: 'Bé Dâu', b: 'Chill', name: 'Bạn mới' }]);
    const [bond] = petsLib.viewBonds(gardenLib.createGarden(JSON.parse(JSON.stringify(g))));
    assert.deepStrictEqual([bond.level, bond.minutes, bond.next.name], [1, 30, 'Bạn thân']);
    petsLib.growBonds(g, 40 * 3600);
    assert.strictEqual(petsLib.viewBonds(g)[0].next, null);
});

const pushSub = (n, host = 'fcm.googleapis.com') => ({ endpoint: `https://${host}/fcm/send/${n}`, keys: { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) } });

test('thông báo: chỉ nhận địa chỉ của hãng, máy hết hạn thì bỏ, khoá giữ nguyên', async () => {
    const { createPush } = require('../push');
    let saved;
    let fail = null;
    const push = createPush(null, { save: d => { saved = JSON.parse(JSON.stringify(d)); }, deliver: async () => { if (fail) throw Object.assign(new Error('x'), { statusCode: fail }); } });
    for (const bad of [null, {}, pushSub(1, 'localhost'), pushSub(1, 'fcm.googleapis.com.evil.com'), { ...pushSub(1), endpoint: 'http://fcm.googleapis.com/x' }, { ...pushSub(1), keys: {} }])
        assert.strictEqual(push.subscribe('an', bad), null);
    push.subscribe('an', pushSub(1));
    push.subscribe('binh', pushSub(1));                 // cùng một máy đổi tài khoản
    assert.deepStrictEqual(push.accounts(), ['binh']);
    assert.strictEqual(createPush(saved).publicKey, push.publicKey);
    await push.send('binh', { title: 'x' }, 60);
    assert.deepStrictEqual(push.accounts(), ['binh']);
    fail = 410;
    await push.send('binh', { title: 'x' }, 60);
    assert.deepStrictEqual(push.accounts(), []);
});

test('thông báo khi người kia vào phòng và nhắc tưới cây lúc 20h', () => {
    const { createPush } = require('../push');
    const { io, connect, log } = fakeServer();
    let time = Date.parse('2026-12-23T05:00:00Z');      // 12h trưa giờ Việt Nam
    const sent = [];
    const push = createPush(null, { deliver: async (sub, body) => { sent.push([sub.endpoint.at(-1), JSON.parse(body).title]); } });
    const { tick } = attachHandlers({ io, room: new Room(() => time), youtube: {}, hasKey: false, now: () => time, push,
        savedGarden: { people: { an: { last: '2026-12-22', streak: 6, total: 6 }, binh: { last: '2026-12-23', streak: 2, total: 2 } } } });
    const login = (id, username) => {
        const send = connect(id);
        send('register', { username, password: 'matkhau', displayName: username });
        send('join', { token: log.findLast(e => e.event === 'authResult' && e.target === id).data.token, clientId: id });
        return send;
    };
    const run = ms => { for (let i = 0; i < ms; i += 15000) { time += 15000; tick(); } };

    const a = login('a', 'an');
    a('pushOn', { sub: pushSub(1), fresh: true });
    assert.deepStrictEqual(sent.splice(0), [['1', 'Đã bật thông báo 🔔']]);
    a('disconnect');
    run(10 * 60000);
    const b = login('b', 'binh');
    b('pushOn', { sub: pushSub(2) });
    run(15000);
    assert.deepStrictEqual(sent, []);                   // chờ 20 giây cho chắc
    run(15000);
    assert.deepStrictEqual(sent.splice(0), [['1', 'binh đang ở trong phòng nè 🎧']]);
    b('disconnect');
    run(60000);
    connect('b2')('join', { name: 'Khách', clientId: 'k' });     // khách vào thì không báo
    run(60000);
    assert.deepStrictEqual(sent, []);

    time = Date.parse('2026-12-23T12:59:00Z'); tick();
    assert.deepStrictEqual(sent, []);
    time = Date.parse('2026-12-23T13:00:00Z'); tick(); tick();
    assert.deepStrictEqual(sent.splice(0), [['1', 'Chuỗi 6 ngày sắp mất rồi 🔥']]);     // Bình tưới rồi nên không nhắc
});

test('vẽ chung: người kia thấy nét ngay, chỉ bỏ được nét của mình, dọn rồi lấy lại được', () => {
    const { io, connect, log } = fakeServer();
    let time = noon;
    const saved = [];
    const { tick } = attachHandlers({ io, room: new Room(() => time), youtube: {}, hasKey: false, now: () => time, saveBoard: b => saved.push(JSON.parse(JSON.stringify(b))) });
    const got = (event, target) => log.filter(e => e.event === event && e.target === target).map(e => e.data);
    const a = connect('a');
    a('join', { name: 'An', clientId: 'a' });
    const b = connect('b');
    b('join', { name: 'Bình', clientId: 'b' });
    const line = (id, extra) => ({ id, c: '#EF4444', w: 10, p: [10, 20], ...extra });

    a('drawStart', line('net-01'));                     // chưa mở bảng thì không vẽ được
    a('drawGet'); b('drawGet');
    assert.deepStrictEqual(got('drawState', 'b')[0], { strokes: [], canRestore: false });
    assert.deepStrictEqual(got('drawPeople', 'room').at(-1), ['An', 'Bình']);

    for (const bad of [null, {}, line('x'), line('net-01', { c: 'red' }), line('net-01', { p: [1] }), line('net-01', { p: ['a', 2] }), line('net-01', { p: Array(602).fill(1) })]) a('drawStart', bad);
    assert.strictEqual(got('drawStroke', 'b').length, 0);
    a('drawStart', line('net-01', { p: [-5, 2000], w: 999 }));
    assert.deepStrictEqual(got('drawStroke', 'b'), [{ id: 'net-01', c: '#ef4444', w: 120, p: [0, 1000], name: 'An' }]);
    assert.strictEqual(got('drawStroke', 'a').length, 0);       // nét của mình không gửi ngược lại
    b('drawPoints', { id: 'net-01', p: [1, 1] });               // không nối được vào nét của người khác
    assert.strictEqual(got('drawPoints', 'a').length, 0);
    a('drawPoints', { id: 'net-01', p: [30, 40] });
    assert.deepStrictEqual(got('drawPoints', 'b'), [{ id: 'net-01', p: [30, 40], name: 'An' }]);

    b('drawUndo');
    assert.match(got('problem', 'b').at(-1), /chưa có nét/);
    b('drawStart', line('net-02'));
    a('drawUndo');
    assert.deepStrictEqual(got('drawUndone', 'b'), ['net-01']);
    b('drawClear');
    assert.deepStrictEqual(got('drawState', 'a').at(-1), { strokes: [], canRestore: true });
    a('drawRestore');
    assert.deepStrictEqual(got('drawState', 'a').at(-1).strokes.map(s => s.id), ['net-02']);

    assert.strictEqual(saved.length, 0);
    time += 2 * 60000; tick();
    assert.strictEqual(saved.length, 1);
    a('drawStart', line('net-03'));
    a('disconnect');
    b('drawLeave');                                             // người cuối rời bảng thì lưu luôn
    assert.deepStrictEqual(saved.at(-1).strokes.map(s => s.id), ['net-02', 'net-03']);

    const again = require('../board').createBoard(saved.at(-1));
    assert.strictEqual(again.view().strokes.length, 2);
    let error;
    for (let i = 0; i < 300 && !error; i++) error = again.start('a', line(`day-${i}xx`, { p: Array(600).fill(5) })).error;
    assert.match(error, /đầy/);
});

test('chuyển bài giữa chừng thì chừa 1,5 giây để hạ nhỏ, bài hết tự nhiên thì chuyển ngay', () => {
    let time = 0;
    const room = new Room(() => time);
    for (const id of ['a', 'b', 'c']) room.add({ id, title: id }, 'An');
    time = 60000;
    room.next(room.turn, { fade: true });
    assert.strictEqual(room.playback().time, -1.5);
    time += 500;
    room.next(room.turn, { fade: true });               // bấm tiếp khi đang hạ thì không chờ thêm
    assert.strictEqual(room.playback().time, -1);
    assert.strictEqual(room.snapshot().time, 0);
    time += 31000;
    assert.strictEqual(room.position(), 30);
    room.next(room.turn);
    assert.strictEqual(room.position(), 0);
    room.setPlayback(room.turn, false, 5);
    room.next(room.turn, { fade: true });               // đang tạm dừng thì không có gì để hạ
    assert.strictEqual(room.position(), 0);
});

test('vẽ đoán: từ tiếng Việt không trùng đáp án, gõ không dấu vẫn đúng', () => {
    const { createGuess, answerKey, WORDS, PICK_MS, DRAW_MS, REVEAL_MS, AWAY_MS } = require('../guess');
    assert.strictEqual(new Set(WORDS.map(answerKey)).size, WORDS.length);
    assert.strictEqual(answerKey('Con  Mèo'), answerKey('meo'));
    assert.strictEqual(answerKey('đèn lồng'), 'denlong');

    let time = 0;
    const both = new Set(['a', 'b']);
    const game = createGuess([{ key: 'a', name: 'An' }, { key: 'b', name: 'Bình' }], 2, { now: () => time, random: () => 0 });
    assert.strictEqual(game.view('b').choices, null);
    assert.strictEqual(game.view('a').choices.length, 3);
    assert.strictEqual(game.pick('b', 0), false);
    assert.strictEqual(game.pick('a', 9), false);
    assert.strictEqual(game.pick('a', game.view('a').choices.findIndex(w => answerKey(w).length >= 3)), true);
    const word = game.view('a').word;
    assert.strictEqual(game.view('b').word, null);
    assert.ok(!JSON.stringify(game.view('b')).includes(word));
    assert.strictEqual(game.view('b').mask.replace(/[_ ]/g, ''), '');
    assert.strictEqual(game.guess('a', word), null);                // người vẽ không được đoán
    assert.strictEqual(game.guess('b', 'zzzz'), 'wrong');
    assert.strictEqual(game.guess('b', word + 'x'), 'close');
    time += DRAW_MS * 0.6;
    assert.strictEqual(game.tick(both), true);                      // quá nửa giờ thì lộ một chữ
    assert.strictEqual(game.view('b').mask.replace(/[_ ]/g, '').length, 1);
    assert.strictEqual(game.guess('b', answerKey(word)), 'right');
    assert.strictEqual(game.phase, 'reveal');
    assert.deepStrictEqual(game.view('b').players.map(p => p.score), [26, 52]);

    time += REVEAL_MS; game.tick(both);
    assert.strictEqual(game.view('b').mine, true);
    time += PICK_MS; game.tick(both);                               // không chọn thì máy chọn giúp
    assert.strictEqual(game.phase, 'draw');
    time += DRAW_MS; game.tick(both);
    assert.strictEqual(game.phase, 'reveal');
    time += REVEAL_MS; game.tick(both);
    assert.strictEqual(game.view('a').round, 2);

    game.tick(new Set(['a']));
    time += AWAY_MS - 1; game.tick(new Set(['a']));
    assert.notStrictEqual(game.phase, 'end');                       // rớt mạng chút xíu thì vẫn chờ
    time += 1; game.tick(new Set(['a']));
    assert.strictEqual(game.phase, 'end');
});

test('vẽ đoán: chỉ người tới lượt vẽ được, chơi xong tranh vẽ chung còn nguyên', () => {
    const { io, connect, log } = fakeServer();
    let time = noon;
    const { guessTick } = attachHandlers({ io, room: new Room(() => time), youtube: {}, hasKey: false, now: () => time });
    const last = (event, target) => log.filter(e => e.event === event && e.target === target).at(-1)?.data;
    const send = { a: connect('a'), b: connect('b') };
    for (const id of ['a', 'b']) send[id]('join', { name: id.toUpperCase(), clientId: id });
    const line = id => ({ id, c: '#000000', w: 5, p: [1, 1] });

    send.a('drawGet');
    send.a('drawStart', line('chung-1'));
    send.a('guessStart', { rounds: 2 });
    assert.match(last('problem', 'a'), /ít nhất 2 người/);
    send.b('drawGet');
    send.b('guessStart', { rounds: 2 });
    assert.deepStrictEqual(last('drawState', 'a').strokes, []);
    for (let turn = 0; turn < 4; turn++) {
        const [me, other] = last('guessState', 'a').mine ? ['a', 'b'] : ['b', 'a'];
        assert.strictEqual(last('guessState', other).choices, null);
        send[me]('drawStart', line(`som-${turn}xx`));
        send[me]('guessPick', { index: 0 });
        send[other]('drawStart', line(`lau-${turn}xx`));
        send[me]('drawStart', line(`ve-${turn}xxx`));
        assert.strictEqual(last('drawStroke', other).id, `ve-${turn}xxx`);
        const { word } = last('guessState', me);
        send[me]('guessTry', word);
        send[other]('guessTry', word);
        assert.deepStrictEqual(last('guessSaid', me), { name: other.toUpperCase(), kind: 'right' });
        time += 6000; guessTick();
    }
    assert.strictEqual(last('guessState', 'a').phase, 'end');
    assert.ok(!log.some(e => e.event === 'drawStroke' && /^(lau|som)/.test(e.data.id)));
    send.a('guessStop');
    assert.strictEqual(last('guessState', 'b'), null);
    assert.deepStrictEqual(last('drawState', 'b').strokes.map(s => s.id), ['chung-1']);
});

test('admin thả bé thử cấp tối đa: không lưu, không ra xu, người thường không thả được', () => {
    const { io, log, connect } = fakeServer();
    const saves = [];
    attachHandlers({ io, room: new Room(), youtube: {}, hasKey: false, now: () => noon, adminPassword: 'boss-pass',
        saveGarden: g => saves.push(JSON.stringify(g)) });
    const last = (event, target) => log.findLast(e => e.event === event && e.target === target)?.data;
    const a = connect('a');
    a('register', { username: 'an', password: 'matkhau', displayName: 'An' });
    a('join', { token: last('authResult', 'a').token, clientId: 'a' });
    a('adminTestPet', { kind: 'fox' });
    assert.match(last('problem', 'a'), /Chỉ Admin/);
    const boss = connect('boss');
    boss('join', { name: 'Sếp', clientId: 'x', adminPassword: 'boss-pass' });
    boss('adminTestPet', { kind: '__proto__' });
    assert.match(last('problem', 'boss'), /Chọn loại bé/);

    const before = saves.length;
    boss('adminTestPet', { kind: 'fox', color: 'bac' });
    boss('adminTestPet', { kind: 'cat', level: 5 });
    let [fox, cat] = last('garden', 'a').pets;
    assert.deepStrictEqual([fox.level, fox.levelName, fox.color, fox.test, fox.owner], [9, 'Huyền thoại', 'bac', true, 'Sếp']);
    assert.strictEqual(cat.level, 5);
    assert.strictEqual(last('garden', 'a').bonds[0].name, 'Tri kỷ');

    const wallet = last('garden', 'a').wallet;
    for (const action of ['play', 'play', 'feed', 'feed', 'treat']) a('petCare', { id: fox.id, action });
    a('petWear', { id: fox.id, slot: 'glasses', on: true });
    assert.strictEqual(last('petCared', 'a').action, 'treat');
    assert.strictEqual(log.filter(e => e.event === 'petCared').length, 5);
    assert.deepStrictEqual(last('garden', 'a').wallet, wallet);
    assert.deepStrictEqual(last('garden', 'a').pets[0].wear, { glasses: true });
    boss('adminTestLevel', { id: fox.id, level: 0 });
    boss('adminTestLevel', { id: fox.id, level: 99 });
    assert.strictEqual(last('garden', 'a').pets[0].level, 0);

    boss('adminTestPet', { kind: 'dog' });
    boss('adminTestPet', { kind: 'dog' });
    assert.match(last('problem', 'boss'), /tối đa 3/);
    boss('adminTestClear', { id: fox.id });
    assert.strictEqual(last('garden', 'a').pets.length, 2);
    boss('adminTestClear');
    assert.strictEqual(last('garden', 'a').pets.length, 0);
    assert.strictEqual(saves.length, before);
    assert.ok(!saves.some(s => s.includes('thu-')));
});

test('tin nhắn của Admin có vương miện, người thường không tự gắn được', () => {
    const { io, log, connect } = fakeServer();
    attachHandlers({ io, room: new Room(), youtube: {}, hasKey: false, adminPassword: 'boss-pass' });
    const a = connect('a');
    a('join', { name: 'An', clientId: 'a' });
    const boss = connect('boss');
    boss('join', { name: 'Sếp', clientId: 'x', adminPassword: 'boss-pass' });
    a('chat', { text: 'chào', admin: true });
    boss('chat', { text: 'hi' });
    const seen = log.filter(e => e.event === 'chat' && e.target === 'a').map(e => [e.data.name, Boolean(e.data.admin)]);
    assert.deepStrictEqual(seen, [['An', false], ['Sếp', true]]);
});

test('phụ kiện: cùng một chỗ chỉ mặc một món, món nào trong shop cũng vẽ được', () => {
    const petsLib = require('../pets');
    const g = gardenLib.createGarden({ wallets: { an: { coins: 5000, food: 0, treats: 0 } } });
    const { pet } = petsLib.buy(g, 'an', 'cat', {}, noon);
    const worn = () => petsLib.viewPets(g, 'an', u => u, noon).pets[0].wear;
    petsLib.buy(g, 'an', 'hat', { petId: pet.id });
    petsLib.buy(g, 'an', 'scarf', { petId: pet.id, color: 'tim' });
    petsLib.buy(g, 'an', 'beret', { petId: pet.id, color: 'la' });
    assert.deepStrictEqual(worn(), { scarf: 'tim', beret: 'la' });
    petsLib.wear(g, pet.id, 'hat', true);
    assert.deepStrictEqual(worn(), { hat: true, scarf: 'tim' });
    petsLib.wear(g, pet.id, 'hat', false);
    assert.deepStrictEqual(worn(), { scarf: 'tim' });

    const page = {};
    new Function('window', require('fs').readFileSync(require('path').join(__dirname, '../public/pet-art.js'), 'utf8'))(page);
    for (const kind of Object.keys(petsLib.PET_KINDS)) {
        const plain = page.petSvg(kind, '', 4, 'happy', {});
        for (const [slot, w] of Object.entries(petsLib.WEAR)) {
            for (const color of w.colors) assert.ok(page.WEAR_COLORS[color], color);
            const svg = page.petSvg(kind, '', 4, 'happy', { [slot]: w.colors[0] || true });
            assert.notStrictEqual(svg, plain, `${kind} ${slot}`);
            assert.doesNotMatch(svg, /undefined|NaN|false/);
        }
    }
});
