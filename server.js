require('dotenv').config();
const path = require('path');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { google } = require('googleapis');
const { Room } = require('./room');
const { attachHandlers, HISTORY_SIZE } = require('./handlers');
const { createStore } = require('./store');
const { createGiphySearch } = require('./gifs');
const { createPhotos } = require('./photos');
const { createPush } = require('./push');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const key = process.env.YOUTUBE_API_KEY;
const youtube = google.youtube({ version: 'v3', auth: key });

// Bảo trì: đặt MAINTENANCE=1 thì mọi người chỉ thấy trang thông báo
if (process.env.MAINTENANCE === '1') {
    const fs = require('fs');
    const escape = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    const message = process.env.MAINTENANCE_MESSAGE || 'Phòng nghe nhạc đang được nâng cấp, quay lại sau ít phút nhé!';
    const page = fs.readFileSync(path.join(__dirname, 'maintenance.html'), 'utf8')
        .replace('{{MESSAGE}}', escape(message));
    app.use((req, res) => res.status(503).set('Retry-After', '600').type('html').send(page));
    // Chặn cả tab đang mở sẵn, không cho kết nối lại vào phòng
    io.use((socket, next) => next(new Error('Đang bảo trì')));
}
// Chỉ công khai thư mục public, mã server không bị tải về
app.use(express.static(path.join(__dirname, 'public')));

const password = process.env.ROOM_PASSWORD || '';
const adminPassword = process.env.ADMIN_PASSWORD || '';
const loveSince = process.env.LOVE_SINCE || '';
const giphyKey = process.env.GIPHY_API_KEY;
const gifSearch = giphyKey ? createGiphySearch(giphyKey) : null;

const { UPSTASH_REDIS_REST_URL: redisUrl, UPSTASH_REDIS_REST_TOKEN: redisToken } = process.env;
const store = redisUrl && redisToken
    ? createStore({ url: redisUrl, token: redisToken, size: HISTORY_SIZE })
    : null;

// Ảnh nhật ký: id ngẫu nhiên 24 ký tự, chỉ ai có link mới xem được
const photos = createPhotos({
    save: store?.savePhoto,
    load: store ? store.loadPhoto : undefined,
    remove: store?.deletePhoto,
    maxCached: store ? 100 : 500
});
app.get('/photo/:id', async (req, res) => {
    const buf = await photos.get(req.params.id);
    if (!buf) return res.status(404).end();
    res.set({
        'Content-Type': 'image/jpeg',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, max-age=31536000, immutable'
    }).send(buf);
});

// Ảnh tạm trong chat: chỉ nằm trong bộ nhớ, hết giờ là xoá hẳn, trình duyệt không được lưu lại
const shots = createPhotos();
app.get('/shot/:id', async (req, res) => {
    const buf = await shots.get(req.params.id);
    if (!buf) return res.status(404).end();
    res.set({ 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' }).send(buf);
});

async function start() {
    // Tải tin cũ xong mới nhận kết nối, để người vào sớm không thấy chat trống
    const room = new Room();
    if (store) {
        try { await store.retireTrialPair(); }
        catch (e) { console.error('Trial cleanup skipped:', e.name); }
    }
    if (store) room.restore(await store.loadRoom());
    // Không đọc được khoá cũ thì tạm tắt thông báo, tạo khoá mới sẽ làm các máy đã bật mất thông báo
    const savedPush = store ? await store.loadJson('push') : null;
    const push = store?.isBlocked('push') ? null : createPush(savedPush, {
        save: data => store?.saveJson('push', data),
        contact: process.env.RENDER_EXTERNAL_URL || undefined
    });
    attachHandlers({
        io, room, youtube, hasKey: Boolean(key), password, adminPassword, loveSince, gifSearch,
        savedPro: store ? await store.loadJson('adminPro') : null,
        savedBackup: store ? await store.loadJson('adminBackup') : null,
        savePro: data => store?.saveJson('adminPro', data),
        saveBackup: data => store?.saveJson('adminBackup', data),
        savedPresence: store ? await store.loadJson('presence') : [],
        savePresence: rows => store?.saveJson('presence', rows),
        savedMessages: store ? await store.load() : [],
        savedFavorites: store ? await store.loadFavorites() : [],
        saveMessage: store?.save,
        updateMessage: store?.updateMessage,
        replaceMessages: store?.replaceMessages,
        saveRoom: store?.saveRoom,
        saveFavorites: store?.saveFavorites,
        savedAccounts: store ? await store.loadJson('accounts') : null,
        savedGarden: store ? await store.loadJson('garden') : null,
        savedListening: store ? await store.loadJson('listening') : null,
        savedBoard: store ? await store.loadJson('board') : null,
        saveBoard: data => store?.saveJson('board', data),
        saveListening: data => store?.saveJson('listening', data),
        saveAccounts: data => store?.saveJson('accounts', data),
        saveGarden: data => store?.saveJson('garden', data),
        photos,
        shots,
        push
    });

    const port = process.env.PORT || 10000;
    server.listen(port, () => {
        console.log(`Listen With Me đang chạy: http://localhost:${port}`);
        if (!password) console.warn('Chưa đặt ROOM_PASSWORD: ai có link cũng vào được.');
        if (!key) console.warn('Chưa có YOUTUBE_API_KEY: không tìm kiếm được, chỉ thêm bài bằng link.');
        if (!store) console.warn('Chưa cấu hình Upstash: khởi động lại sẽ mất lịch sử chat, hàng đợi, tài khoản và khu vườn.');
    });
}

start();
