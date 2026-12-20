# Phê bình và hiệu chỉnh Belief–Response–Chain Controller

## Kết luận ngắn

Thiết kế trước đã tách được các tầng quan trọng, nhưng chưa đủ chặt về mặt toán học. Ba điểm cần sửa là:

1. Interval utility `lower - riskAversion * width` chỉ là quy tắc xếp hạng. Nó không có ý nghĩa xác suất và không bảo đảm tính nhất quán khi các thành phần giá trị khác đơn vị.
2. Response scenario vẫn có nguy cơ được tính như một lựa chọn của planner. Kết quả tốt nhất do đồng đội hoặc đối thủ tạo ra không được ghi công cho action nếu tool không có quyền ép phản ứng đó.
3. Beam search theo độ sâu action không nhất quán khi hành động có thời lượng khác nhau. Một cú sút đang charge, một nhịp rê và một chuyền ngắn không nên tiêu tốn cùng một mức chân trời.

Thiết kế được hiệu chỉnh thành **Set-Belief Event-Based AND–OR Planner**. Đây là một mô hình nghiên cứu, chưa tích hợp vào DLS Lab 1.1.

## 1. Mô hình quyết định đúng ranh giới quyền kiểm soát

Trạng thái tiềm ẩn được ký hiệu là `x`. Quan sát frame là `o`. Hành động do tool chọn là `u`. Phản ứng của engine, AI, va chạm và đối thủ là `w`.

```text
x_{k+1} = F(x_k, u_k, w_k)
observed(o_k) = H(x_k) + measurement_error
w_k ∈ W(x_k, u_k, history_k)
```

`u` là biến quyết định. `w` không phải biến tối ưu. `W` là tập response còn khả thi sau action cụ thể. Tập này phải phụ thuộc vào `x`, `u`, thời điểm tiếp xúc, task, animation và khoảng cách. Không được sinh response độc lập rồi chọn response thuận lợi nhất.

Mỗi trường trong state cần nhãn quyền sở hữu.

```text
control     tool có thể đặt trực tiếp
engine      engine quyết định sau khi nhận input
teammate    AI đồng đội quyết định
opponent    AI đối thủ quyết định
observed    đã quan sát được
latent      chưa quan sát được
derived     tính từ state khác
```

Planner chỉ được tối ưu trên `control`. Các trường `engine`, `teammate` và `opponent` chỉ đi vào `W` hoặc belief update. Một chain không được nhận điểm từ một state chỉ đạt được nếu đồng đội chọn đúng đường chạy ngoài mọi response hợp lệ.

## 2. Belief set thay cho xác suất giả

Hiện chưa có dữ liệu đủ để gán xác suất đáng tin cho nhiều phản ứng AI. Vì vậy belief nên là tập có cấu trúc.

```text
B_k = {
  physical interval,
  engine mode hypotheses,
  possession hypotheses,
  task hypotheses,
  response-policy hypotheses,
  observation age and residual
}
```

Có thể tách bất định thành ba loại.

- **Epistemic** là thiếu quan sát hoặc chưa biết nhánh engine. Cần giữ khoảng hoặc nhiều hypothesis.
- **Aleatoric** là biến động thật của engine như phân xử contact hoặc lựa chọn animation. Chỉ dùng phân phối khi đã có dữ liệu độc lập.
- **Decision uncertainty** là nhiều action do tool còn hợp lệ. Đây không được trộn với bất định môi trường.

Nếu chỉ có bounds, giá trị của action là một tập kết quả, không phải kỳ vọng.

```text
Guaranteed(a) = inf_{x∈B, w∈W(x,a)} V(F(x,a,w))
Possible(a)   = sup_{x∈B, w∈W(x,a)} V(F(x,a,w))
Width(a)      = Possible(a) - Guaranteed(a)
```

`Possible` chỉ dùng để phát hiện cơ hội cần kiểm chứng. Nó không đủ để chọn action khi `Guaranteed` vi phạm điều kiện an toàn.

## 3. Hàm giá trị nhất quán

Một scalar tùy ý làm mất thứ tự ưu tiên của các ràng buộc. State value nên là vector có thứ tự từ cứng tới mềm.

