# DLS Lab 1.1

## Mục tiêu

Lab 1.1 giữ nguyên Lab 1.0 làm đường chuẩn và bổ sung ba tầng có ảnh hưởng trực tiếp đến chất lượng thi đấu.

1. Mô hình trạng thái liên tục cho quán tính và biên sân.
2. Mô tả tiếp xúc bóng bổng và khả năng duy trì triển khai.
3. Payoff có chiều trạng thái tương lai cho chuỗi hai hành động.

## Tầng kinematics

`src/kinematics-11.mjs` dùng vận tốc cầu thủ, bảng drift và giới hạn sân để tính biên còn lại, vận tốc hướng ra ngoài và quỹ đạo bao trong thời gian điều khiển. Khi điểm đích đẩy cầu thủ về phía biên trong lúc biên còn lại nhỏ, hướng được trộn với vector phanh hướng vào sân.

Hướng này được tính ở tầng điều khiển chuyển động. Nó không thay đổi hình học phát bóng của A, B hoặc C.

## Tầng tiếp xúc bóng

`src/contact-11.mjs` mô phỏng bóng tới thời điểm tiếp xúc bằng `step`, sau đó ghi nhận độ cao, vận tốc đứng, đồng đội gần nhất, đối thủ có thể can thiệp và khả năng tiếp tục triển khai. Các loại tiếp xúc được gắn nhãn mô tả gồm khống chế, đánh đầu, vô lê và một chạm.

Khi bóng bổng và có một ứng viên tiếp xúc trực tiếp với đồng đội có thể tiếp tục triển khai, ứng viên đó nhận thêm một chiều payoff. Đây là chỉ báo giá trị trạng thái, không phải xác suất thành công.

## Tầng chân trời ngắn

`src/horizon-11.mjs` chuyển continuation hiện có thành chiều payoff thứ ba. Hành động được đánh giá cùng trạng thái sau hành động tiếp theo. Độ sâu 2 nghĩa là đã có continuation được kiểm tra bằng mô hình hiện tại.

## Vòng replay

`test/replay11.mjs` chạy cùng capture qua Runner 1.1 và planner 1.0. Nó không gửi input và không khởi chạy game. Kết quả nằm trong `evidence/replay11.json`.

## Giới hạn

- Replay không chứng minh phản ứng của game trước một hành động mới.
- Mã sự kiện tiếp xúc bóng bổng chưa đủ để khẳng định ID hoạt ảnh.
- Mô hình phanh là envelope từ drift và vận tốc quan sát, chưa phải bộ điều khiển đã hiệu chuẩn trực tiếp trong trận.
- Độ trễ và mẫu bị loại trong capture vẫn có thể che mất một số chuyển tiếp ngắn.
