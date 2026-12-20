# Chốt rà soát tĩnh · Forward model 14 · DLS 27.020

Mốc đối chiếu 29160c0. Tài liệu này quy định cách đọc mã hiện tại. [Mô hình sự kiện](forward-model-14.md) và [phản ứng hai đội](tactics-14.md) là lịch sử nghiên cứu. Những mô tả cũ về mốc sau chuyền, giả định bóng B luôn sát đất, số tick tích lực, phân loại ô sân và ngân sách được thay thế bên dưới.

**Trạng thái bàn giao** — Đã đọc, phân tích tĩnh và chỉnh mã. Chưa chạy, kể cả kiểm tra cú pháp, nạp module, kiểm thử, replay, đo tốc độ hoặc game. Không có kết quả định lượng mới. Chưa nối runner hay điều khiển. Chỉ dùng các file nghiên cứu riêng.

## Phạm vi và căn cứ

| Khối | Vấn đề tìm thấy khi đọc | Quyết định |
|---|---|---|
| [Trạng thái](../src/forward-state-14.mjs) | Đọc tiếp dù thiếu lịch lệnh hoặc bảng độ cao giữa hai đội không đồng bộ. Hai nơi đặt mặc định cấu hình | Một bộ mặc định và kiểm tra đầu vào. Giữ đồng hồ nguyên và tách dữ liệu gốc khỏi lệnh giả định |
| [Tạo động tác](../src/forward-kick-14.mjs) | Nút bão hòa có thể kích hoạt trước lúc nhả. Nhánh B ở cánh tính trợ giúp hai lần với hai độ trễ. Duyệt lại từ tick 0 ở từng mốc clip | Dùng cùng thời điểm sẵn lệnh. Tái dùng hình học và kiểm tra lân cận của nhánh cánh, một lần trợ giúp thứ hai với lead=0, đúng mức assist. Tiến một bản sao qua các mốc tăng dần |
| [Chuyển trạng thái](../src/forward-events-14.mjs) | Ta có thể phải chờ đến lúc nhận bóng, họ được xét lại ngay lúc phát. Hụt lịch có thể kéo quả bóng trở lại người cũ | Hai đội dùng cùng cửa ra sau chuyền. Tách nhánh đổi người và chưa đổi, xét lại nhiệm vụ sau chuyển người. Tách bóng khi hụt lịch đang giữ. Dừng khi gốc quả đá khóa lệch quá bán kính tiếp xúc mô hình |
| [Pitch Control và giá trị](../src/decision-core-14.mjs) | Dùng điểm chạy thay điểm bóng, chặn quãng bay ở đích ngắm. Có thể trừ trễ người giữ hai lần hoặc lấy người cùng đội làm người giữ. Chỉ xét lần cắt đầu | Giữ riêng đích, điểm bóng, độ cao, tốc độ. So ETA đối thủ với độ trễ chính người giữ. Lấy cực trị cắt riêng từng phía, kể cả đường bay qua ranh giới quyết định |
| Tìm kiếm | Nhãn ý định ẩn có thể mở những chính sách khác nhau từ cùng quan sát. Cùng một số lần chuyển có thể tương ứng khối lượng mô phỏng rất khác | Ngừng đi sâu ở quan sát trùng. Phải có đủ ô phản ứng. Bổ sung đo và giới hạn bước cập nhật cả đội. Loại phương án đang dở khi hết hạn |

Các căn cứ chính là [bộ giải mã](../engine/frames.mjs), [dữ liệu mở rộng](../engine/core/scratch/DLS27-contact-167/snapshot.mjs), [chuyển hàng đợi](../engine/core/scratch/DLS27-contact-167/chain-input.mjs), [nhánh cánh](../engine/core/scratch/DLS27-contact-167/flow-context.mjs), [hàng chuyền và dự phóng](../engine/core/scratch/DLS27-forecast-167/engine.mjs), [động học người](../engine/core/scratch/DLS27-field-167/predict.mjs), [bóng](../engine/core/dls-lab/src/physics.mjs), [nhiệm vụ](../engine/core/scratch/DLS27-reactions-167/model.mjs), [lịch đã khóa](../engine/release.mjs) và [giá trị góc mở](../src/territory.mjs). Giữ nguyên các module dùng chung với 1.1. Model 12/13 là lịch sử thiết kế, chỉ dùng phép tính biên kiểm soát từ model 13 trong lõi đang xét.

