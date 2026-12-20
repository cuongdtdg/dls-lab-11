# Kiểm chứng ngoại tuyến DLS 27.020 · Lượt 1

**Kết luận vận hành** — Chưa đưa planner đầy đủ vào vòng điều khiển. Trung vị 639 ms mỗi quyết định. Vật lý bay sau khi có vận tốc đầu là phần mạnh nhất. Chọn hoạt ảnh trước bấm, phản ứng AI và giá trị của rủi ro chiến thuật còn nhiều sai số hoặc thiếu bằng chứng.

## Tính đúng đắn

[35 kiểm thử đạt](final-tests.txt) gồm 26 kiểm thử cũ và 9 nhóm mới. Bao phủ khung lỗi, đồng hồ 3 nút ở mọi lực 1…30, biên bão hòa, hàng B, chiếu chuyển động, tách gốc và nhánh, đảo thứ tự mô phỏng, chiết khấu, regret cùng kịch bản, hạn công việc và quyết định thứ hai từ trạng thái con. Kiểm thử hữu hạn không chứng minh mọi chuỗi hoặc tối ưu toàn cục.

[Đối chiếu hai đường vào](paired.json) phát hiện khi xóa cache tại biên tìm kiếm, cùng ID có thể được chiếu từ cầu thủ trước hoặc sau phân công. Ngoài ra hai nhãn chiến thuật có thể tạo cùng một lệnh. Mốc tĩnh tái hiện được 23/36 quyết định một tầng trên bảng chính và 39/54 ở tập dự phòng. 22 lần không tìm thấy ứng viên, 6 lần báo mơ hồ. Sau khi buộc quỹ đạo thuộc đúng hình chiếu và dùng cùng định danh lệnh cơ học, khớp đầy đủ các khoảng theo kịch bản ở 36/36 và 54/54. Tập dự phòng cách các mẫu chính cùng tệp ít nhất 120 chỉ số. Tìm kiếm đầy đủ đổi tham số lệnh 8/36, không đổi họ hành động ở 36 gốc này.

## Dự báo theo chân trời

Sai số trung bình theo đơn vị sân. Cột bóng là khoảng cách XYZ sau khi tiến tự do từ vận tốc gốc. Cột người là XY từ một lần phân công rồi giữ lệnh, loại người điều khiển. Cột rê dùng vị trí người thật ở đích để cô lập lỗi giả thiết giữ nguyên độ lệch bóng và người.

| Tick | Bóng chưa ghi nhận chạm, khớp XYZ | Bóng kể cả can thiệp | Rê có điều kiện | Đồng đội | Đối thủ | Thủ môn |
|---:|---:|---:|---:|---:|---:|---:|
| 1 | 994/995 | 0,0002 | 0,082 | 0,014 | 0,015 | 0,018 |
| 5 | 936/937 | 0,018 | 0,191 | 0,075 | 0,080 | 0,099 |
| 15 | 784/785 | 0,203 | 0,389 | 0,244 | 0,258 | 0,316 |
| 30 | 594/596 | 0,841 | 0,457 | 0,629 | 0,649 | 0,708 |
| 60 | 332/333 | 2,997 | 0,575 | 1,940 | 1,914 | 1,618 |

Các cột bóng dùng hai tập khác nhau. Không coi việc giữ bóng tự do sau tiếp xúc là dự báo của cả planner. Chỉ riêng ngoại suy vận tốc đều ở 30 tick cho sai số 0,619 / 0,599 / 0,399 ở ba nhóm người. Giữ nguyên lệnh cũ theo động học cho 0,645 / 0,660 / 0,706. Phân công lại cải thiện nhẹ hai nhóm ngoài sân so với giữ lệnh, còn thua ngoại suy tuyến tính về sai số trung bình ở mốc này. Sai ID nhiệm vụ đối thủ 12,90% so với 6,37% khi giữ nhiệm vụ cũ. Ở kho contact, cùng chủ bóng, nhánh kèm tăng lỗi trung bình 0,171 so với giữ lệnh, nhánh hỗ trợ giảm 0,058. Đây là so sánh theo nhóm do mô hình tự chọn. Giữ các phương án phản ứng để khảo sát, chưa coi chúng là ý định AI đã nhận biết được.

## Tách từng giai đoạn

