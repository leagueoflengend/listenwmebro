require('dotenv').config();
const path = require('path');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { google } = require('googleapis');
const { Room } = require('./room');
const { attachHandlers } = require('./handlers');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const key = process.env.YOUTUBE_API_KEY;
const youtube = google.youtube({ version: 'v3', auth: key });

// Chỉ công khai thư mục public, mã server không bị tải về
app.use(express.static(path.join(__dirname, 'public')));

attachHandlers({ io, room: new Room(), youtube, hasKey: Boolean(key) });

const port = process.env.PORT || 10000;
server.listen(port, () => {
    console.log(`Listen With Me đang chạy: http://localhost:${port}`);
    if (!key) console.warn('Chưa có YOUTUBE_API_KEY: không tìm kiếm được, chỉ thêm bài bằng link.');
});
