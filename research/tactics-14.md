# DLS 27.020 · Phản ứng hai đội trong forward model 14

Mốc lịch sử 29160c0. Xem [bàn giao tĩnh](static-handoff-14.md) để đọc đúng thay đổi về mốc sau chuyền, điểm bóng, quan sát, hàm giá trị và ngân sách.

Phần tiếp theo của [mô hình sự kiện](forward-model-14.md), tính từ mốc ff1a3d1. Đây là phân tích tĩnh và mã nghiên cứu độc lập. Chưa thực thi mã hoặc đánh giá hiệu quả. Ứng dụng 1.1 không dùng nhánh này.

## Vấn đề thực tế khi chọn hành động

Bản cũ xét điểm nhận nguy hiểm trong hàm giá trị nhưng đối thủ có bóng chủ yếu tiếp tục chạy về cầu môn. Một hậu vệ che đường chuyền có thể không bao giờ được so với hậu vệ áp sát trong tình huống đối phương thực sự chuyền. Nếu gọi hỗ trợ chỉ làm tăng quân số gần bóng mà không giải phóng nhiệm vụ cũ, mô hình còn có thể tính cùng người hai lần.

[decision-core-14.mjs](../src/decision-core-14.mjs) sinh một danh mục ý định **trước** khi xét từng lệnh của ta. [forward-events-14.mjs](../src/forward-events-14.mjs) tiến đồng hồ của hai đội và bóng cùng nhau. [forward-state-14.mjs](../src/forward-state-14.mjs) tính lại phân công và vận động. [forward-kick-14.mjs](../src/forward-kick-14.mjs) giữ các bước mở động tác, chạm và tạo bóng. Kết quả ở mốc kế tiếp đi qua cùng bộ sinh phương án. Không lấy người nhận dự kiến làm người sở hữu.

| Trạng thái | Ta được chọn | Điều nằm ngoài quyền chọn |
|---|---|---|
| Ta giữ bóng | Hướng dẫn, đổi hướng vuông góc với hướng người áp sát dự kiến, B, C, A và tiếp tục lệnh đang có | Đối thủ theo người kèm áp sát hoặc giữ cấu trúc. Trợ giúp, tiếp xúc, va chạm và thủ môn có thể làm thay đổi kết quả |
| Họ giữ bóng | Áp sát, chắn phía cầu môn, theo người nhận, cắt đường bóng, che vị trí đồng thời gọi hỗ trợ | Dẫn, một cú sút khả thi theo phép đảo danh định, một B, một C và tối đa một đường vượt người khác biệt nếu có. Tách trường hợp hỗ trợ đáp ứng và không đáp ứng khi chưa biết |
| Bóng đang đi | Đón, chắn điểm nhận, chặn sớm bóng nhanh hoặc chuẩn bị lệnh khi cửa sổ cho phép | Thứ tự chạy, người chạm, việt vị, KICK hoặc CONTROL, chuyển điều khiển và tranh chấp |
| Đã khóa hoặc thiếu điều khiển | Chờ lịch đã biết khi khả thi hoặc ngừng mở rộng | Không suy ra một lệnh AI mới trong lúc chờ lịch khóa. Có thể bỏ sót phản ứng đồng thời |

Ý định đối phương dùng đích và thông số cơ học tương đương, không phát gói nút cho họ. Giả định họ có thể mở động tác sau max(1, trễ tư thế, trễ lệnh). Chưa biết họ tích lực từ lúc nào, có sử dụng cùng bộ trợ giúp hay đổi mục tiêu sau khi quan sát hậu vệ không. Một ý định có thể bị tranh trước chạm hoặc không tìm thấy clip. Sau khi họ chuyền, mô hình trả quyền xét quyết định ở sự kiện bóng rời chân, không đợi người nhận. Với cú được phân loại sút, tiếp tục qua các cửa can thiệp thủ môn và khung thành. Đường đi của ta và của họ hiện có mốc ra quyết định khác nhau. Cần đánh giá thiên lệch do độ sâu tính theo sự kiện.

## Tách dữ liệu, công thức và giả định