- **Gói lệnh.** Khi cấp lại cờ đã ghi, khớp lực, tuổi và thời hạn ở 6.402/6.540 mẫu A, 7.979/8.209 B và 5.310/5.449 C. Các cờ cuối tick có thể đã qua phân xử. Chưa xác minh độ trễ từ thao tác thiết bị.
- **Trước bấm.** Trong 125 yêu cầu lưu trữ có 40 đường B/C từ người giữ ở trận 22 cầu thủ. Sáu bị đứt trước khi có nhãn, một không thấy cú tương ứng trong cửa sổ. Có 19 B và 14 C phát thật. Nhánh đầu tạo được cú cùng người 16 B và 10 C, tiếp tục lệnh còn tồn tại qua CONTROL nâng lên 18 và 13. Trên 31 trường hợp có thể đối chiếu, sai hướng trung bình B 9,07° so với 11,15° ở mô hình chain cũ, C 11,22° so với 11,16°. Sai thời điểm trung bình B 3,72 tick, C 2,77 tick. Đúng nhóm sự kiện 29/31 nhưng đúng clip chỉ 2/31. Các mẫu 12 người để riêng. Xem [dự báo gốc](commands-8392cde.json) và [dự báo hiện tại](commands-current.json), hai tệp cho cùng kết quả. Không có bằng chứng cải thiện chung về C.
- **Sau khi đã khóa.** Trong 825 lịch quan sát có 747 lịch ghép được với sự kiện cùng người liên tục, trong đó 746 đúng tick, 745 đúng vị trí và 745 đúng mã. Vận tốc khớp tuyệt đối 91/747. Với 745 lần phát có lịch ở ngay tick trước, thay xoáy bằng giá trị sau khi phát cho 744/745 vận tốc chính xác. Đây là kiểm toán hồi cứu. Ngoại lệ còn lại có tranh chấp và chạm tiếp sau một tick. Không dùng kết quả biết xoáy như độ chính xác trước lệnh.
- **Thủ môn.** Lọc delay như thời gian chưa thể bắt đầu hoạt ảnh mới đã vô tình loại cả pha đổ người đang chạy. Giờ chỉ xét clip đang chạy khi mode 14 và còn delay, giữ nhánh không can thiệp. [Trước](events-before.json) và [sau](events.json) khác ở 11 trường hợp. Năm trường hợp có sự kiện kế tiếp đều chạm thủ môn, sáu chưa rõ. Trong năm cú mã 2 có nhãn và mô phỏng được phát ở trận 22 cầu thủ, phát hiện từ 1/4 lên 4/4 lần chạm thật, cả hai bản đều cảnh báo thêm một lần không chạm. Ba ca sửa được cũng là ca phát hiện lỗi. Không suy rộng thành độ chính xác thủ môn.

### Người chạm tiếp theo và Pitch Control

Trong 479 cửa sổ bóng tự do có nhãn kế tiếp trong 60 tick, đề cử đầu của race đúng 435, arrivalNow dùng trong 1.1 đúng 444. Phép đo riêng dưới đây dùng cùng 246 tình huống dài sau phát, đủ cả bốn mốc, có đối thủ. Cột cuối chỉ chấm đội khi biên kiểm soát có dấu rõ.

| Tick sau phát | Đúng người | Cùng phép tính nếu luôn đổi hướng ngay | Sai số thời gian trung bình khi đúng người | Đúng đội / có biên |
|---:|---:|---:|---:|---:|
| 0 | 193 | 193 | 8,30 | 193/209 |
| 5 | 204 | 202 | 6,90 | 199/215 |
| 15 | 215 | 218 | 5,41 | 209/216 |
| 30 | 223 | 228 | 3,84 | 199/208 |

Quan sát lại có giá trị rõ trên nhóm này, nhưng ưu tiên giữ lệnh không luôn vượt phương án đổi hướng. Điểm được chấm là điểm mô hình dự báo, không dùng tọa độ chạm thật làm đầu vào. Bỏ qua các ca không có biên sẽ làm tỷ lệ trông cao hơn độ phủ thực.

## Quyết định và chi phí