```text
V(s) = (
  terminalSafety,
  possessionGuarantee,
  counterAttackSafety,
  contactFeasibility,
  scoringBound,
  progressionBound,
  supportBound,
  spaceControlBound,
  executionConfidence
)
```

So sánh theo lexicographic constrained order.

1. Loại state phạm luật, mất kiểm soát chắc chắn hoặc vượt biên an toàn.
2. Trong số state còn lại, ưu tiên cận dưới quyền kiểm soát bóng và an toàn phản công.
3. Sau đó mới so sánh cơ hội ghi bàn, tiến tuyến, hỗ trợ và không gian.
4. `Possible` và độ rộng chỉ dùng khi hai action có cùng cận dưới ở các thành phần trước.

Cách này tránh việc một cú sút có `Possible scoring` cao bù cho một `Guaranteed turnover` mà tool không thể cứu.

Các thành phần không cùng đơn vị không được cộng trực tiếp. Nếu cần scalar để cắt beam, scalar chỉ được áp dụng sau Pareto filter và phải ghi rõ là tie-break heuristic.

## 4. Forward model có điều kiện theo action

Forward model không nên là một hàm `predict(state, action)` trả một state. Nó phải có bốn bước.

### 4.1 Action precondition

Kiểm tra người được chọn, quyền sở hữu, queue, animation, lực đã tích, thời điểm tiếp xúc, hướng và deadline. Precondition trả về `valid`, `reason` và interval còn lại.

### 4.2 Physics transition

Dùng các phần đã khôi phục của DLS cho bóng, vận tốc, drift, route, reach, contact window và giới hạn sân. Đây là phần có thể xác định cao nhất.

### 4.3 Response generation

Từ trạng thái sau physics, tạo các response bị ràng buộc bởi action.

```text
W(x,u) = {
  noContact,
  intendedContact,
  redirectedContact,
  opponentInterception,
  duel,
  keeperIntervention,
  engineActionOverride
}
```

Mỗi response phải có điều kiện nhân quả. Ví dụ `opponentInterception` chỉ hợp lệ nếu reach interval của đối thủ giao với ball corridor trước contact interval của người nhận. `teammateRun` chỉ được tính là guaranteed khi task/route của engine đã quan sát cho thấy nó được giữ trong response đó.

### 4.4 State postcondition

Sau response, cập nhật possession hypothesis, contact mode, task, exposed space, threat channels và commitment. Nếu một trường không có effect từ action hoặc response thì giữ nguyên, không tái tạo từ một score mới.

## 5. Hành động có thời lượng là SMDP option

Một action `a_k` có thời điểm bắt đầu `t_k`, thời lượng `τ_k`, deadline, termination event và policy phản ứng trong lúc đang chạy.

```text
option(a) = (initiation, low_level_policy, termination, interruptibility)
```

Giá trị chain cần tích phân theo thời gian.

```text
Q(B,a) = R_interval(B,a,τ)
       + discount(τ) * V(B_after_termination)
```

`discount(τ)` nên phụ thuộc thời lượng, chẳng hạn `exp(-ρτ)` hoặc `γ^τ`. Không được giảm giá theo số node vì hai action có số node bằng nhau vẫn có thời lượng khác nhau.

Điểm quyết định kế tiếp là event boundary, không phải `depth + 1`. Event gồm contact, release, possession change, queue confirmation, animation termination, phase change hoặc deadline.

Nếu action còn trong commitment window, planner chỉ được thay đổi mục tiêu ở tầng trên khi skill layer có fallback hợp lệ. Nó không được sửa joystick tùy ý rồi coi đó là cùng một chain.

## 6. Cây AND–OR thay cho cây action đơn

Cấu trúc tìm kiếm cần phản ánh hai loại nút.

- **OR node** là nơi tool chọn action.
- **AND node** là nơi mọi response còn khả thi phải được xét.

```text
V_OR(B)  = max_{a∈A(B)} V_AND(B,a)
V_AND(B,a) = min_{w∈W(B,a)} V_OR(F(B,a,w))
```

