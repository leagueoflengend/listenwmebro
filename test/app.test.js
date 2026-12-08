const test = require('node:test');
const assert = require('node:assert');
const { Room } = require('../room');
const { attachHandlers, decodeEntities } = require('../handlers');
const { parseVideoId } = require('../public/youtube-id');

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

    send('join', { bad: true });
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
    send('join', 'An');
    for (let i = 0; i < 8; i++) await send('chat', `tin ${i}`);
    const chats = log.filter(e => e.event === 'chat');
    assert.strictEqual(chats.length, 5);
    assert.strictEqual(chats[0].data.name, 'An');
});
