# Cân bằng rủi ro, cơ hội và Pitch Control động trong cùng kiến trúc

## 1. Vấn đề với minimax thuần túy

AND–OR với `min` trên mọi response bảo đảm một cận an toàn, nhưng nếu áp dụng cho toàn bộ utility sẽ tạo lối chơi thụ động. Một đường chuyền có một nhánh bị cắt vẫn có thể có giá trị chiến thuật cao khi các nhánh đó hiếm hoặc có điều kiện rất chặt. Ngược lại, một đường chuyền an toàn tuyệt đối có thể không tạo tiến triển, không kéo giãn hàng thủ và không tạo cơ hội ghi bàn.

Vì DLS chưa có phân phối response đã hiệu chỉnh, không thể thay minimax bằng kỳ vọng tùy ý. Cần tách ba tầng.

1. **Safety filter** loại action vi phạm luật, chắc chắn mất quyền kiểm soát hoặc tạo phản công vượt risk budget.
2. **Ambiguity value** so sánh tactical upside dưới tập phân phối response còn phù hợp với bằng chứng.
3. **Tail protection** giới hạn phần đuôi rủi ro theo context trận đấu.

Nghiên cứu CVaR cho thấy risk-sensitive planning có thể diễn giải như kỳ vọng dưới modeling error xấu nhất trong một ngân sách sai số. Tuy nhiên CVaR động không còn là MDP chuẩn và cần trạng thái phụ để bảo toàn tính đệ quy. Vì vậy DLS chỉ nên dùng CVaR sau khi có phân phối response đủ dữ liệu. [Risk-Sensitive and Robust Decision-Making](https://proceedings.neurips.cc/paper/2015/hash/64223ccf70bbb65a3a4aceac37e21016-Abstract.html), [Risk-sensitive MDP with long-run CVaR](https://onlinelibrary.wiley.com/doi/10.1111/poms.14077)

## 2. Objective hai tầng

Gọi `L(a)` là vector cận dưới của các ràng buộc an toàn. Gọi `G(a,w)` là tactical gain trong response `w`. Gọi `P(a)` là tập phân phối response còn phù hợp với bằng chứng.

### Safety admissibility

```text
A_safe = { a | L_possession(a) >= floor_possession
             ∧ L_counterAttack(a) >= floor_counter
             ∧ L_execution(a) >= floor_execution }
```

Các floor này là policy context, không phải hằng số engine. Khi đang dẫn bàn cuối trận, floor counter-attack cao hơn. Khi đang thua và thời gian còn ít, policy có thể hạ floor để mở cơ hội.

### Tactical selection

```text
J(a) = min_{p ∈ P(a)} E_p[G(a,w)]
       - λ * TailRisk(a)
       + η * InformationValue(a)
```

`J` chỉ được dùng sau safety filter. `P(a)` là ambiguity set. Khi chưa có dữ liệu xác suất, `J` chưa được tính bằng số. Planner giữ các response classes và bounds riêng. Không được tự gán xác suất đồng đều.

`λ` và `η` là policy parameters thay đổi theo scoreline, thời gian, phase và mục tiêu trận. Chúng không được ghi là thông số engine.

## 3. Giữ cơ hội tấn công mà không bỏ qua rủi ro

Mỗi action giữ hai cặp bounds.

```text
safetyLower(a)
tacticalLower(a)
tacticalUpper(a)
```

`action A` không bị loại chỉ vì `tacticalLower` nhỏ nếu `safetyLower` vẫn đạt floor và `tacticalUpper` cao hơn incumbent đủ lớn. Nhánh này được mở rộng tiếp thay vì chọn ngay.

Một action được prune khi

```text
safetyLower(a) < floor
```

hoặc

```text
tacticalUpper(a) <= incumbentTacticalLower
```

Điều này bảo toàn giá trị của nhánh chưa mở rộng. `upper` phải là admissible bound, tức không được thấp hơn mọi kết quả thực sự có thể đạt từ node. Cận có thể lấy từ vùng sút tối đa, tiến tuyến tối đa, reachable control và số action còn lại, nhưng không được lấy từ một outcome đồng đội lý tưởng nếu outcome đó không forced.

## 4. Giá trị thông tin

Một carry, hold hoặc chuyền thăm dò có thể đáng giá vì làm rõ task, keeper state, pressure hoặc receiver arbitration. Nếu action tạo quan sát mới trước khi commitment tiếp theo, nó có information value.

```text
InformationValue(a) =
  reduction in belief ambiguity
  × future tactical option value
```

Không dùng reduction đơn thuần. Một action làm giảm uncertainty nhưng đưa bóng vào vùng chết không có giá trị. Một action thăm dò chỉ được giữ khi sau observation branch còn ít nhất một continuation có giá trị.

Các phương pháp POMDP cảnh báo rằng planner dựa trên MDP state đơn thường bỏ qua action thu thập thông tin, vì action đó không có reward ngay. [Hindsight is Only 50/50](https://arxiv.org/abs/1804.02573)

## 5. Pitch Control động theo cơ chế DLS

Pitch Control trong DLS nên là **control margin field**, không phải xác suất chưa được hiệu chỉnh.

Với ô sân `z` và thời điểm bóng tới `t_b`, tính intervals

```text
OwnArrival(z) = [o_min, o_max]
OppArrival(z) = [d_min, d_max]
```

Các intervals này lấy từ `arrival`, `flightLimit`, `alpha`, pose, `delay`, height và contact mode. Định nghĩa margin

```text
m_min(z) = d_min - o_max - contactGap
m_max(z) = d_max - o_min - contactGap
```

Phân loại

- `guaranteed-own` nếu `m_min > 0`
- `guaranteed-opponent` nếu `m_max < 0`
- `contested` nếu hai khoảng giao nhau

`contactGap` phụ thuộc mode khống chế, đánh đầu, vô lê, duel hoặc keeper. Nó không được cố định nếu engine chưa xác định mode.

Với ball corridor gồm các điểm `b(t)`, tính trường theo thời gian

```text
M_action(z) = {m_min(z,t), m_max(z,t) | z intersects ball corridor}
```

Một vùng chỉ được ghi vào guaranteed control nếu điều kiện giữ quyền kiểm soát đúng trên toàn safety response set. Phần `possible control` giữ riêng để đánh giá upside.

Mô hình này kế thừa nguyên tắc time-to-intercept và time-to-control của các pitch-control model, nhưng thay xác suất chưa hiệu chỉnh bằng bounds gắn trực tiếp với reach và contact của DLS. [Physics-Based Modeling of Pass Probabilities](https://www.researchgate.net/publication/315166647_Physics-Based_Modeling_of_Pass_Probabilities_in_Soccer), [Pitch Control review](https://www.sfu.ca/~tswartz/papers/pitch_control.pdf)

## 6. Space value và tạo cơ hội

Một action tạo cơ hội khi nó mở rộng tập trạng thái tương lai có thể kiểm soát.

```text
G_t = {z | z is guaranteed-own and threat(z) > threshold}
CreationDelta(a) = measure(G_{t+H}^{after}) - measure(G_{t+H}^{before})
```

Với DLS, `threat(z)` nên lấy từ `windowAt`, `aperture`, keeper reach và pass corridor. Một khoảng trống phía cánh không được coi là có giá trị nếu không tạo được đường bóng hoặc không có người nhận đủ contact capability.

Cần giữ thêm ba đại lượng riêng.

- `progress` là tiến triển theo trục khung thành.
- `creation` là số vùng có thể tiếp tục triển khai được mở thêm.
- `exposure` là vùng nguy hiểm mở ra khi cầu thủ rời nhiệm vụ cũ.

Không cộng ba đại lượng này bằng trọng số tùy ý. Dùng safety floor trước, Pareto frontier tiếp theo, rồi ambiguity objective ở bước cuối.

## 7. Đội hình và response AI

Đội hình không nên được biểu diễn chỉ bằng khoảng cách trung bình. Dùng support graph.

- Node là cầu thủ với role/task hypothesis.
- Edge tồn tại nếu có corridor chuyền hoặc reachable support.
- Edge có hướng theo tiến tuyến và contact capability.
- Central cut, flank isolation và keeper exposure là các graph cuts có ý nghĩa chiến thuật.

Sau mỗi response, cập nhật graph. Một action có thể tạo `creationDelta > 0` nhưng làm mất connectivity của hàng thủ. Đây là `exposure` cần đưa vào safety filter.

Response của teammate được phân loại như sau.

- `forced` nếu task, queue và route làm response gần như bắt buộc.
- `supported` nếu action mở precondition nhưng AI còn nhiều lựa chọn.
- `speculative` nếu chỉ dựa vào khoảng trống hoặc thói quen.

`forced` được đưa vào guaranteed. `supported` đi vào ambiguity set. `speculative` chỉ dùng để tính upper bound hoặc information value.

## 8. Search có cận dưới và cận trên

AND–OR vẫn hữu ích cho safety, nhưng không nên dùng `min` làm toàn bộ objective. Planner cần giữ mỗi node

```text
Node {
  safetyLower,
  tacticalLower,
  tacticalUpper,
  informationUpper,
  eventTime,
  remainingBudget,
  actionPrefix,
  responseBranches
}
```

Expansion policy

1. Loại node không đạt safety floor.
2. Giữ incumbent tốt nhất theo tactical lower.
3. Mở node có `tacticalUpper - incumbentLower` lớn nhất.
4. Ưu tiên node có information upper cao nếu action còn khả năng quan sát trước commitment.
5. Dừng khi không node nào có upper vượt incumbent hoặc hết event budget.

Đây là bounded branch-and-bound trên contingency tree. Beam có thể dùng làm giới hạn bộ nhớ, nhưng không được loại node chỉ vì nominal score thấp khi upper bound còn cao.

## 9. Chi phí tính toán

Pitch Control đầy đủ trên toàn sân và mọi response sẽ quá tốn. DLS có thể giảm chi phí bằng cách

- Chỉ rasterize vùng ball corridor, goal window, pass lanes, pressure lanes và vùng support.
- Cache `step` của launch theo `(ground, launch velocity, contact mode)`.
- Cache `arrival` theo `(epoch, player, target cell, height mode)`.
- Chỉ cập nhật actor bị ảnh hưởng bởi action hoặc response.
- Dùng event boundaries thay vì chạy cùng horizon cho mọi candidate.
- Dùng upper bound rẻ trước, full reachable tube sau.

Các phép tính engine đã khôi phục nên làm tầng exact hoặc deterministic. Phần response AI chỉ chạy trên nhánh còn đủ upper bound để vượt incumbent.

## 10. Phương án thuật toán được chọn sau rà soát

Không thay toàn bộ kiến trúc bằng một planner khác. BRC được hiệu chỉnh thành

```text
DLS Conditional Forward Model
→ Dynamic Control-Margin Field
→ Safety-Floor Filter
→ Ambiguity Tactical Value
→ Event-Based Branch-and-Bound
→ Skill Goal
```

AND–OR giữ vai trò biểu diễn response. Safety minimax chỉ dùng cho constraint. Tactic selection dùng ambiguity-aware lower/upper bounds. Khi chưa có phân phối response, planner không giả vờ có expected value. Khi có dữ liệu đủ, CVaR hoặc distributionally robust value mới được xem xét.

## 11. Phần đã xác định và phần còn thiếu

### Đã xác định từ mã

- Có thể xây ball corridor bằng `step`, `passRow`, `shotBall` và launch parameters.
- Có thể xây player reachable bounds bằng `route`, `arrival`, `alpha`, `flightLimit` và pose.
- Có thể phát hiện queue/contact event bằng `chain-model` và `chain-input`.
- Có thể tạo response conditions cho receiver race, keeper corridor, duel và support gate.

### Suy ra có điều kiện

- Control-margin field có thể phản ánh tốt hơn khoảng cách thuần túy.
- CreationDelta có thể mô tả cơ hội mà immediate goal distance bỏ qua.
- Safety floor theo context có thể tránh lối chơi giữ bóng thụ động.
- Branch-and-bound upper bound có thể giảm số nhánh mà vẫn giữ cơ hội tấn công.

### Chưa thể kết luận tĩnh

- Phân phối response để tính expected tactical value.
- Giá trị context risk budget theo từng scoreline và thời gian.
- Tính ổn định của keeper/contact arbitration.
- Mức độ AI teammate thực hiện route forced hay supported.
- Chi phí thực tế của dynamic control-margin field trong vòng lặp thời gian thực.

Không có kết luận nào trong tài liệu này chứng minh tỷ lệ chuyền, sút, ghi bàn hoặc kết quả trận sẽ tăng.

