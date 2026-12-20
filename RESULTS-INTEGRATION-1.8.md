# DLS Lab 1.8 · Điều khiển liên tục với hai vòng quyết định

Nhánh `integration/continuous-intent` bắt đầu từ `05ba834`. Các mốc nghiên cứu trước và dữ liệu của phiên chơi cũ được giữ để đối chiếu. Bản này chưa thử trong game.

## Cách chạy

Dùng Node.js từ 24. Tại thư mục dự án chạy `npm start`, mở [giao diện cục bộ](http://127.0.0.1:5090), chọn **Incremental · hai vòng**. Khi đã ở trận Exhibition ngoại tuyến 22 cầu thủ, nhấn **Tự chơi 5 phút**. Nút **Dừng điều khiển** kết thúc phiên. Muốn đối chứng, chọn **Planner 1.1 · đối chứng** trước khi bắt đầu phiên khác. Cả hai chế độ dùng chung các kiểm tra an toàn của bản tích hợp. Nếu đã mở máy chủ cũ, hãy dừng nó và chạy lại để nạp đúng mã.

`npm run replay` mở máy chủ chỉ xem tại [cổng 5091](http://127.0.0.1:5091). Web replay tính hai bước trên cùng một quan sát để soi phương án và bản đồ. Chế độ này không mô phỏng độ trễ worker. Chuyển đến một mẫu không liền kề sẽ đặt lại lịch sử replay.

## Từ quan sát tới đầu ra

1. `PlanningLoop` giữ một tác vụ đang chạy và duy nhất mẫu mới nhất đang chờ cho mỗi worker. Phản hồi nút và bản tin vẽ giao diện không giải phóng tác vụ. Mỗi kết quả gắn với đúng job, thế hệ và chỉ số bản ghi. Nếu worker chiến thuật hỏng, vòng nhanh vẫn hoạt động. Lỗi worker nhanh kết thúc phiên.
2. Incremental dùng tối đa bốn lượt mở rộng với ngân sách mềm 60 ms cho mỗi đợt tính trực tiếp. Một lần mô phỏng có thể vượt ngân sách. Đề xuất mang mục tiêu, điểm đích, người nhận hoặc người kèm, yêu cầu hỗ trợ, khoảng giá trị và mốc quan sát. Không truyền lực, góc joystick hay lệnh nhấn từ đề xuất xuống actuator.
3. Tuổi mục tiêu tính từ mẫu gốc, tối đa 15 tick hoặc 250 ms, rút ngắn theo thời lượng hoặc thời điểm đến dự kiến. Vòng nhanh chạy độc lập, tính lại phương án trên mẫu của mình. Lệnh có giới hạn 55 ms và tối đa 4 tick, còn phải đúng thời hạn tiếp xúc và ngữ cảnh. Lệnh dùng gợi ý phải còn cả hạn gốc lẫn hạn lệnh. Thay thế mục tiêu cùng loại không gia hạn lệnh cũ.
4. Đổi cầu thủ, chủ bóng, nhiệm vụ, pha, trạng thái hàng chờ tấn công, tiếp xúc mới ngoài nhịp dẫn bóng, mất đồng bộ hoặc phản hồi commit làm mất hiệu lực công việc liên quan. Mẫu trước cạnh nhấn không được xếp lại sau commit. Khi đang tích lực, bộ thực thi giữ quyền nhả nút theo phản hồi, có thể hủy vì an toàn hoặc chuyển người. Giữ joystick qua khoảng trống ngắn vẫn chịu watchdog cũ.
5. Trước khi nhấn, kiểm tra hướng đã đo, trạng thái nút, thời gian còn lại, lịch chạm và quỹ đạo với hướng thực tế. Loại trường hợp đổi người nhận, sai loại hành động, bị chặn hoặc quá hạn. Thao tác chờ và lệnh đang đệm không tự sinh hướng hay lần nhấn. Chỉ bọc lót có yêu cầu hỗ trợ mới đề nghị giữ màn hình.

## Lựa chọn chiến thuật

- Ở gốc đang giữ bóng, kiểm tra sơ bộ đường sút, hành lang rê theo quán tính và đích chuyền để xếp thứ tự tìm kiếm. Thứ tự này ưu tiên cơ hội sút khả thi, hành lang tiến gần cầu môn, đường chuyền khả thi rồi hướng thoát. Đó là thứ tự xét trong ngân sách hữu hạn. Giá trị chiến thuật vẫn dùng các khoảng đã lan truyền từ nhánh con. Không dùng cùng hướng và cùng nhóm để tìm lại người thắng.
- Hai vòng dùng chung phép tính ngược lực sút danh định và kiểm tra biến thiên hướng, lực, tầm cản thủ môn. Vòng nhanh thử lại động tác đang căn hướng và khảo sát các hướng sút luân phiên. Quỹ đạo đạt kiểm tra được ưu tiên dứt điểm. Đây là mô hình hữu hạn, có thể bỏ lỡ một góc sút giữa hai mẫu.
- Xét thời gian đối thủ tới bóng, khả năng đổi nhiệm vụ, độ trễ xoay người nhận, khoảng trống, vượt tuyến, giá trị ở lần chạm tiếp và vòng chuyền lặp. Khi đang có lối rê tiến, đường chuyền cạnh tranh nếu cải thiện triển vọng, vượt tuyến có lợi hoặc giải phóng bóng trước áp lực. Luôn dành chỗ xét một đường chuyền sệt lùi có khoảng trống khi có ứng viên. Bóng bổng vẫn phải vượt kiểm tra đường bay. Đón bóng, cắt quỹ đạo và che hướng nhận được tính lại trên đường bóng mới.
- Khi phòng thủ, cả hai vòng dùng chung mô hình thời gian áp sát và gọi hỗ trợ ở gốc. Vòng nhanh kiểm tra lại người kèm, thời gian đến và khoảng trống bị bỏ lại. Trong đoạn 572–657, bản thử ban đầu đề nghị gọi người dù đồng đội tới muộn hơn chân trời 105 tick. Đã chuyển ràng buộc này lên trước tìm kiếm và giữ bước kiểm tra cuối. Các trạng thái giả lập ở sâu không thừa hưởng ràng buộc đo ở gốc.
- Khi chỉ khác thời gian tương đối, trạng thái con trùng quan sát vật lý có thể gợi ý thứ tự xét. Chỉ dùng lại giá trị và cây trên cùng quan sát và cấu hình. Không sao chép đồng hồ, lệnh hay giá trị nhánh giả định sang mẫu mới.

## Đọc nhật ký

Ghép theo phiên, `index`, tick gốc, thế hệ và job từng worker. `strategy-result` là đề xuất và các phương án đã xét. `decision` là kết quả vòng nhanh, có `accepted`, `blocked`, `declined`, `source`, `goal` và danh sách phương án riêng. `goal-end`, `plan-end` và các sự kiện skip cho biết mục tiêu hoặc mẫu nào bị thay thế. `control-plan.fresh` là kế hoạch đã qua cổng của ControlCore. `submitted` chỉ cho biết có cập nhật đích điều khiển. `preflight` ghi hướng đo và lý do chặn. `commit` là cạnh nhấn tích lực đã gửi. Xem tiếp `rt-matched`, `commit-end` và `contact` để phân biệt phản hồi, nhả nút và tiếp xúc thực tế. Số lần nhấn A không dùng thay cho số cú sút. Sự kiện mã 2 được tách theo đội và trường hợp không xác định.

## Kiểm chứng ngoại tuyến

Node.js 26.13.1 trên máy hiện tại. `npm test` đạt 49/49, không bỏ qua kiểm thử. `node --check live.mjs` và `node --check web/app.js` đạt. Máy chủ chỉ xem trả về cả hai chế độ với bản đồ ở chân trời 30 tick. Chưa kiểm tra trực quan trong trình duyệt hoặc điều khiển thiết bị.

`npm run check:continuous` cần bản ghi cục bộ `live-1797736846879.raw` và tệp JSON cùng tên. Chương trình đọc theo nhịp thời gian đã ghi, đi qua Monitor, Timeline, hai worker, ControlCore và yêu cầu dựng giao diện định kỳ. Không mở kênh điều khiển. Đây là ba đoạn có chủ đích từ cùng một hiệp. Số liệu thời gian có thể thay đổi theo tải máy.

| Tick | Bối cảnh | Mẫu | Sẵn sàng | Có kế hoạch còn hiệu lực | Trong đó khớp gợi ý |
|---|---|---:|---:|---:|---:|
| 572–657 | Đối thủ có bóng | 79 | 68 | 60 | 28 |
| 1555–1678 | Bóng tự do | 124 | 121 | 113 | 39 |
| 2046–2143 | Đội mình có bóng | 97 | 93 | 86 | 9 |
| Tổng | | 300 | 282 | 259 | 76 |

23 mẫu sẵn sàng thiếu kế hoạch mới hợp lệ. Không thể suy ra 23 lần nhả joystick. Trong pha đội mình giữ bóng, vòng nhanh thường tự chọn. Có 37 kết quả nhanh được nhận nhưng bỏ gợi ý vì không xác nhận được đường sút, 15 vì đang căn phương án trước, 21 vì ưu tiên dứt điểm. Đây là số bản tin theo mẫu, nhiều bản tin có thể thuộc cùng một pha. Khớp gợi ý không chứng minh gợi ý đã thay đổi hành động.

Ở thử nghiệm riêng, dùng chuỗi tick 2118–2138 với đồng hồ mô phỏng 17 ms mỗi mẫu và đầu ra giả. Tại tick 2137, phương án sút A lực 8 tick đi qua kiểm tra với hướng đo khoảng 176,92°, khác hướng đặt khoảng 177,29°. Đầu ra ghi một cạnh nhấn A. Ở tick 1085, đổi người nhận dự kiến khiến bước kiểm tra từ chối. Đây là kiểm tra đường truyền lệnh, không thể kết luận bóng sẽ vào lưới hay đồng đội sẽ nhận được bóng.

Khi thử trực tiếp, ưu tiên xem lại những pha có góc sút, đường chuyền bị cắt, khả năng dẫn tiếp sau nhận bóng và vị trí bị hở khi gọi hỗ trợ. Đối chiếu mục tiêu, quỹ đạo, lệnh, phản hồi và kết quả từng pha. Chưa có bằng chứng về hiệu quả ghi bàn hay tỷ lệ thắng của bản mới.

### Đầu ra lượt phát lại ghi trong bảng

```json
[
  {
    "start": 572,
    "end": 657,
    "own": 0,
    "free": 0,
    "opp": 79,
    "fast": 75,
    "accepted": 73,
    "strategy": 24,
    "goals": 19,
    "guided": 37,
    "ready": 68,
    "fresh": 60,
    "freshGuided": 28,
    "decisions": {
      "cover": 60
    },
    "declined": {
      "coverage-loss": 8
    }
  },
  {
    "start": 1555,
    "end": 1678,
    "own": 0,
    "free": 124,
    "opp": 0,
    "fast": 123,
    "accepted": 119,
    "strategy": 47,
    "goals": 42,
    "guided": 43,
    "ready": 121,
    "fresh": 113,
    "freshGuided": 39,
    "decisions": {
      "loose": 13,
      "finish": 28,
      "receive": 72
    },
    "declined": {
      "no-arrival": 3,
      "finish-priority": 23,
      "no-verified-shot": 25,
      "no-verified-receiver": 9,
      "stage-changed": 3
    }
  },
  {
    "start": 2046,
    "end": 2143,
    "own": 97,
    "free": 0,
    "opp": 0,
    "fast": 96,
    "accepted": 96,
    "strategy": 25,
    "goals": 23,
    "guided": 11,
    "ready": 93,
    "fresh": 86,
    "freshGuided": 9,
    "decisions": {
      "drive": 44,
      "advance": 24,
      "finish": 18
    },
    "declined": {
      "no-verified-shot": 37,
      "aligning-previous": 15,
      "finish-priority": 21
    }
  }
]
```
