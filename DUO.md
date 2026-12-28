# Xu của hai đứa

Vào **Điểm danh → Hành tinh** và ghép đôi bằng hai tài khoản khác nhau. Máy chủ dùng ngày Việt Nam (UTC+7). Một người nhận thưởng là cả hai cùng được cộng xu.

## Hôm nay

- Cả hai điểm danh được 10 xu. Nếu còn nghe chung ít nhất 5 phút, mỗi người thêm 5 xu và giữ chuỗi.
- Cả hai chăm bé thật hoặc chơi với bé đặc biệt được 10 xu. Hoàn thành một ván cờ, oẳn tù tì hoặc đoán đúng hình người kia vẽ được 10 xu. Cả hai viết nhật ký hôm nay được 10 xu. Hai người tặng hoa cho nhau được 5 xu. Làm đủ năm việc (kể cả điểm danh) được thêm 20 xu.
- Khi nhạc đang phát và cả hai tài khoản cùng ở trong phòng, các mốc 10, 30, 60, 120 phút lần lượt cộng thêm 5, 10, 15, 20 xu. Nhiều tab của một tài khoản vẫn chỉ tính một lần.
- Ngày thứ 3, 7, 14, 30 của chuỗi tặng lần lượt 30, 80, 150, 350 xu. Ngày 30 mở Đèn sao, ngày 100 mở Cáo Sao. Mỗi cặp chỉ nhận mỗi mốc một lần kể cả khi xây lại chuỗi.
- Bấm **Nhận cho cả hai** để chuyển xu chờ vào hai ví. Xu chờ nhận được giữ qua ngày.
- Sau 30 phút nghe chung, một trong hai người có thể mở một rương miễn phí trước 0 giờ. Hai người nhận cùng số xu trực tiếp vào ví. Thường 60% (5–15), Hiếm 25% (20–35), Sử thi 12% (40–70), Huyền thoại 3% (100–150). Trung bình 23,225 xu mỗi người mỗi rương.

## Heo đất và nhà chung

Mỗi món có khoản góp riêng. Chỉ chủ tài khoản rút được phần mình đã góp, trước khi đủ giá. Góp đủ sẽ tự mua cho cả hai. Không cần góp theo tỷ lệ cố định. Xem nhà, hoa hiếm, chuyến đi và các bé đặc biệt ở **Nhà & bé**. Mỗi bé đặc biệt tăng một điểm thân thiết mỗi lần chơi, tối đa một lượt mỗi người mỗi ngày.

Hoa đã gieo trước bản cập nhật giữ mức trả cũ. Mỗi chậu mới hoàn vốn cộng lãi 4, 6, 10, 12 hoặc 20 xu tùy hạt. Nếu hái sẽ vượt 20 xu lãi trong ngày của người gieo, chậu không mất và có thể hái vào ngày khác. Xu nhặt khi chơi với thú cưng giới hạn 10 mỗi người mỗi ngày. Mỗi cặp nhận tối đa 3 chuyến đi mỗi ngày. Thưởng lên cấp giữ nguyên. Mỗi sao lặp lại sau cấp Huyền thoại tặng 5 xu.

## Kiểm thử

Chạy `node --test test/duo.test.js test/planet.test.js` và `node scripts/simulate-duo.js` từ thư mục gốc. Mô phỏng dùng dữ liệu mới trong bộ nhớ, không kết nối phòng thật.

Cả ba kịch bản đều điểm danh, thu hoạch ngay khi có thể và nhận đầy đủ thưởng. Kịch bản 10 phút viết nhật ký. Hai kịch bản còn lại hoàn thành trò chơi, mở rương, mua một mèo khi đủ xu rồi luân phiên mua thức ăn, cho ăn và cùng chơi. Kịch bản 60 phút nhận hai chuyến đi mỗi ngày khi đã có mèo. Kịch bản 120 phút nhận ba chuyến, viết nhật ký, tặng hoa và quay lại tưới sen 6 lần cách nhau 2 giờ khi đủ vốn.

| Phút nghe chung hằng ngày | Xu ròng/người/ngày trong 30 ngày đầu | Trung bình 100 ngày |
| --- | ---: | ---: |
| 10 | 57,3 | 43,6 |
| 60 | 123,6 | 114,8 |
| 120 | 197,2 | 189,0 |

Kịch bản 120 phút đạt tổng 30.000 xu sau 77–82 ngày trong 50 lượt mô phỏng, khi chưa chi cho mục tiêu khác. Đây là kết quả mô hình, không phải số xu đảm bảo. Dữ liệu dùng cơ chế lưu vườn hiện tại. Cần cấu hình kho lưu trữ của ứng dụng để giữ dữ liệu qua lần khởi động lại.