`min` chỉ là cận an toàn cho giai đoạn chưa có xác suất. Khi đã có phân phối đã hiệu chỉnh, `V_AND` có thể dùng risk measure hoặc CVaR. Không được thay `min` bằng `max` để lấy outcome đẹp nhất.

Tìm kiếm thực tế nên là bounded AND–OR best-first.

1. Sinh các OR action có precondition đúng.
2. Sinh response có điều kiện từ action đó.
3. Tính cận dưới và cận trên cho từng response.
4. Pareto prune theo vector state value.
5. Mở rộng node có cận trên cao nhưng chỉ chọn root action dựa trên cận dưới an toàn.
6. Dừng tại ngân sách event, commitment deadline hoặc khi cận trên không thể vượt incumbent.

Beam search cũ có thể giữ vai trò giới hạn bộ nhớ, nhưng phải beam theo cận của AND–OR node chứ không theo điểm của một outcome đơn.

## 7. Không gian thi đấu dưới dạng reachable tubes

Pitch Control điểm không đủ để lập kế hoạch. Với mỗi actor `i`, cần một reachable set theo thời gian.

```text
R_i(t | B) = {position_i(t) for every state in B and valid response}
C_i(x,t)  = contact-capable subset of R_i(t)
B_ball(t) = ball corridor under action and physics bounds
```

Một vùng được gọi là `guaranteed control` khi ít nhất một teammate có contact-capable set giao với ball corridor trước mọi đối thủ hợp lệ trong tập response. `possible control` chỉ cần tồn tại một response tốt. Hai khái niệm này phải tách riêng trong state value.

Space value cần tính cả state sau action.

```text
SpaceDelta(a,w) = ControlMap(F(x,a,w)) - ControlMap(x)
```

Planner chỉ được ghi `space creation` vào guaranteed value khi delta giữ được trên toàn bộ response safety set. Khoảng trống do defender rời vị trí được ghi thành `counterAttackExposure` của chain hiện tại.

## 8. Phản ứng đồng đội và đối thủ

Teammate AI không nên được coi là một actor tự do trong joint action planner. Có ba mức thông tin.

- `forced` khi engine hoặc task hiện tại gần như buộc route.
- `supported` khi action mở precondition cho route nhưng AI còn có nhiều lựa chọn.
- `speculative` khi chỉ dựa trên khoảng trống hoặc thói quen chiến thuật.

Chỉ `forced` được đưa vào guaranteed chain. `supported` được đưa vào lower/upper interval. `speculative` chỉ tạo nhánh nghiên cứu và không được dùng để quyết định action rủi ro.

Đối thủ cần một envelope chứ không cần đoán một hành động duy nhất. Envelope tối thiểu gồm press, cover, intercept, duel và retreat. Mỗi response phải bị giới hạn bởi reach, angle, contact window, task và khoảng trễ quan sát.

## 9. Phòng thủ là bài toán assignment có hậu quả không gian

Đầu tiên sinh threat channels. Sau đó gán defender bằng cost có các thành phần ETA, residual threat, exposed space và support availability. Sau assignment phải chạy lại threat generator vì defender đã rời vị trí cũ.

Bài toán có dạng lặp.

```text
threats₀ → assignment₀ → exposed-space₀
       → threats₁ → assignment₁ → stop when assignment stable
```

Chọn cầu thủ gần nhất một lần không bảo đảm giữ được toàn bộ hàng thủ.

## 10. So sánh các phương pháp

| Phương pháp | Vấn đề chính | Vai trò phù hợp |
|---|---|---|
| Scalar weighted score | Trộn đơn vị và che ràng buộc | Tie-break sau Pareto |
| Beam theo action depth | Sai khi action có thời lượng khác nhau | Cache giới hạn sau event expansion |
| MCTS với rollout ngẫu nhiên | Cần phân phối response đáng tin | Chỉ dùng sau khi có response data |
| Full POSG/Dec-POMDP | Quá lớn và không đúng quyền điều khiển DLS | Cơ sở lý thuyết |
| Robust MPC thuần continuous | Khó biểu diễn contact, animation và discrete buttons | Dùng cục bộ cho joystick trong một skill |
| SMDP options | Biểu diễn duration và termination đúng | Tầng skill và chain |
| AND–OR contingent search | Tách quyết định khỏi phản ứng | Lõi planner phù hợp nhất |
| Tube/reachable-set planning | Giữ được cận an toàn không gian | Pitch control và interception |

