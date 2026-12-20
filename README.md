# DLS Lab 1.1

Nhánh tự chơi ngoại tuyến được xây dựng lại theo kiến trúc Pitch Control, cơ hội chiến thuật, vòng đời ý định và điều khiển phản hồi.

- Đọc [ARCHITECTURE.md](ARCHITECTURE.md)
- Xem [RESULTS.md](RESULTS.md)
- Đọc [ARCHITECTURE-1.1.md](ARCHITECTURE-1.1.md)
- Xem [RESULTS-1.1.md](RESULTS-1.1.md)
- Đọc [ARCHITECTURE-1.7.md](ARCHITECTURE-1.7.md)
- Xem [RESULTS-INTEGRATION-1.7.md](RESULTS-INTEGRATION-1.7.md)
- Chạy kiểm thử bằng `npm test`
- Chạy so sánh replay bằng `npm run compare`
- Chạy stream replay bằng `npm run stream`
- Chạy đối chiếu replay 1.1 bằng `npm run replay11`

Lab 1.0 ở `D:/codex/Projects/qldt/dls-lab-1` được giữ nguyên làm baseline.
Mở giao diện bằng `npm start`, sau đó chọn `Planner 1.1 · đối chứng` hoặc
`Incremental · thử nghiệm` ở thanh đầu trang. Replay dùng planner đã chọn.
Nút `Tự chơi 5 phút` chỉ gửi yêu cầu khi người dùng chủ động bấm và game đang
ở Exhibition ngoại tuyến.

Lab 1.1 và incremental đều giữ nguyên gameplay, cơ chế bảo vệ và actuator.