## Giao diện sử dụng khi được phép chuyển giai đoạn

Đầu vào là snapshot contact đã giải mã, có dữ liệu mặt sân, phase 1 và hai thủ môn hoạt động. Không dùng JSON thay Buffer hoặc nạp đối tượng con qua bộ đọc gốc. Tầng quan sát vẫn phải xác định phiên, thứ tự khung, độ mới, đổi người và độ lệch giữa các lần đọc. Một snapshot đạt điều kiện cấu trúc không chứng minh mọi trường cùng tick.

| Hàm xuất từ decision-core-14.mjs | Hợp đồng |
|---|---|
| observationIssue(frame) | null hoặc lý do từ chối khung. Các trường cần đúng định dạng bộ giải mã gốc |
| createDecisionContext(frame, config) | null nếu không dùng được, còn lại trả state và config. Cấu hình sai miền ném RangeError. Mọi nút dùng cùng thang thời gian và hệ số chiết khấu |
| initialState(frame, config) | Trạng thái hoặc null. Không sửa trực tiếp state, bảng, bộ đệm và ứng viên đã trả về |
| generateActions(state) | Danh sách đề xuất trước lọc và xếp hạng. Chỉ dùng ứng viên sinh tại đúng nút. Không dùng lại số thứ tự qua lần cập nhật khác |
| transitionAction(state, action) | Các kết quả ngoài quyền quyết định cho một ứng viên. Tự lập danh mục phản ứng. Mảng trống là không có chuyển hợp lệ |
| stateValue(state) | Khoảng giá trị tại nút. unresolved giải thích một số điểm dừng chưa xác định |
| fieldFor(parent, child.corridor) | Lưới 18 × 27 ở gốc của cạnh, gắn ô với mẫu gần nhất theo không gian. Có kiểm tra tick gốc nếu mẫu mang tick tuyệt đối. fieldFor(child) cho hình chiếu ở nút con |
| forwardAction(frame, candidate, config) | Dùng chỉ số của generateActions cùng gốc hoặc mô tả khớp duy nhất. Từ chối ambiguous-candidate. value của từng nhánh ở đích, oneStep ở gốc, bands theo điều kiện chung. Đây là phép phân tích một hành động đầy đủ, không nhận hạn công việc của cây |
| planFrame(frame, config) | unavailable khi khung không hợp lệ, observe khi cần chờ hoặc chưa có ứng viên đủ đánh giá, planned khi chọn được trong số ứng viên đã xét. Đọc policy.action, alternatives, coverage, omitted, branches và budget. Chỉ hành động đầu tiên là quyết định tại gốc |

Người tích hợp cần lấy lại quan sát trước quyết định sau. Không truyền toàn bộ policy sang giao diện theo từng tick vì chứa trạng thái, bảng và nhánh lớn. Không giải mã lại trạng thái mô phỏng như một bản ghi gốc. Chưa có cam kết tương thích với giao diện nội bộ của các bản nghiên cứu cũ.

## Quy ước và bất biến

