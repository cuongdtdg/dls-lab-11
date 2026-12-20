# DLS 27.020 · Lõi dự báo theo sự kiện

[Bàn giao tĩnh](static-handoff-14.md) là tài liệu hiện hành cho giao diện nghiên cứu, mốc quyết định và tiêu chí kiểm chứng.

Đây là bản triển khai nghiên cứu tách khỏi ứng dụng 1.1. Chưa chạy mã, phát lại, đo hiệu năng hoặc đối chiếu trận. Các quan sát lịch sử dưới đây thuộc giai đoạn xây dựng kho mô hình.

**Cập nhật sau ff1a3d1** — [Phản ứng hai đội và tìm kiếm chiến thuật](tactics-14.md) mô tả mô hình hiện tại, các giả thiết và tiêu chí kiểm chứng. Phần dưới giữ lại mô tả phiên bản trước để đối chiếu, đặc biệt về regret, bề rộng tìm kiếm và cách xử lý đối thủ có bóng.

## Sai lệch tìm thấy khi đọc mã fa92303

| Vị trí cũ | Hệ quả suy ra từ mã | Cách xử lý hiện tại |
|---|---|---|
| nextStateFor có response.ball nhưng không chép vào next.ball | Nhật ký tiếp xúc và bóng đầu vào bước tiếp có thể khác nhau | Chỉ thay bóng trong transition, sao ra response khi kết thúc |
| launchBall nối thêm vận tốc vào cả 10 phần tử | step vẫn đọc vận tốc cũ ở chỉ số 3…5 | Mọi lần phát bóng tạo 3 tọa độ, 3 vận tốc, 3 thành phần xoáy và tốc độ |
| reach(a,target) | Hàm cần x,y riêng, phép trừ với mảng hoặc undefined sinh NaN | Truyền từng trục đúng đơn vị, xét cả delay và đầu mút pose |
| queueAfter giữ phím suốt duration, ánh xạ shot thành B | Lực và tuổi lệnh phụ thuộc thời gian bay, hành động không nút làm đóng băng queue | A cho yêu cầu dứt điểm, B chuyền thấp, C bổng, tick cạnh riêng trên cả ba queue |
| Ấn định người nhận tại target, thời điểm kết thúc khác độ dài quỹ đạo | Có thể nhận bóng chưa đến, bỏ qua cắt bóng giữa đường | Duyệt tick đến sự kiện, tách yêu cầu, trợ giúp, người chạy và người chạm |
| stateKey lượng tử hóa, bỏ qua vz, spin, delay và queue | Có thể dùng lại policy của tình huống khác | Bỏ memo trạng thái. Chỉ tái dùng bảng bất biến và hình chiếu cục bộ ở cùng một nút |
| Ưu tiên từ điển theo an toàn, nhiều hằng số, hệ số cố định mỗi cạnh | Thiên lệch giữa hành động ngắn và dài, khó phân biệt sút ra ngoài với cản phá | Giá trị cơ hội có dấu, khoảng kịch bản, chiết khấu theo tick và so sánh regret |

## Luồng tính toán và bằng chứng

1. [Trạng thái](../src/forward-state-14.mjs) nhận snapshot contact qua createDecisionContext. Chỉ giữ dữ liệu hiệu chuẩn dùng lại, tách lệnh đã đọc và giải lịch khóa ngay tại gốc. players giữ đơn vị nguyên, actors là hình chiếu theo Q = 32768 ở biên quyết định. Thời gian tương đối tính từ snapshot và tick tuyệt đối cùng tăng một đơn vị mỗi bước. Lệnh chờ của mỗi người được lấy theo thứ tự D−1 đến 0. Mỗi tick dùng ramp, smoothTurn, cap, velocity và drift giảm theo 3/4. Khi không có clip chạy tương thích, dùng speed và đánh dấu approximatePose. Nội suy qua khoảng trễ tới end, vel là giả thiết.
2. [Tạo cú đá](../src/forward-kick-14.mjs) tiến chain-input.transition trên từng tick. Với lệnh mới, cạnh nhấn ở inputDelay, giữ n tick, cạnh nhả tại inputDelay+n. Mốc bão hòa, tuổi và hạn do packet thực sự quyết định. Trường hợp dọn sớm dùng earlyDrop với ETA dự phóng. Lịch dự đoán thử các k của danh mục KICK, chiếu người và bóng tới k, lọc pool, xét lại ở hạn. Lịch KICK đã quan sát dùng resolve và dải spin riêng. Không dùng vận tốc sự kiện tương lai.
3. Trợ giúp B dùng pass/race trên người đã tiến tới tick chạm, lead bổ sung bằng 0. Nhánh tạt dùng flow-context, cú A dùng inCone, correct và shotParams, C dùng loft từ live.json. Tính lại capped, dispersion, giới hạn theo clip và classify. Cửa dz của CONTROL và KICK khác nhau. Clip phù hợp độ cao chỉ là ứng viên. Xem các mục 17/12 về CONTROL/KICK và lịch có thể bị thay trong [ghi chép engine](../../scratch/DLS27-phan-tich-tran-dau.md).
4. [Chuyển trạng thái](../src/forward-events-14.mjs) dùng step cho bóng tự do. Khi đang rê, tạm vận chuyển độ lệch XY theo người giữ. arrival có xét độ cao, trễ và vận tốc cho hai trường hợp đổi hướng ngay hoặc tiếp tục lệnh cũ. meet tìm biên độ làm nhỏ sai số vị trí tại ETA bằng cách tiến lại động học. Xếp lại khi hụt ETA và ở +15, mốc tham khảo từ phân tích cũ, chưa phải quy tắc đổi nhiệm vụ của engine. Chỉ kiểm tra chạm trên các vị trí đã tiến. Người tới đầu không tự động thắng. Vận tốc trước khống chế được lưu riêng. Khi thủ môn có clip khả thi, tách nhánh chặn tại chính tick đó và tiếp tục nhánh bóng bay. frameRisk, point và gate dùng cho cả hai cầu môn.
5. [Quyết định](../src/decision-core-14.mjs) sinh ứng viên từ từng trạng thái con. Việc chuyển selected khi bóng còn bay là giả thuyết cần quan sát. Nhánh chưa chuyển người khi người khác đã có bóng dừng mở rộng. Nhánh KICK trực tiếp và CONTROL có thể cùng tồn tại. Điều kiện dùng policy con là quan sát phân biệt được sự kiện và quyền điều khiển của nó. Chưa có bộ hợp nhất quan sát trực tiếp.

