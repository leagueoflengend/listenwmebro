# Listen With Me

Nghe nhạc YouTube chung theo thời gian thực.

## Tính năng
- Đồng bộ phát / tạm dừng / tua giữa mọi người
- Lặp danh sách: bài phát xong được đẩy xuống cuối hàng đợi (bật/tắt được)
- Tìm bài hoặc dán link (`youtube.com`, `youtu.be`, Shorts, YouTube Music)
- Kéo thả đổi thứ tự, đưa lên đầu, trộn bài, hiện người thêm
- Chat, thông báo khi có người vào / rời / thêm / bỏ qua bài
- Giao diện tối và sáng, dùng được trên điện thoại
- Lịch sử 100 tin nhắn gần nhất cho người vào sau
- Thả cảm xúc bay trên video
- Gửi GIF bằng link GIPHY / Tenor; tìm GIF nếu có `GIPHY_API_KEY`
- Mật khẩu phòng (`ROOM_PASSWORD`)
- Lưu tạm kết quả tìm kiếm 6 giờ
- Chế độ nghe nhạc: thu nhỏ video, tắt hiệu ứng nền

## Chạy
```
npm install
npm start
```
Tạo file `.env` theo mẫu `.env.example`, rồi mở http://localhost:10000.

## Kiểm thử
```
npm test
```

## Cấu trúc
- `server.js`: khởi động server
- `handlers.js`: xử lý sự kiện socket
- `room.js`: logic hàng đợi và phát nhạc
- `public/`: giao diện

Lịch sử chat và hàng đợi được giữ lại nếu đặt `UPSTASH_REDIS_REST_URL` và `UPSTASH_REDIS_REST_TOKEN` (lấy tại console.upstash.com). Sau khi khởi động lại, bài đang phát ở trạng thái tạm dừng. Không đặt thì chỉ nằm trong bộ nhớ.

Kết quả tìm kiếm lưu tạm luôn nằm trong bộ nhớ.
