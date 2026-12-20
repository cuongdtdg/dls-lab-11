# DLS Lab 1.9 · Nhận bóng độc lập, khống chế có hướng và rê bóng

Nhánh `integration/controlled-receive` được tạo từ DLS Lab 1.8 (`1c8283f`). DLS Lab 1.8 và toàn bộ dữ liệu nghiên cứu vẫn được giữ nguyên để đối chứng. Bản này chỉ dùng phân tích tĩnh và các replay đã có. Không khởi chạy game, LDPlayer, ADB hoặc thu thập dữ liệu mới.

## Phát hiện nền tảng

Phân tích replay `live-1797745493039` cho thấy 19 chuỗi nhận bóng có lần chạm tiếp theo của cùng cầu thủ. Giữa hai lần chạm, bóng giữ hướng đường chuyền với độ lệch quan sát không quá khoảng 0,7° trong các chuỗi này, dù joystick thường đổi hướng hơn 60°. Khoảng cách bóng đi tiếp có trung vị khoảng 3,68 đơn vị và lớn nhất khoảng 5,05 đơn vị. Dùng `step(ball, ground)` trên vận tốc bóng ban đầu khớp vị trí quan sát trong 17/19 chuỗi. Mô hình cũ `heldBall()` lại đặt bóng theo vận tốc cầu thủ và tạo sai số trung vị xấp xỉ 0,5 đơn vị.

Kết luận dùng trong mô hình là `CONTROL` không đồng nghĩa với việc bóng dính ngay vào gốc cầu thủ. Lần chạm xác lập quyền kiểm soát và thông tin tiếp xúc, còn vận tốc bóng giữa hai lần chạm vẫn được tích phân bởi vật lý. Một lần chạm kế tiếp hoặc `KICK` mới được phép đổi vận tốc.

## Thay đổi đã tích hợp

- `src/forward-events-14.mjs`
  - `acquired()` giữ nguyên vận tốc đến của bóng thay vì thay bằng `p.vx/p.vy`.
  - Thêm `touch` gồm tick, cầu thủ, vận tốc đến, mục tiêu khống chế, loại ý định và tuổi tiếp xúc.
  - `heldBall()` dùng `step()` qua helper `integrateOwnedBall()` trong mọi tick giữa hai lần chạm.
  - Lệnh `intercept` truyền `controlTarget` và `controlMode` vào sự kiện `CONTROL`.
  - Thêm hai helper thuần `preserveIncomingBall()` và `integrateOwnedBall()` để kiểm thử hồi quy.
- `src/forward-state-14.mjs`
  - Khởi tạo, sao chép và xóa `touch` theo vòng đời quyền kiểm soát. Nhánh mô phỏng không chia sẻ dữ liệu tiếp xúc có thể thay đổi.
- `src/offense.mjs`
  - Khi bóng đang đến, planner sinh ba mục tiêu khống chế sau điểm nhận
    - `forward` đưa bước một theo hướng tấn công.
    - `inside` đưa bóng vào hành lang trong.
    - `escape` đưa bóng ra khỏi áp lực.
  - Mỗi ứng viên được chấm theo biên kiểm soát tại thời điểm nhận, giá trị không gian, tiến triển, tiếp diễn sau lần chạm và khả năng nối với hành động kế tiếp.
- `src/contact-11.mjs`
  - Nhận diện `Khống chế có hướng` như một dạng `CONTROL`, không nhầm với đường chuyền.
- `src/recheck.mjs`
  - Cổng kiểm tra coi `controlIntent` là ý định của chính cầu thủ nhận, không chạy qua mô hình giao bóng như một người nhận chuyền. Đổi cầu thủ nhận vẫn bị từ chối.

Mục tiêu khống chế là ý định tương lai. Nó không teleport bóng, không bẻ quỹ đạo đến điểm đích và không tuyên bố một hoạt ảnh cụ thể khi dữ liệu không có bằng chứng về hoạt ảnh đó.

## Kiểm thử ngoại tuyến

- `npm test` đạt **52/52**.
- `npm run check:continuous` đạt cả ba cửa sổ replay `572–657`, `1555–1678` và `2046–2143`.
- Bộ replay đi qua Monitor, Timeline, hai worker, ControlCore và incremental planner mà không có lỗi worker hay dữ liệu quá hạn.
- Bài kiểm thử mới xác nhận vận tốc đến được giữ nguyên qua `CONTROL`, bước vật lý giữa hai lần chạm dùng đúng `step()`, và planner phát ra ứng viên `first-touch` có tọa độ mục tiêu hữu hạn.

Số lượng kế hoạch trong `check:continuous` có thể thay đổi theo tải máy vì worker được chạy theo đồng hồ thực. Đây là kiểm tra đường dữ liệu và tính nhất quán offline, không phải bằng chứng về tỷ lệ rê bóng, chuyền thành công hoặc ghi bàn trong game.

## Giới hạn còn lại

- `touch.target` hiện là mục tiêu điều khiển trước lần chạm. Engine vẫn có thể chọn hoạt ảnh CONTROL khác khi tư thế, độ cao, áp lực hoặc chỉ số thay đổi.
- Mô hình đã sửa sự độc lập của bóng giữa hai lần chạm. Nó chưa khôi phục đầy đủ biến dạng bóng do tiếp xúc thân người, chân thuận, Close Control, Knock Ahead hay va chạm tranh chấp ở lần chạm kế tiếp.
- Các số liệu 17/19 và 19 chuỗi là bằng chứng từ kho replay cũ, không phải một đợt thu thập mới. Cần kiểm chứng game sau khi người dùng yêu cầu trước khi đánh giá hiệu quả thi đấu.
- DLS Lab 1.8 vẫn là mốc đối chứng. Không thay đổi gameplay, cơ chế bảo vệ hoặc actuator trong bản này.

## Cách kiểm tra lại

```powershell
cd D:\codex\Projects\qldt\dls-lab-11
npm test
npm run check:continuous
```

Bản này sẵn sàng để người dùng kiểm tra trực tiếp ở giai đoạn tiếp theo. Chưa tự khởi chạy game.