Lý thuyết options cho thấy hành động kéo dài tạo một semi-Markov decision process, trong đó duration phải xuất hiện trong transition và value. [Sutton, Precup và Singh](https://people.cs.umass.edu/~barto/courses/cs687/Sutton-Precup-Singh-AIJ99.pdf) Robust MPC cũng nhấn mạnh việc lan truyền tập bất định thay vì chỉ dùng một quỹ đạo danh định. [Wasserstein Tube MPC](https://ieeexplore.ieee.org/document/10383526/), [robust MPC with unstructured uncertainty](https://ieeexplore.ieee.org/document/6646196/)

## 11. Hiệu chỉnh thuật toán nghiên cứu

Thiết kế mới nên dùng các interface sau.

```text
BeliefSet
  observe(frame, history) -> B

ActionModel
  enumerate(B) -> actions
  precondition(B, action) -> constraint
  physics(B, action) -> physicalSet

ResponseModel
  responses(physicalSet, action) -> responseSet

TransitionModel
  apply(physicalSet, response) -> nextBelief

ValueModel
  bounds(nextBelief) -> {lowerVector, upperVector, reasons}

Planner
  search(B, budget) -> contingentPolicy

SkillLayer
  execute(goal, feedback) -> action packet or abort reason
```

Mỗi interface phải giữ schema trạng thái thống nhất. `TransitionModel` không được tạo ra field mà `ValueModel` không hiểu. `ValueModel` không được đọc field ngoài belief. `Planner` không được gọi actuator. `SkillLayer` không được tự ý thay đổi mục tiêu chiến thuật mà không trả event về planner.

## 12. Bất biến cần giữ

- Thời gian trong mọi child state không giảm.
- Mọi action đã mở rộng đều thỏa precondition tại thời điểm bắt đầu.
- Mọi effect đều gắn với action hoặc response cụ thể.
- Một uncontrolled outcome không được chuyển thành control variable.
- Cận dưới chỉ giảm hoặc giữ nguyên khi thêm response xấu.
- Nếu uncertainty tăng, guaranteed value không được tăng chỉ vì upper outcome tốt hơn.
- Một plan bị hủy khi observation vượt khỏi belief set hoặc qua cancel deadline.
- Terminal value không được tính lại từ một trạng thái mà chain không thể tiếp cận.

## 13. Kết luận cập nhật

Kiến trúc cũ nên được giữ lại ở mức ý tưởng phân tầng, nhưng `robustUtility` và beam search hiện tại chưa đủ làm lõi quyết định. Phần lõi nên chuyển thành event-based SMDP với set-valued belief, action-conditioned response set và bounded AND–OR search.

Đây vẫn là kết luận thiết kế. Chưa có bằng chứng thực nghiệm rằng các response sets có thể khôi phục đủ chính xác từ frame DLS hiện có. Chưa có cơ sở chọn `ρ`, risk measure hoặc response policy distribution. Chưa có kết luận về tỷ lệ chuyền, sút, ghi bàn hay kết quả trận.

Các bước kiểm chứng sau này cần tách riêng state reconstruction, action-conditioned response, reachable tube, value bounds và planner. Không nên hiệu chỉnh tất cả bằng một chỉ số thắng/thua duy nhất.

## 14. Bổ sung về phép ghép giá trị

Module `decision-model-13.mjs` không còn dùng một phép ghép mặc định cho immediate reward và continuation value. Caller bắt buộc cung cấp `combineValue`. Điều này tránh việc cộng hoặc ghi đè các vector có ngữ nghĩa khác nhau một cách ngầm định. Với một SMDP cụ thể, caller phải nêu rõ reward tích lũy, discount theo duration và cách xử lý các thành phần safety dạng ràng buộc.

