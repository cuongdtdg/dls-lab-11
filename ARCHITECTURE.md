# DLS Lab 1.0

## Phạm vi

1.0 là nhánh phát triển riêng. DLS Lab 0.11 vẫn được giữ ở `../dls-lab-011` để làm đối chứng. Đợt này chỉ dùng mô hình và replay ngoại tuyến. Chưa kết nối LDPlayer, chưa gọi ADB và chưa chạy trận.

## Kiến trúc

| Tầng | Trách nhiệm |
|---|---|
| `engine/` | Bộ giải mã trạng thái, vật lý bóng và các bảng dữ liệu gốc |
| `space.mjs` | Thời gian tiếp cận, quán tính, kiểm soát không gian |
| `opportunity.mjs` | Pitch Control động, giá trị vị trí, nguy cơ mất bóng và tìm điểm nhận |
| `offense.mjs` | Sinh và kiểm tra dẫn bóng, B, C, một chạm và sút |
| `defense.mjs` | Mối đe dọa trực tiếp, hành lang chuyền, áp sát, chặn cửa và hỗ trợ |
| `pilot.mjs` | Vòng đời ý định, deadline, xác nhận DOWN, hủy lệnh sai và giữ mục tiêu |
| `runner.mjs` | Một mailbox quyết định dùng chung cho replay và live |
| `capture.mjs` | Ghi raw frame có chỉ số, thời gian và phát lại có thể kiểm tra |
| `actuator-architectural.mjs` | Tầng cảm ứng 0.11 được giữ lại, chỉ nhận lệnh đã qua pilot |

Planner 1.0 không dùng campaign, continuity hoặc chain planner 0.11. Một `Pilot` sở hữu ý định hiện tại. Nó giữ mục tiêu trong thời gian chuẩn bị hành động, nhưng không giữ nguyên lệnh cảm ứng sau khi trạng thái mất hiệu lực.

## Luồng quyết định

1. Đọc snapshot mới.
2. Cập nhật `Pilot` bằng chủ bóng, sự kiện tiếp xúc, đổi người và epoch.
3. Tính Pitch Control và các điểm nhận có thể khai thác.
4. Sinh số lượng cố định ứng viên theo nhóm. Mỗi nhóm có quota để thời gian CPU không quyết định nhóm nào được xét.
5. Kiểm tra quỹ đạo thực thi bằng mô hình engine.
6. Tính giá trị vị trí, tổn thất phản công, thời gian xoay và một hành động nối tiếp.
7. Chọn phương án theo vector hai kịch bản, giữ ý định nếu còn khả thi.
8. Tầng actuator recheck lệnh tại ranh giới DOWN trước khi nhấn.

## Quy tắc mới

- Một cú sút đang căn hướng không bị thay bởi dẫn bóng ở tick kế tiếp nếu lệnh vẫn còn hạn.
- Đường chuyền chỉ được coi là tốt khi giá trị người nhận, thời gian xoay và lối thoát sau khi nhận đều được tính.
- Đường chuyền trả lại bị đánh giá theo giá trị không gian sau cả chuỗi, không chỉ khoảng cách tiến dọc sân.
- Gọi hỗ trợ chỉ được thêm khi thời gian đến của người hỗ trợ có thể ảnh hưởng trong chân trời. Hỗ trợ chậm vẫn được ghi nhận để chẩn đoán nhưng không tự động thắng.
- Khi tìm kiếm cắt vì hết thời gian, chỉ giữ phương án đang di chuyển nếu nó vẫn khả thi. Không biến dự báo thành nút bấm đã xác nhận.
- Các giá trị là chỉ số cơ hội và khoảng dư, không phải xác suất ghi bàn.

## Ghi replay

Live 1.0 ghi `live-<session>.raw` cùng `ndjson`. Mỗi dispatch có index frame, mỗi decision có signature, shortlist và danh sách loại. Khi có raw tương ứng, `npm run reproduce -- <session>` tái tạo lại chữ ký quyết định và báo chênh lệch.

## Đối chứng

0.11 dùng planner cũ, campaign và continuity. So sánh được thực hiện trên cùng index replay, không giả định các frame là mẫu độc lập. Kết quả nằm trong `evidence/compare.json` và `evidence/stream.json`.
