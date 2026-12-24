# Listen With Me

Nghe nhạc YouTube chung theo thời gian thực.

## Tính năng
- Đồng bộ phát / tạm dừng / tua giữa mọi người
- Chuyển bài giữa chừng thì bài cũ nhỏ dần trong 1,5 giây rồi bài mới to dần lên (iPhone không cho web chỉnh âm lượng nên chỉ có khoảng chờ)
- Lặp danh sách: bài phát xong được đẩy xuống cuối hàng đợi (bật/tắt được)
- Tìm bài hoặc dán link (`youtube.com`, `youtu.be`, Shorts, YouTube Music)
- Kéo thả đổi thứ tự, đưa lên đầu, trộn bài, hiện người thêm
- Chat, thông báo khi có người vào / rời / thêm / bỏ qua bài
- Giao diện tối và sáng, dùng được trên điện thoại
- Lịch sử 100 tin nhắn gần nhất cho người vào sau
- Thả cảm xúc bay trên video
- Gửi ảnh tạm trong chat (nút ảnh hoặc dán Ctrl+V), tự xoá sau 15 hoặc 30 phút; ảnh chỉ nằm trong bộ nhớ server nên khởi động lại cũng mất
- Gửi GIF bằng link GIPHY / Tenor; tìm GIF nếu có `GIPHY_API_KEY`
- Mật khẩu phòng (`ROOM_PASSWORD`)
- Lưu tạm kết quả tìm kiếm 6 giờ
- Chế độ nghe nhạc: thu nhỏ video, tắt hiệu ứng nền
- Tài khoản (tuỳ chọn): đăng ký / đăng nhập, nhớ đăng nhập trên máy, vẫn vào được bằng chế độ Khách
- Trang Điểm danh riêng (nút 🌱 trên đầu trang, hoặc link `/#diem-danh`): mỗi tài khoản điểm danh 1 lần/ngày để tưới cây chung, cây vẽ lớn qua 7 cấp; cả hai cùng tưới trong ngày được ×2, tròn 7 ngày liên tiếp được thưởng; có lịch điểm danh theo tháng và bảng tưới cây
- Nhật ký điểm danh: mỗi người mỗi ngày một trang gồm ghi chú (tối đa 500 chữ) và 1 ảnh; ảnh được nén JPEG ngay trên máy trước khi gửi; bấm ngày trên lịch để xem nhật ký ngày đó, viết bù hoặc sửa ngày trước (có nút lùi tháng và xem tất cả)
- Thu hoạch & thú cưng: cây kết trái thì thu hoạch, ai góp công tưới được 20 xu + 5 xu mỗi lần tưới (cây lùi về Ra hoa, tưới tiếp để có trái lại); dùng xu mua cún/mèo/thỏ (100 xu), hamster (200 xu), cáo (350 xu), chim cánh cụt (500 xu), gấu trúc (800 xu), capybara (1.500 xu, đắt nhất), chọn tên và màu lông, thức ăn, bánh thưởng trong Shop; cùng nhau cho ăn, cho bánh, chơi để bé vui và lớn dần qua 10 cấp (Sơ sinh → Huyền thoại, sau đó cứ 500 điểm thêm một sao); lên cấp thì cả nhà được tặng xu, từ cấp Lanh lợi chơi với bé nhặt được 1–5 xu, cấp cao có vương miện, cánh, hào quang
- Đồ cho bé: 15 món mua cho từng bé (nơ, 7 kiểu đội đầu, 2 kiểu kính, vòng cổ, khăn len, nơ cổ, áo choàng, bóng bay), nhiều món chọn được 6 màu; mỗi chỗ mặc một món; bé mặc luôn, thay ra mặc lại miễn phí
- Vườn hoa (tab 🌷 Hoa, tối đa 8 chậu): mua hạt trong Shop là gieo luôn; cúc hoạ mi, hướng dương, tulip, hoa hồng, hoa sen. Ai cũng tưới được, mỗi chậu 2 tiếng một lần; tưới đủ thì hoa nở, ai hái cũng được và xu về người gieo (nhiều hơn tiền hạt, ví dụ hoa hồng 120 xu → 280 xu)
- Bé chạy chơi trong phòng nhạc: các bé đi lon ton dưới khung nhạc, bấm vào thì bé nhảy lên và nói chuyện
- Các bé chơi với nhau: chào nhau, rượt đuổi, khuya thì ngủ cạnh nhau; hai tài khoản cùng ở trong phòng thì các bé thân dần (Mới quen → Tri kỷ, xem ở tab Thú cưng) và có thêm trò ném bóng, nhảy đôi, ôm nhau
- Sân theo mùa: Noel, giao thừa, Tết (mai, đào), xuân, hạ, thu, đông, tự đổi theo ngày
- Thông báo về điện thoại (bật ở tab Vườn, cần tài khoản): báo khi người kia vào phòng lúc bạn không có mặt, và 20h nhắc tưới cây nếu sắp mất chuỗi. iPhone (iOS 16.4 trở lên) phải Thêm vào MH chính trước. Server đang ngủ thì không gửi được lời nhắc
- Bài hát của ngày: mỗi trang nhật ký tự hiện bài hai người nghe chung nhiều nhất hôm đó, bấm ▶ để thêm lại vào hàng đợi; người viết có thể ẩn hoặc tự chọn bài khác cho từng trang. Nghe chung = nhạc đang phát và có từ 2 tài khoản khác nhau trong phòng
- Thú cưng có gu nhạc: bé nhún nhảy khi có nhạc; bé của ai thì mê theo nhạc người đó thêm vào hàng đợi (phát đủ 20 phút một ca sĩ trong 30 ngày), thỉnh thoảng xin nghe bài (bấm "Chiều bé" thì bài vào hàng đợi và bé vui hơn); bấm "Xoá gu nhạc" trên thẻ của bé để bé làm quen lại từ đầu; từ 23h đến 5h bé buồn ngủ
- Tổng kết năm (nút 🎁 trong tab Vườn): giờ nghe chung, bài ruột, ca sĩ, đêm nghe khuya nhất, ngày nghe nhiều nhất, ảnh nhật ký nổi bật
- Admin (đặt `ADMIN_PASSWORD`): vào phòng với "Vào với quyền Admin", hoặc đang đăng nhập thì bấm "Quyền Admin" cuối trang Điểm danh; trong tab Shop có khung 👑 Admin để tặng xu / bữa ăn / bánh cho bất kỳ tài khoản nào (tối đa 10.000 mỗi lần) và cho cây ra trái ngay; mỗi lần làm chat đều báo cho cả phòng
- Bảng điều khiển 👑 Admin (tab 👑 cạnh tab Game, chỉ Admin thấy):
  - 📢 Thông báo nổi bật hiện trên màn hình của cả phòng
  - 🔒 Khoá điều khiển nhạc: người khác chỉ nghe và chat, không thêm / bỏ qua / tua / xếp bài được; ⚡ Phát ngay một bài trong hàng đợi; xoá hết hàng đợi; dọn chat
  - Tin nhắn Admin gửi trong Chat có vương miện 👑 cạnh tên
  - 🧪 Thả bé thử nghiệm cấp bất kỳ (tối đa 3 bé) vào sân để xem thử: không lưu, không tốn đồ, không ra xu
  - 👥 Người trong phòng: cấm chat / cho chat lại, trao hoặc thu quyền Admin, mời ra khỏi phòng, chặn (không vào lại được tới khi bỏ chặn hoặc server khởi động lại)
  - 🔑 Tài khoản: tặng / thu lại xu, đổi tên hiển thị, đặt lại mật khẩu, đăng xuất khỏi mọi máy