[30 gốc cầm bóng](strategy.json) gồm 12 khung chính và 18 khung khác. Kết quả chọn 19 dẫn, 4 sút, 2 B, 5 C. 29 gốc có xét chuyền. Cả 21 gốc có đường được bộ lọc gọi là sạch đều giữ ít nhất một đường sạch qua bước giới hạn bề rộng. Trong 134 phương án chuyền được mở, 121 có ít nhất một nhánh phát và 30 có nguy cơ cắt thay thế. Ở 15 gốc tồn tại phương án chuyền có biên trên cao hơn lựa chọn nhưng biên dưới cũng kém hơn. Đây là đánh đổi trong hàm mục tiêu. Chưa thể nói bỏ lỡ cơ hội thật. Mẫu định giá chỉ có bốn trường hợp đội mình sút trong 60 tick tiếp theo, quá ít để dùng AUC quyết định chiến thuật hay gán xác suất ghi bàn.

Máy đo i7-12850HX, 16 nhân, 24 luồng, RAM khoảng 32 GiB. Các số dưới đây là ms cho một gốc trên CPU. 1.1 dùng decide với all=true, không chứa chi phí cảm ứng. Các planner khác nhau về khối lượng và mục tiêu.

| Planner | Trung bình | p50 | p95 |
|---|---:|---:|---:|
| Lab 1.1 | 4,93 | 1,84 | 15,36 |
| ff1a3d1, một tầng sáu lệnh | 117,16 | 93,02 | 285,71 |
| 29160c0, một tầng sáu lệnh | 77,04 | 70,87 | 185,34 |
| 8392cde, một tầng sáu lệnh | 66,53 | 54,77 | 196,56 |
| Hiện tại, một tầng sáu lệnh | 61,68 | 50,27 | 177,53 |
| 8392cde, đầy đủ | 714,61 | 772,94 | 1.032,71 |
| 4e0578b, chỉ tối ưu chuyển động | 600,08 | 657,14 | 858,66 |
| Hiện tại, đầy đủ | 588,80 | 638,62 | 856,33 |
| Hiện tại, 32 lượt | 131,64 | 139,55 | 222,16 |

CPU profile cho thấy move và các phép tính tốc độ, góc, dự phóng trong meet chiếm phần lớn chi phí. Tái dùng tiền tố trước khi lệnh mới có thể ảnh hưởng XY và chỉ tính phép chiếu phụ khi cần xuất kết quả. Riêng thay đổi đó giảm khoảng 16% thời gian trung bình và giữ cùng dấu vân tay lệnh, khoảng, regret và bands của các phương án ở 36/36 gốc tìm kiếm đầy đủ. Kiểm tra riêng từng pose ở 5 mốc và hai chế độ meet. Chưa suy ra tương đương ngoài miền đo.

Giảm còn 32 lượt làm đổi lệnh ở 15/36 khung so với bản đầy đủ. Xử lý 1, 2 và 4 worker đạt 1,70 / 3,29 / 5,32 gốc mỗi giây, p95 tương ứng 856 / 866 / 1.035 ms, RSS đỉnh khoảng 267 / 520 / 885 MiB. Không lệch dấu vân tay khi chia gốc. Phù hợp tăng thông lượng replay. Chưa có bằng chứng chạy song song này giảm thời gian chờ một quyết định.

**Ưu tiên sau lượt này.** Tách dự phóng danh định khỏi giả thuyết phản ứng, chấm riêng lỗi của vai trò mới theo tuổi lệnh. Kiểm tra thời điểm mở clip và thay thế CONTROL trước khi chỉnh chiến thuật. Nếu cần giảm độ trễ, đối chiếu việc chia tập lệnh gốc giữa worker dưới cùng danh mục ý định và cùng ngân sách, đo lại chi phí truyền dữ liệu và xếp hạng. Chưa tích hợp ứng dụng hoặc suy luận thắng thua từ replay.

Mốc tĩnh 8392cde, tối ưu chuyển động 4e0578b, sửa tính nhất quán và can thiệp của thủ môn 1eb7f1a. DLS Lab 1.1 giữ nguyên. Không có điều khiển thiết bị, game, RL hoặc thay đổi gameplay.

## Cách tái lập

Từ thư mục dls-lab-11, dùng Node 26.13.1 và Git với lịch sử cục bộ đầy đủ. Dữ liệu cần có tại ../scratch/DLS27-contact-167, ../dls-lab-1/evidence và evidence. Không đưa dữ liệu raw vào Git. Các lệnh sau ghi lại tệp kết quả cùng tên trong research/validation. Giữ một bản sao trước khi chạy lại nếu cần bảo toàn số đo.

