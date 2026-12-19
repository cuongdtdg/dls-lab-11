# Kết quả DLS Lab 1.1

## Phạm vi

Đã tạo bản sao riêng tại `dls-lab-11`. `dls-lab-1` được giữ nguyên để đối chứng. Chỉ chạy kiểm thử mã và replay capture, chưa chạy game.

## Kiểm thử mã

`npm test` đạt 26 trên 26 kiểm thử.

Các kiểm thử mới xác nhận:

- Tình huống sát biên tạo hướng phanh khác hướng đích ban đầu.
- Tầng tiếp xúc bóng bổng phát hiện được ngữ cảnh đồng đội và đối thủ.
- Payoff tương lai luôn hữu hạn.
- Replay dài tạo được kết quả không có lỗi số học.

## Replay dài

Nguồn là `live-1797656627860` với 7.423 dispatch.

| Chỉ số | Lab 1.1 |
|---|---:|
| Frame được phân tích | 7.423 |
| Lỗi giá trị không hữu hạn | 0 |
| Quyết định có phanh biên | 137 |
| Quyết định có tiếp xúc trực tiếp ưu tiên | 0 |
| Quyết định có continuation độ sâu 2 | 1.157 |

Phân bố ở trạng thái incoming thay đổi như sau.

| Loại quyết định | Lab 1.0 | Lab 1.1 |
|---|---:|---:|
| Khống chế | 931 | 926 |
| Một chạm · Chuyền sệt | 26 | 26 |
| Vô lê · Chuyền sệt | 9 | 14 |
| Các loại một chạm khác | 30 | 30 |

Khi dùng độ cao dự báo tại thời điểm tiếp xúc thay vì độ cao ở frame hiện tại, replay này chỉ giảm nhẹ số mẫu mặc định khống chế. Chưa có quyết định tốt nhất nào đạt điều kiện ưu tiên tiếp xúc trực tiếp. Đây là bằng chứng rằng nhánh bóng bổng vẫn thiếu bước tạo ứng viên đánh đầu hoặc vô lê, và chưa nên ép planner chọn chúng.

## So sánh đường đi

Các stage giữa hai phiên bản giữ nguyên. Có 5.685 dòng khác nhau ở metadata, payoff, hướng hoặc lựa chọn so với baseline. Con số này bao gồm metadata mới như độ sâu continuation. Chỉ 53 dòng đổi loại hành động ở lựa chọn tốt nhất trong bộ so sánh. Các thay đổi vẫn cần được kiểm tra bằng replay kết quả sau hành động trước khi dùng trực tiếp.

## Kết luận

Lab 1.1 đã có nền tảng riêng cho quán tính, bóng bổng và kế hoạch ngắn hạn. Phần quán tính đã tạo được nhánh phanh trên replay. Phần bóng bổng hiện mới quan sát và chấm ngữ cảnh, chưa đủ điều kiện để tự tin chọn đánh đầu hoặc vô lê. Chưa đủ cơ sở để khẳng định các thay đổi làm tăng tỷ lệ chuyền thành công, ghi bàn hoặc cứu bóng trong trận thật.

## Kiểm tra stream replay

`npm run stream` chạy được toàn bộ cửa sổ replay mẫu. So với nhánh cũ, Lab 1.1 giảm số lần đổi hướng lớn ở các cặp frame liên tiếp và giảm thời gian tính p50. Tuy nhiên số ứng viên chuyền trong bộ mẫu cũng giảm. Đây là tín hiệu cần theo dõi, vì payoff tương lai đang làm planner thận trọng hơn ở một số trạng thái. Chưa dùng kết quả này để kết luận chiến thuật tốt hơn.

Ở cửa sổ carry, p50 giảm từ khoảng 9,5 ms xuống 5,5 ms và số swing lớn giảm từ 8 xuống 1. Số frame có pass giảm từ 179 xuống 124. Ở cửa sổ incoming, p50 giảm từ khoảng 1,7 ms xuống 1,5 ms, swing giảm từ 2 xuống 1 và pass giảm từ 6 xuống 2.