- Đồng hồ tick tuyệt đối và time từ gốc đều là số nguyên. Một cạnh có duration = child.tick − parent.tick = child.time − parent.time. corridor[j] tương ứng j+1 tick từ đầu cạnh. Mỗi mẫu gồm tick, time, at, height, phase và source nếu biết người phát. Không suy ra mili giây từ tốc độ chạy máy.
- Q = 32768. players.x/y, vx/vy, ball, end, vel, lệnh chờ và lịch tiếp xúc dùng số nguyên gốc. Vận tốc là đơn vị gốc mỗi tick. actors.xy, target, origin, endpoint, at và height dùng đơn vị sân. proposal.speed và ball[9] giữ đơn vị gốc mỗi tick. Không coi spin là vận tốc dịch chuyển.
- ball có đúng mười thành phần X, Y, Z, Vx, Vy, Vz, A, B, F, tốc độ. Khi có nhiều biểu diễn, release.ball là nguồn chuẩn cho tiến bóng, velocity là ba thành phần đã phát, v của strike là yêu cầu trước giới hạn. Độ cao mặt bóng quy ước 4119.
- deg là độ điều khiển, 0 hướng +Y, 90 hướng −X. aim và góc engine có 16384 đơn vị mỗi vòng. n là số tick lực 1…30, tách khỏi độ trễ đầu vào. Với lệnh mới, tick sẵn sàng bằng inputDelay + n − 1[n=30] theo chain-input. Chỉ trừ phần lực đã giữ một lần khi tiếp tục. Queue đã nhả phải qua bước giảm tuổi thọ trước khi dùng. Cửa sổ 105 tick không chứng minh sẽ xảy ra KICK.
- Actor id 0…21, slot 0…10 trong đội. owner, selected, người được trợ giúp, người đang chạy và người chạm là các biến khác nhau. owner rỗng có thể là bóng tự do hoặc tranh chấp. Không tự động cấp quyền cho người có ETA nhỏ nhất. ETA 391 là ngoài bảng 0…390. Lệnh giữ, lực, tuổi, dấu bấm và góc không được chia sẻ dưới dạng đối tượng có thể sửa chéo.
- Khi qua sự kiện chạm, kiểm tra lịch khóa, người cản, độ cao, tốc độ, quyền sở hữu và quyền điều khiển. Mốc 15 tick sau phát là quy ước xét lại đối xứng nếu chưa có sự kiện sớm hơn, không tuyên bố engine đổi người đúng lúc đó. Nếu lookahead ngắn hơn, dùng mốc ngắn hơn. Cú được phân loại sút tiếp tục qua cửa thủ môn/khung. Khi lệch gốc khóa quá 16384 đơn vị XY, lock-origin-mismatch đánh dấu thiếu căn cứ, không dịch chuyển quả bóng theo ý muốn.

## Cách kết luận từ giá trị

B dùng cùng lượng tử vận tốc ban đầu và step với passRow để lấy thêm Z và tốc độ theo từng tick. C dùng quỹ đạo tới lần chạm đất đầu. Hai lần lặp dự phóng người nhận vẫn là xấp xỉ. endpoint là điểm bóng danh định trên tia theo quãng đường đã tính, có thể vượt target hoặc ra ngoài sân. open chỉ chứng nhận đã qua bộ lọc đường khống chế thông thường. Bóng nhanh hơn 12549 không được ghi nhận là khống chế sạch, vẫn có thể sinh phương án đá nối hoặc chắn bóng. Bộ lọc không chứng minh kết quả sau trợ giúp và hoạt ảnh.

Ô sân dùng own-edge, opponent-edge, contested hoặc unknown. ownCount thay guaranteedCount. Giá trị trực tiếp dựa vào góc mở và phần khung thành không bị che. Cơ hội đường chuyền chỉ mở rộng biên thuận lợi nếu vượt bộ lọc. Hai đội đều có thể mất quyền. Kết quả ra biên hoặc việt vị tạm bằng 0. Dội khung và các điểm dừng chưa biết không được coi là bàn hoặc cứu thua chắc chắn. Đây là khoảng theo giả thiết, không phải khoảng tin cậy thống kê hay giới hạn toán học của xác suất ghi bàn.

Mỗi cạnh nhân giá trị đích với 2^(−duration/halfLife). Mỗi cơ hội đánh chặn giả định dùng mốc thời gian riêng từ đầu cạnh. alternative.lower và alternative.upper có thể cùng tồn tại sau đá nối. Không cộng các cơ hội giả định hoặc chiết khấu chúng thêm một lần. Regret so trong cùng điều kiện đối thủ và hỗ trợ như [mô tả trước](tactics-14.md). Regret bằng 0 nếu chỉ một lựa chọn được chấp nhận không chứng minh lựa chọn đó tốt.

Khi tick, người được chọn, chủ bóng, bóng, XY, vận tốc, góc, mode, anim và phần hàng đợi quan sát được giống hệt trong cùng lệnh, dừng ở lá shared-observation. Không dùng tên kịch bản, nhiệm vụ giả định hoặc đích ẩn để chọn hai lệnh khác nhau. Cách này có thể bỏ lỡ một lệnh tiếp theo dùng chung. Chưa mô hình hóa nhiễu, độ trễ cảm biến hoặc trường hợp hai quan sát chỉ khác nhau rất ít.

## Ngân sách và giới hạn

Mặc định maxDepth 3, maxCandidates 8, maxTransitions 160, horizon và halfLife 390, lookahead 180, inputDelay 2, assist 2, uncertaintyTicks 0, riskBudget 2. Đây là cấu hình nghiên cứu kế thừa. maxWorldTicks mặc định null vì chưa có phép đo để quy đổi ngân sách thời gian thực.