```powershell
node research/validation/data.mjs
node research/validation/events.mjs
node research/validation/commands.mjs 8392cde
node research/validation/commands.mjs current
node --test test/*.test.mjs research/validation/invariants.test.mjs
node research/validation/paired.mjs
node research/validation/strategy.mjs
foreach ($case in 'lab11','early','previous','static1','static','shallow','limited','current','workers2','workers4') {
    node research/validation/bench.mjs $case
    if ($LASTEXITCODE -ne 0) { throw $case }
}
node research/validation/report.mjs
```

[results.json](results.json) tổng hợp từ các tệp cục bộ. [corpus.json](corpus.json) chứa SHA-256, nguồn, chỉ số khung và phân tầng. Bản dữ liệu cũ và sau thay đổi cho cùng SHA-256 của corpus.json. [revisions.mjs](revisions.mjs) nạp bốn module mỗi mốc trực tiếp từ Git bằng hook Node, dùng chung engine không đổi. Thư mục motion-only ghi kết quả tại 4e0578b khi tên cấu hình là current. Muốn tái tạo riêng phần này, dùng bản sao kho với bốn file src/*-14.mjs tại 4e0578b cùng harness hiện tại rồi chạy các cấu hình shallow, limited, current và workers. events-before.json và initial-failure.txt giữ bằng chứng trước sửa. Lần thu events-before chưa thêm trường active và activeAt.

## Mẫu và giới hạn suy luận

- 58 tệp contact 39.200 byte mỗi bản ghi gồm 8 byte bao ngoài. Bỏ ba bản sao trùng SHA-256. Còn 55 tệp, 317.109 khung, 211.703 cặp kế tiếp hợp lệ. Có 575 tick lặp và 685 đứt đoạn giữa các khung được nhận. Không nối qua đổi pha, đứt tick, lệch bộ đếm hoặc đổi thuộc tính. Quét dữ liệu tương thích nhất, không chuyển dữ liệu tầng field thiếu trạng thái thành contact giả.
- Lấy 1.974 gốc trận đủ 22 người cách nhau ít nhất 61 chỉ số tệp. Số mẫu thay đổi theo chân trời do kiểm duyệt dữ liệu thiếu. Số quan sát người lớn hơn số gốc. Nhiều khung cùng trận có tương quan. Ba kho là phân tầng nguồn, không đồng nghĩa ba tập độc lập thống kê. Dữ liệu lịch sử từng được dùng nghiên cứu. Tập dự phòng chỉ tách khỏi các khung phát hiện lỗi, chưa có trận mới chưa từng thấy.
- [commands.mjs](commands.mjs) chỉ lấy ý định đầu tiên đã ghi ở chain-rows.json và snapshot tại t. Kiểm tra diễn biến thật bằng raw, dừng ở lỗ dữ liệu. Dùng nhánh đầu danh định, tiếp tối đa hai lần nếu cùng người, cùng nút, cùng lực và còn queue. Cột any chỉ là bao phủ các nhánh đầu. Không chọn kết quả có lợi dựa trên nhãn. Không chấm 32 chuỗi đổi hoặc hủy lệnh bằng giả định chỉ nhấn một lần. Ba tình huống một chạm cơ bản quá ít để kết luận.
- [events.mjs](events.mjs) tách dự báo khi đã có lịch đá, chẩn đoán khi biết xoáy, và dự báo sau phát. Tại tick trước phát, lệnh wait một tick là phép cô lập bộ phân xử. Sau phát, lấy điểm ứng viên từ race, đọc Pitch Control qua controlAt ở đúng vị trí và độ cao đó. Đã biết người phát, không suy ra danh sách việt vị thật. Chỉ so bốn mốc trên cùng tình huống còn bóng tự do, có đủ bốn dự báo và quan sát được sự kiện tiếp theo sau hơn 30 tick, tối đa 150 tick. Chạm tiếp theo không nhất thiết là khống chế thành công.
- Số đo thời gian dùng performance.now, không gồm đọc raw và băm kết quả. Mỗi cấu hình 6 lần làm nóng rồi 36 gốc, mỗi pha 12, lấy đều ba nguồn. Cùng frame, không có lịch sử Pilot tích lũy. Worker xử lý nhiều gốc độc lập, khởi tạo và làm nóng trước khi bấm giờ. Một lượt trên máy sử dụng thực, không có khoảng tin cậy hiệu năng. Đơn vị sân là Q=32768. Không quy đổi sang mét hoặc thời gian thực của trận.

