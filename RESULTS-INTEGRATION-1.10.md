# DLS Lab 1.10 · Tách mục tiêu chiến thuật khỏi hướng rê bóng

Bản này tiếp nối commit `e9fc201` của DLS Lab 1.9. DLS Lab 1.8 và 1.9 vẫn được giữ nguyên để đối chứng. Không chạy game, LDPlayer, ADB hoặc thu thập dữ liệu mới.

## Thay đổi

- `src/attack.mjs`
  - Tính góc joystick hiện tại từ mẫu đầu vào khi đang rê bóng.
  - Mỗi ứng viên `Dẫn bóng` có `steerAngle` và `turnTicks`, dựa trên tốc độ xoay đã khôi phục của engine.
- `src/opportunity.mjs`
  - Đưa thời gian đổi hướng vào hàm đánh giá thông qua `turnDebt` và payoff tương lai.
- `src/offense.mjs`
  - Mục tiêu chiến thuật chỉ còn là hướng dẫn chọn hành lang.
  - Khi có nhiều ứng viên rê bóng, điểm so sánh cộng cả sai số tới mục tiêu và góc đổi hướng quy đổi từ `turnTicks`.
- `src/pilot.mjs`
  - Giữ ứng viên rê bóng hiện tại nếu ứng viên mới không thắng sau chi phí đổi hướng.
  - Cho phép thay đổi khi phương án mới có payoff đã trừ chi phí tốt hơn.
  - Trả về trạng thái `wait` an toàn khi không có ứng viên.
- `src/actuator-architectural.mjs`
  - Bỏ qua kế hoạch thiếu `best` thay vì truy cập `plan.best.shot` và làm dừng phiên.
- `test/controlled-receive.test.mjs`
  - Thêm kiểm thử hysteresis và trạng thái không có ứng viên.

## Kiểm chứng

- `npm test` đạt **54/54**.
- `npm run check:continuous` đạt cả ba cửa sổ replay cũ.
- Replay chỉ dùng mã hiện tại trên `live-1797748771037` xử lý đủ **6.891 dispatch**, không có exception.
- Trên cùng bản ghi mới nhất, các phép đo kế hoạch rê bóng cho kết quả
  - 2.381 quyết định rê bóng.
  - 247 lần đổi hướng trên 20° giữa các quyết định liên tiếp.
  - 25 chuỗi đảo dấu trong ba quyết định liên tiếp.

Bản ghi trước có 57 chuỗi đảo dấu theo cùng phép đo ba quyết định. Đây là chỉ báo cải thiện trong mô hình replay, chưa phải tỷ lệ rê bóng thành công trong game.

## Lỗi đã xử lý

Lỗi `Cannot read properties of undefined (reading 'shot')` xuất hiện ở hai đường

1. `Pilot.pick()` khi danh sách ứng viên rỗng.
2. actuator khi kế hoạch thiếu `best`.

Cả hai đường giờ trả về trạng thái chờ hoặc từ chối lệnh có lý do, không làm đóng phiên.

## Giới hạn

- Replay đối chiếu cũ `test/replay11.mjs` vẫn gọi planner baseline ở thư mục `dls-lab-1`. Baseline đó còn lỗi `undefined.shot`, nên phép so sánh hai planner không hoàn tất. Phép replay chỉ dùng mã hiện tại đã hoàn tất không lỗi.
- Chi phí đổi hướng hiện dùng tốc độ xoay engine và payoff hiện tại. Cần kiểm chứng trực tiếp sau này để đánh giá ảnh hưởng tới động tác kỹ thuật, Close Control và Knock Ahead.
- Chưa khẳng định tỷ lệ giữ bóng, tiến triển bóng hoặc hiệu quả ghi bàn.