Nguồn nội bộ gồm [bộ đọc contact](../engine/core/scratch/DLS27-contact-167/snapshot.mjs), [điều khiển theo nhiệm vụ](../engine/core/scratch/DLS27-reactions-167/model.mjs), [áp sát](../engine/core/scratch/DLS27-reactions-167/pressure.mjs), [động học và ETA](../engine/core/scratch/DLS27-field-167/predict.mjs), [dự phóng và đường chuyền](../engine/core/scratch/DLS27-forecast-167/engine.mjs) và [ghi chép mã máy trong kho gốc](../../scratch/DLS27-reactions-167/README.md).

- U+808 ở 8470d4 có trường hợp m=0 ghi cả phần lệnh chờ. Mô hình áp dụng trường hợp này cho hướng trực tiếp, đồng thời giữ đích vừa phát tới khi phân công lại. Không suy ra mọi lần áp sát trong game đều có m=0. Khi cờ trì hoãn tắt thì D dùng cho hàng chờ bằng 0.
- Tại gốc, L và F lấy từ head ở 8+4×đội và 16+4×đội. Đích hỗ trợ dùng lineGoal của 7c4d9c/7c5460 và mức chạy dùng request trên điểm P trước hiệu chỉnh. Phần chắc chắn của giới hạn 5930 cho nhiệm vụ 0/1 và xóa nhiệm vụ 1 khi cách P dưới 5Q được áp dụng. Các cờ và đối số gọi còn thiếu. Dự phóng 15 tick dùng project và predictRun khi có clip. L và F tương lai dùng hậu vệ sâu thứ hai ở hai mốc, chưa tái dựng trình cập nhật tuyến.
- Khi bóng tự do ở gốc, chỉ ưu tiên bản ghi Bpass bật, đúng ô, nhiệm vụ 4, có ETA hợp lệ, 0 < n < chiều dài đường bay và không khóa. taskOrder dùng T(3×(n+T(D2(P−ball[n])/8010))/4). Dùng meet để tìm mức chạy với thời lượng này, tối thiểu 5930 theo giả thiết nhánh ghi trực tiếp. Không đổi ETA vật lý thành thời lượng bộ giải. Chưa biết chính xác hạn life, bộ giải CCV và điều kiện ghi cuối. Không đem bản ghi này sang đường chuyền giả định tiếp theo.
- Điểm chắn lấy hướng từ điểm dự phóng người có bóng về khung thành với độ dài 4005×H theo slot 13. H lấy từ ETA giới hạn 1…30, chưa đọc được đầu vào thật của bộ áp sát. Độ trễ 13 tick khi gọi hỗ trợ là giả thiết kế thừa. Dấu gesture 9 và slot trong bản ghi không chứng minh một người chắc chắn sẽ lên.
- Mỗi lần đổi người giữ, lấy lại mốc di chuyển từ vị trí thực và đặt lại hỗ trợ. Khi có bóng, dịch điểm hỗ trợ theo dịch chuyển người giữ, giới hạn bởi 16 tick tốc độ. Giữ xu hướng chạy nhiệm vụ 2 từ quan sát. Vị trí gốc của người giữ không lấy từ đích nhiệm vụ trước. Việc ai mới bắt đầu chạy chỗ, ai dừng chạy và điểm tổ chức đội hình còn là giả thuyết.
- Sau khi tách người điều khiển và người áp sát, tạo đồ thị hậu vệ – người nhận có thể theo kịp. Đích kèm nằm tối đa 16384 đơn vị về phía cầu môn so với điểm chạy dự phóng 15 tick. Hạn sàng lọc là 15 + ceil(khoảng cách / 16020), với 16020 = liftB(30). Ghép cực đại theo số cặp bằng đường tăng, ưu tiên nguy cơ gần cầu môn, sau đó ETA và tính liên tục khi bằng nhau. Không tối ưu tổng quãng chạy hay khẳng định game dùng ghép cặp. Nhật ký roles chỉ ghi thay đổi vai trò, nhiệm vụ và người kèm. Khi bóng bay có tái xét mốc 15 hoặc hụt ETA tùy đường thực thi.

## Định giá cơ hội và rủi ro