- Vẽ chung (tab Game, hoặc link `/#ve`): vẽ cùng lúc trên một bảng và thấy nét của nhau ngay; nhiều màu, 4 cỡ nét, tẩy, bỏ nét của mình, dọn bảng (lấy lại được), tải về máy hoặc đưa vào nhật ký hôm nay
- Vẽ đoán (trong trang Vẽ chung): lần lượt mỗi người chọn 1 trong 3 từ tiếng Việt rồi vẽ 90 giây, người còn lại gõ đoán, không cần dấu; có gợi ý chữ cái, tính điểm, chơi 2, 3 hoặc 5 vòng
- Mini game cho 2 người (tab Game): Oẳn tù tì thắng 2 ván, Tic-tac-toe 3×3; người khác vào xem được, kết quả đăng lên chat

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
- `listening.js`: lịch sử nghe chung, gu nhạc của bé, tổng kết năm
- `guess.js`: luật chơi và danh sách từ của vẽ đoán
- `board.js`: các nét trên bảng vẽ chung
- `push.js`: thông báo đẩy, khoá tự tạo và lưu cùng dữ liệu phòng
- `public/`: giao diện

Lịch sử chat, hàng đợi, tài khoản, khu vườn, nhật ký, ảnh và lịch sử nghe được giữ lại nếu đặt `UPSTASH_REDIS_REST_URL` và `UPSTASH_REDIS_REST_TOKEN` (lấy tại console.upstash.com). Sau khi khởi động lại, bài đang phát ở trạng thái tạm dừng. Không đặt thì chỉ nằm trong bộ nhớ.

Kết quả tìm kiếm lưu tạm luôn nằm trong bộ nhớ.