- used là số lượt dành chỗ cho tập ý định đầy đủ, calls là số lần thực sự vào mô phỏng. worldTicks đếm bước cập nhật cả đội trong chuyển trạng thái và dò mốc chạm. Khi chạm trần trước khi đủ tập phản ứng, bỏ ứng viên dở, giữ các ứng viên đã đủ và dừng mở rộng. Nếu không còn ứng viên trả observe. Không có quyền chọn phản ứng thuận lợi vì thiếu ngân sách.
- coverage.complete chỉ áp dụng cho danh sách đã loại trùng ở nút đó. Không có chứng minh tối ưu toàn cục. ambiguous đếm nhánh trùng quan sát, unresolved trong alternatives đếm kết quả chưa giải được ngay ở cạnh đầu. nodes không tương đương số lượt chuyển.
- Dò mốc chạm có chi phí tiến người O(P × max k) thay cho O(P × tổng k) khi lịch dự phóng không đổi. Vẫn phải đánh giá trợ giúp và danh mục clip ở từng mốc. Bỏ qua việc lập danh sách chuyền cho lá bóng tự do chưa mở rộng. Hạn worldTicks không gồm meet, dự phóng riêng từng người, sàng lọc quỹ đạo, giá trị lá, cấp phát hay I/O. Chưa chứng minh đáp ứng thời gian thực.

## Cổng kiểm chứng sau khi được phép

1. Nạp module và tài nguyên, kiểm tra cấu trúc snapshot hợp lệ và bị cắt, đổi phía, thiếu thủ môn, thiếu hiệu chuẩn, mask lệch touch, nhiều người cùng giữ và chuyển người. Phân biệt unavailable với observe. Kiểm tra không sửa gốc và không thay đổi anh em khi đảo thứ tự mô phỏng.
2. Đối chiếu từng tick của queue với chain-input cho n=1, 29, 30, lệnh đã giữ, còn một tick đệm và đổi CONTROL/KICK. Kiểm tra thời lượng, thứ tự sự kiện đồng tick, hụt lịch, can thiệp thủ môn, đổi người trước chạm và không kéo bóng trở lại.
3. So phép chiếu tăng dần với dự phóng từ gốc cùng lệnh từng mốc. Đối chiếu XYZ, vận tốc và tốc độ của bảng đề xuất với step. Tách sai số đề xuất, sau trợ giúp, sau phát, sai người chạm và sai kết quả tranh chấp. Phân tầng B, C, tạt, bóng nhanh, một chạm và áp lực.
4. Cùng lệnh và danh mục, so oneStep với cây sâu một. Kiểm tra L ≤ U, đổi phía, ghép mức chiết khấu, hai lần phát trên một cạnh, quan sát giống nhau và không loại nhánh bất lợi. Thử hạn hết trước, giữa và ngay sau một danh mục. Không nhận phương án thiếu ô. Xác nhận worldTicks ≤ tickLimit khi có trần và calls ≤ used ≤ limit.
5. Dùng tập bản ghi độc lập, đối chiếu mốc 29160c0 và chính sách 1.1 trên hành động thực sự đã xảy ra. Đo sai số theo chân trời, tỷ lệ bỏ sót ý định và tỷ lệ đường được gắn sạch nhưng bị cắt. Ghi riêng số ứng viên bị bỏ và độ sâu thực. Đo p50/p95/p99 và bộ nhớ theo pha trên máy đích trước khi chọn hạn vận hành.
6. Chỉ sau khi được phép tích hợp mới đánh giá tác động của quyết định khác trên trận ngoại tuyến. Đo cơ hội tạo ra và bị đối thủ tạo ra, dứt điểm, mất bóng nguy hiểm, bàn và kết quả. Không suy ra thắng thua phản thực tế từ replay.

**Điểm dừng** — Những phần còn thiếu về quyết định của AI, chấp nhận hỗ trợ, chọn clip và trọng tài tranh chấp, độ phù hợp của tập kịch bản, mức phạt rủi ro, giá trị theo tỷ số và độ trễ thực cần bằng chứng phân biệt. Chưa có cơ sở chọn thêm trọng số, ngưỡng hoặc ưu tiên chiến thuật. Giữ mốc này để đối chiếu trước khi hiệu chỉnh.