Cùng một phép chiếu riêng của nút dùng cho bản đồ và sàng lọc. Các đường chạy được tính dần theo tick, không đóng băng hình học tại mốc 45. Hai giả thiết giữ và đổi lệnh cho mỗi đội tạo khoảng ETA [e,l]. Đồng bộ hai đầu bằng max với thời điểm bóng tới t. Biên kiểm soát của ta là [e_địch−l_ta, l_địch−e_ta] sau đồng bộ. Cùng tới trước bóng vẫn có thể tranh. Tên guaranteed ở helper cũ chỉ có nghĩa trong hai giả thiết này.

B và C lặp hai lần để đề xuất điểm phát và điểm nhận chuyển động. B dùng bảng quãng đường passRow và coi hành lang thấp, C dùng mẫu độ cao từng tick tới lần chạm đất đầu. Mốc mở danh định cộng 15 tick cho đường đang giữ bóng. Không bảo đảm hội tụ hay khớp clip. Kiểm tra áp lực trước khi phát, nguy cơ dọc đường, độ cao, thời điểm sẵn sàng của đúng người nhận và việt vị lúc phát. risk chỉ cần một giả thiết chạm tới, blocked cần cả hai tại cùng một điểm với cùng hậu vệ. Dừng quét khi đã có đủ chứng cứ loại đường sạch và tìm được điểm cắt cần thiết. through đếm hậu vệ bị vượt và không thể quay về điểm nhận trong cả hai giả thiết. Không cộng thưởng theo số người vượt. Khi mô phỏng chi tiết, xét lại trên quỹ đạo do cú đá sinh ra.

Giá trị có dấu dùng độ mở khung thành sau hợp các vùng che. Phía có bóng có thể mở rộng biên thuận lợi bằng cơ hội ở điểm nhận sau chiết khấu nếu đường sạch. Đối thủ được đánh giá đối xứng. Mất quyền dưới áp lực có thể đưa biên bất lợi sang cơ hội đội kia. Bóng tự do cho phép cả hụt chạm. Đây là chỉ số cơ hội, không phải xG, xác suất thắng hay cận đảm bảo. Thời gian còn lại và tỷ số trận chưa vào hàm mục tiêu. Chưa mô hình hóa quả phát lại, lựa chọn AI sau va chạm và phân phối sai lệch.

Với lệnh a và điều kiện ngoài quyền điều khiển w, lấy bao [L(a,w), U(a,w)] qua các kết quả cùng ô sau hệ số 2^(−d/H). Điểm cắt giả định có chiết khấu theo tick cắt riêng, không nhân hai lần. Chỉ so sánh các phương án trong cùng điều kiện. Khi không gọi hỗ trợ, hai điều kiện sẵn sàng và không sẵn sàng dùng chung kết quả. Không được chọn người hỗ trợ chắc chắn đáp ứng.

- F = max_a min_w L(a,w). Chấp nhận a nếu F − min_w L(a,w) ≤ riskBudget. Mặc định 2 trên thang [−1,1] nên không ép chọn sàn tốt nhất.
- Trong tập chấp nhận, cực tiểu hóa max(0, max_{w,b≠a} [U(b,w) − L(a,w)]). Khi hòa mới so biên thuận lợi rồi biên bất lợi. Đây là regret cục bộ bảo thủ, không đồng nhất với regret toàn trận. Có thể so hai cực trị không đồng xảy ra bên trong một ô. Thiếu một ý định của đối phương sẽ làm thay đổi kết luận.
- Nhãn scenario là ý định, response.label là sự kiện và conditions là các ô so sánh. Chỉ tái lập kế hoạch sau quan sát phân biệt được trạng thái con. Chưa có bộ hợp nhất nhánh không phân biệt được ở mức cảm biến, nên không diễn giải policy con như lệnh được phép dùng ngay.

## Ngân sách và cách đọc

Mặc định tối đa 8 lệnh mỗi nút, 160 lần simulateResponse toàn cây, sâu 3, dừng mở rộng tại 390 tick, H = 390. Mỗi lệnh phải đủ cả danh mục đối thủ và cả trường hợp từ chối hỗ trợ nếu cần. Một lần mô phỏng có thể cho nhiều kết quả do đổi người, lệch hướng hoặc thủ môn. Đây không phải hạn thời gian, số nút hay số tick. Các cạnh đã mở có thể vượt mốc 390.