## Đọc kết quả

- planFrame trả về root, policy và số nút. policy.alternatives chứa giá trị và regret của các ứng viên đã mở. omitted đếm ứng viên chưa mở do giới hạn bề rộng.
- forwardAction cho kết quả một bước và giá trị tại đích. transitionAction nhận trạng thái hiện tại cùng ứng viên từ generateActions. Không đưa trạng thái con qua bộ đọc snapshot lần nữa.
- Mỗi nhánh lưu thời lượng, formation, lastKick, contactEvent và corridor riêng. fieldFor(parent, child.corridor) dùng mốc tương đối với parent. fieldFor(child) dùng hình học ở cuối cạnh. Điểm hành lang chứa at và height theo đơn vị sân, time tính bằng tick. Khi có nhiều lần bóng qua một ô, bản đồ chỉ hiển thị mốc gần nhất theo không gian. Lõi chuyển trạng thái vẫn duyệt từng tick.
- Thay đổi API nghiên cứu so với fa92303 gồm yêu cầu snapshot contact đủ hai thủ môn, value dạng {lower,upper} vô hướng, vai trò nằm trong players, và bản đồ dày được tính khi yêu cầu. Không nối vào runner.

## Mục tiêu và giả định

Với ETA của một đội trong khoảng [e,l] và bóng đến lúc t, dùng [max(e,t), max(l,t)]. Cận chênh lệch là [e_địch − l_ta, l_địch − e_ta] sau khi đồng bộ. Nếu cả hai đội có thể chờ bóng trước khi bóng tới, điểm đó có thể bị tranh chấp. Hai giả thiết chuyển hướng không bao quát mọi lệnh. Chữ guaranteed trong helper cũ chỉ áp dụng trong phạm vi giả thiết.

Giá trị cơ hội dựa vào độ mở khung thành trừ hợp các vùng che của hậu vệ, có dấu theo phía tấn công. Cận thuận lợi xét thêm điểm nhận đạt được theo hàng chuyền B danh định. Cận bất lợi xét nguy cơ mất bóng. Nhánh qua mặt phẳng cầu môn hợp lệ nhận ±1, ra ngoài hoặc việt vị tạm bằng 0. Ngoại lệ dội khung và tranh chấp chưa phân xử dừng ở biên bất định. Chưa mô hình hóa giá trị quả phát lại.

Mỗi cạnh dài d tick nhân giá trị tiếp theo với 2^(−d/H). Ghép hai cạnh d1,d2 cho cùng hệ số với d1+d2. Lấy min và max qua phản ứng ngoài quyền lựa chọn. Nếu có điểm cắt thay thế, mở rộng khoảng bằng giá trị đối ứng tại tick đó. Regret của a là max(0, max_{b khác a} U_b − L_a). Đây là lựa chọn cục bộ cho các khoảng độc lập, có thể quá bảo thủ khi phản ứng tương quan. Không tương đương tối ưu xác suất thắng, không chứng minh cận toàn cục. Giới hạn độ sâu 3, bề rộng 6, H và mốc ngừng mở rộng 390 tick, cửa sổ bay 180, inputDelay 2 và assist 2 là cấu hình nghiên cứu. Một cạnh đã mở có thể đi qua mốc ngừng mở rộng.

## Việc dành cho giai đoạn kiểm chứng sau

- Tách thời điểm lệnh được chấp nhận, mở hoạt ảnh, đổi lịch, thời điểm chạm và thời điểm nhận lại điều khiển. Đối chiếu độc lập khi có sẵn phím giữ, lệnh sắp hết hạn và chuyển CONTROL sang KICK.
- So sai số tại từng tick của người, bóng và tư thế. Tách đường bay đã biết vận tốc đầu khỏi dự báo trước nút. Đo độ phủ của các mẫu xoáy, lệch hướng và lỗi cao độ. Hai biên và điểm giữa không bảo đảm bao phủ cực trị.
- Đối chiếu thứ tự người chạm, sai số điểm đón, chuyền bị cắt, tiếp xúc đồng tick, đầu và vô lê, bóng chạm khung, cứu thua và bóng bật. Chưa có mô hình đầy đủ cho biến đổi XY của hoạt ảnh, ngã, phân xử nhiều va chạm, hao thể lực tương lai hoặc quyết định chuyền của đối thủ.
- Đánh giá các hành động bị bỏ do giới hạn tìm kiếm, phân biệt hiệu quả của mô hình với kết quả chiến thuật. Chưa có số đo chi phí hoặc bằng chứng đáp ứng thời gian thực.

