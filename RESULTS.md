# DLS Lab 1.0 · Kết quả mô hình và replay

## Trạng thái

Chưa chạy game. Chưa gọi ADB. Chưa điều khiển LDPlayer. 0.11 được giữ nguyên ở `../dls-lab-011`.

Kiểm thử Node hiện tại đạt **22/22**. So sánh và stream chạy trên các frame cũ. Những con số dưới đây là chỉ số mô hình, không phải tỷ lệ thắng hay ghi bàn.

## So sánh cùng trạng thái

| Nhóm | 0.11 | 1.0 |
|---|---:|---:|
| Carry 22 người, số B | 54 | 30 |
| Carry 22 người, số đường vượt tuyến | 34 | 16 |
| Carry 22 người, số lần có quay lại | 5 | 2 |
| Incoming 22 người, số B | 28 | 14 |
| Defense 22 người, bọc lót | 260 | 184 |
| Carry 12 người, số cú sút | 37 | 35 |
| Carry 12 người, sút qua toàn bộ kiểm tra | 18 | 15 |
| Incoming 12 người, số cú sút | 22 | 22 |
| Incoming 12 người, sút qua toàn bộ kiểm tra | 21 | 21 |

Giảm số B và bọc lót không tự chứng minh chiến thuật tốt hơn. Đây là hệ quả của việc loại các phương án có thời gian xoay hoặc thời gian hỗ trợ không đủ.

## Ổn định theo stream replay

Trên 289 frame carry và 799 frame incoming:

| Chỉ số | 0.11 carry | 1.0 carry | 0.11 incoming | 1.0 incoming |
|---|---:|---:|---:|---:|
| P50 thời gian tính | 9,52 ms | 5,32 ms | 1,93 ms | 1,38 ms |
| P95 thời gian tính | 12,37 ms | 8,50 ms | 10,92 ms | 7,15 ms |
| Cặp frame đổi hướng ≥60° | 8 | 1 | 2 | 1 |
| Cặp frame đổi người nhận hoặc nút | 15 | 3 | 4 | 1 |
| Số frame âm tiến dọc sân | 7 | 0 | 2 | 0 |

Các frame liên tiếp có tương quan. Chỉ số này đo độ ổn định của quyết định, không đo chất lượng thi đấu.

## Điều đã xác nhận

- Planner mới chạy lặp lại cho cùng snapshot mà không phụ thuộc vào thời gian hoàn thành luồng nền.
- Ý định có deadline và có thể bị hủy theo frame, key và basis.
- Mỗi frame live có thể được ghi raw để tái tạo quyết định, nếu phiên kết thúc sau khi file đã flush hoàn tất.
- Mô hình mới tính Pitch Control, giá trị cơ hội, tổn thất phản công, thời gian xoay và một bước nối tiếp trong cùng vector đánh giá.
- Lệnh trước DOWN được kiểm tra lại theo trạng thái mới và hướng joystick thực tế.

## Điều chưa thể kết luận

- Chưa biết 1.0 chuyền hoặc sút tốt hơn trong trận thật.
- Chưa biết liệu giảm đổi hướng có làm cầu thủ phản ứng chậm hơn trong tình huống khẩn cấp.
- Chưa xác nhận mô hình gọi hỗ trợ mới có giúp đoạt bóng nhiều hơn.
- Mô hình phản ứng AI đối thủ vẫn là dự báo giới hạn, chưa phải mô phỏng engine đầy đủ.
- Dữ liệu hiện tại không đủ để kết luận về bàn thắng, kết quả trận hoặc hiệu suất theo từng cầu thủ.

## Bằng chứng

- `evidence/compare.json` so sánh 0.11 và 1.0 trên cùng snapshot.
- `evidence/stream.json` đo ổn định theo cửa sổ frame liên tiếp.
- `test/lab1.test.mjs` kiểm tra tính lặp lại, recheck trước lệnh và deadline của pilot.
- `ARCHITECTURE.md` mô tả ranh giới các tầng.