Ưu tiên đại diện từng họ, cắt hành lang, hỗ trợ, dẫn thẳng, vượt người, đường sạch, kéo người hai phía và biên Pareto. Gộp lệnh cơ học trùng nhau. Thứ tự sàng lọc không chứng minh phương án bị bỏ kém hơn. Xét trước ứng viên đang dẫn và ứng viên có biên thuận lợi lớn nhất khi chia phần còn lại. Nhánh chưa đi sâu giữ giá trị lá. Lệnh chưa mở không được tính vào regret. Độ phức tạp chính của sàng lọc đường bóng là O(P×D×T) với P đề xuất, D hậu vệ và T tick. Ghép kèm O(VE), lọc Pareto O(P²). Chi phí duyệt clip, số nhánh con và chi phí đánh giá lá chưa được chặn bằng thời gian thực.

- planFrame trả budget.used, nodes, omitted và limit. policy.scenarios, alternatives, bands, binding, tailCost, work và omitted cho biết điều kiện quyết định và các lệnh bỏ vì bề rộng hay ngân sách. Một lá dừng sớm có thể chưa sinh danh mục.
- forwardAction giữ branches[].value tại trạng thái con. branches[].oneStep, bands và oneStep quy giá trị về gốc cùng cách với tìm kiếm một tầng. So sánh cần dùng cùng lệnh thực và cấu hình.

## Tiêu chí dành cho giai đoạn được phép kiểm chứng

| Thành phần | Kiểm tra bắt buộc | Điều cần đo hoặc điều kiện bác bỏ |
|---|---|---|
| Sổ trạng thái | Đảo thứ tự mở anh em, so gốc trước và sau, kiểm tra tổng tick, queue, marker và đội khi đổi chủ | Không ghi chéo, không phục hồi lệnh trước m=0, không còn Bpass cũ sau phát bóng mới, không trùng vai trò kèm và áp sát |
| Phản ứng | Tách theo đội, nhiệm vụ, mốc bóng rời chân, thay người, gọi hỗ trợ có và không thành | Sai số XY ở 5/15/30 tick, thời điểm đổi nhiệm vụ, đúng slot, số lần ghép sai và khoảng trống bỏ lại. So với giữ lệnh cũ và ngoại suy vận tốc |
| Đối thủ | Đánh dấu ý định trước tiếp xúc, kiểm tra riêng bao phủ danh mục và sai số khi biết ý định | Tỷ lệ bỏ sót chuyền, sút, đột phá, sai số tick mở/chạm, hướng, tốc độ, người đón và người cắt. Không gộp lỗi thiếu ý định với lỗi động học |
| Pitch Control | Tách trường hợp bóng cao, bóng nhanh, hai phía tới sớm, áp lực trước nhả, đổi hướng và thủ môn | Đối chiếu thời điểm tranh, điểm chạm, đường được gắn sạch nhưng bị cắt, độ rộng và độ phủ khoảng ETA. So với hình học đứng yên |
| Giá trị và tìm kiếm | Đổi phía sân, hoán vị kịch bản, kiểm tra một tầng cùng forwardAction, quét ngân sách trên cùng tập lệnh | Không thiếu ô hoặc vượt hạn chuyển, không nhân chiết khấu hai lần. Ghi thứ hạng đổi, đường vượt tuyến bị bỏ, độ sâu thực và chi phí đuôi. So với ff1a3d1 và mở rộng hơn ở cùng gốc |
| Hiệu quả chiến thuật | Chỉ sau khi được phép kiểm chứng tương tác ngoại tuyến | Cơ hội thực sự sau phá tuyến, số cú sút không bị che, mất bóng dẫn tới cú sút đối phương, bọc lót sau hỗ trợ, bàn và kết quả. Replay chỉ quan sát được hành động đã xảy ra |

Có thể tiếp tục bằng phân tích tĩnh đối với thứ tự ghi lệnh, đối số giới hạn mức chạy, nhánh CCV, ánh xạ tư thế và tuổi Bpass. Việc xác định phản ứng thực trước lệnh thay thế, tần suất từng ý định, thời điểm hỗ trợ thành công và ngân sách độ trễ trên máy đích cần dữ liệu phân biệt hoặc kiểm chứng độc lập. Chưa có kết quả mới cho các chỉ số ở bảng trên.

