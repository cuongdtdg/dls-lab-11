# Nghiên cứu kiến trúc ra quyết định cho DLS Lab 1.1

## Phạm vi và trạng thái nghiên cứu

Tài liệu này là một đợt rà soát tĩnh độc lập. DLS Lab 1.1 được giữ nguyên để đối chứng. Đợt này chỉ đọc mã nguồn, tài liệu, tài nguyên và các bản ghi đã có trong kho. Không khởi chạy DLS, LDPlayer, replay, benchmark hoặc điều chỉnh thuật toán theo kết quả chạy mới.

Các kết luận về DLS trong tài liệu này được chia thành ba mức.

- **Đã thấy trong mã** là hành vi có thể trỏ tới mã hoặc cấu trúc dữ liệu hiện có.
- **Suy ra có điều kiện** là mô hình hợp lý từ mã và dữ liệu cũ nhưng chưa chứng minh được khi hành động mới được gửi vào engine.
- **Chưa biết** là phần cần quan sát khi game chạy hoặc cần một forward model đầy đủ hơn.

## Nguồn tham khảo bên ngoài

Các dự án dưới đây được dùng để so sánh kiến trúc, không được coi là bằng chứng về engine DLS.

- [HELIOS Base](https://github.com/helios-base/helios-base) cung cấp world model, thư viện hành vi, công cụ quan sát và nền tảng agent cho RoboCup Soccer 2D.
- [HELIOS2010 Team Description](https://archive.robocup.info/Soccer/Simulation/2D/TDPs/RoboCup/2010/HELIOS_SS2D_RC2010_TDP.pdf) mô tả action-chain generator, trạng thái sau hành động và action-chain evaluator. Chuỗi được mở rộng từ các cặp action-state rồi tìm kiếm theo giá trị.
- [HELIOS2019 Team Description](https://tdp.robocup.org/wp-content/uploads/tdp/robocup/2019/robocupsoccer-simulation-2d/helios2019-98/robocup-2019-robocupsoccer-simulation-2d-helios20196E5Tv1wQLY.pdf) mô tả short lookahead, field evaluator và việc lọc các góc/tốc độ chuyền hoặc rê trước khi chọn hành động.
- [CYRUS 2024 paper](https://arxiv.org/abs/2401.03406) mô tả Multi Action Dribble, Pass Prediction và Marking Decision. [CYRUS TDP](https://rcsoccersim.github.io/assets/files/TDP_CYRUS-e971d12f6d6503ab5301f7d11542dc83.pdf) mô tả cây Pass-State-Value, best-first expansion và danh sách cầu thủ bị bỏ qua để tránh vòng lặp.
- [B-Human 2024 documentation](https://docs.b-human.de/coderelease2024/) và [Behavior Architecture Overview](https://docs.b-human.de/master/behavior/overview/) phân tách StrategyBehaviorControl với SkillBehaviorControl. Tầng chiến lược phân công vai trò và mục tiêu cấp cao. Tầng skill kiểm tra điều kiện, chi tiết hóa hành động, xử lý phản ứng ngắn hạn và gửi lệnh cho motion engine.
- [Google Research Football](https://research.google/pubs/google-research-football-a-novel-reinforcement-learning-environment/) là một môi trường mô phỏng 3D có physics, nhiều agent và API hành động. Nó có giá trị tham khảo về ranh giới giữa simulator, observation, action và evaluator, không phải một planner có thể chép trực tiếp vào DLS.

## Rà soát DLS Lab 1.1

### Những gì đang có

`src/planner.mjs` thực hiện một vòng quyết định duy nhất. Nó đọc frame, gọi `build`, sinh các nhánh từ `attack` hoặc `defend`, áp dụng biên, rồi xếp hạng các dòng. `src/offense.mjs` tạo ứng viên từ các generator cố định cho sút, chuyền B, chuyền C, tạt, rê và đón bóng. `src/opportunity.mjs` dự báo một người nhận hoặc một đường bóng rồi gọi `evaluate`. `src/horizon-11.mjs` thêm một continuation vào payoff. `src/pilot.mjs` giữ một intent ngắn để không đổi lệnh ở mọi frame. `src/actuator-architectural.mjs` xử lý vòng đời cảm ứng và phản hồi thực thi.

`engine/frames.mjs` cung cấp vị trí, vận tốc, hướng, năng lượng, nhiệm vụ, animation, người được chọn, người đang giữ bóng, trạng thái A/B/C và một số timestamp. `space.mjs`, `territory.mjs` và các module `DLS27-*` cung cấp dự báo tiếp cận, quỹ đạo, cửa sổ sút và va chạm danh định.

### Các giới hạn nền tảng

1. **Frame quan sát và trạng thái chiến thuật đang bị trộn.** `build(f)` biến một frame thành các actor có `base`, `keep`, `task`, `scheduled` và `contact`, nhưng không có lớp belief riêng cho độ trễ, sai lệch, trạng thái ẩn hoặc các nhánh sở hữu bóng. `Pilot` lại vừa theo dõi sự kiện vừa giữ intent và lịch sử hành động.
2. **Forward model chỉ là mô hình cục bộ.** `forecast`, `route`, `step`, `reach` và `passRow` có thể dự báo chuyển động hoặc bóng trong các nhánh đã biết. Chúng chưa mô hình hóa policy của đồng đội, đối thủ và thủ môn sau khi hành động mới làm thay đổi trạng thái.
3. **Đối thủ và đồng đội dùng quỹ đạo danh định.** `orders`, `outlets` và `defend` xếp hạng theo ETA, khoảng cách và threat hình học. Chúng chưa trả về tập phản ứng có điều kiện như đổi nhiệm vụ, bỏ kèm, bọc lót, cắt đường chuyền hoặc tranh chấp cùng thời điểm.
4. **Sinh ứng viên phụ thuộc quota và thứ tự thủ công.** `requests` trong `offense.mjs` cố định số lượng góc, lực và loại nút. Điều này có thể bỏ mất một hành động hợp lệ trước khi evaluator nhìn thấy nó. Nó cũng làm planner biết nhiều về cách mã sinh nhánh hơn là về khả năng chuyển trạng thái.
5. **Payoff chưa phải giá trị trạng thái.** `valueAt`, `threat`, `aperture`, `margin` và `gain` là các chỉ số hình học hữu ích. Chúng chưa biểu diễn đầy đủ quyền kiểm soát, khả năng giữ bóng sau tiếp xúc, thay đổi đội hình, nguy cơ bị phản công, khả năng tiếp tục chuỗi và chi phí lệnh cảm ứng.
6. **Continuation đang bị giới hạn ở một bước.** `horizon-11.mjs` gắn một `follow` vào dòng hiện tại. `continuation` trong `opportunity.mjs` chỉ xem một người giữ bóng, một vài hướng rê hoặc một chuyền tiếp. Nó chưa có cây phản ứng nhiều nhánh và chưa mô hình hóa việc engine chọn cầu thủ khác.
7. **Xếp hạng regret không thay thế được tìm kiếm.** `choose` tối thiểu hóa regret giữa các cột payoff. Nếu một cột chưa mô hình hóa mất bóng hoặc chất lượng hành động sau khi bị chặn, regret chỉ làm lựa chọn nhất quán với sai mô hình.
8. **Phòng thủ chưa phải bài toán phân công.** `defend` tạo các threat và candidate áp sát/bọc lót cho cầu thủ đang điều khiển. Nó chưa giải bài toán ghép nhiều defender với nhiều threat, chưa tính khoảng trống bị bỏ lại dưới dạng trạng thái tương lai và chưa có policy của cả hàng thủ.
9. **Ranh giới kế hoạch và thực thi chưa đủ rõ.** `Pilot` có thể giữ intent trong khi `ArchitecturalActuator` đang nạp hoặc giữ lệnh. Khi engine đổi cầu thủ, đổi quyền sở hữu hoặc thay đổi queue, planner cần trả về lý do hủy, phần kế hoạch còn hợp lệ và phương án thay thế. Hiện tại phần này phân tán giữa `Pilot`, `ControlCore` và actuator.
10. **Dữ liệu không đồng nhất chưa đi vào giá trị.** `Monitor` có `usable`, `ready`, `epoch`, `backlog`, `residual` và `quality`, nhưng planner chủ yếu dùng frame hợp lệ hoặc chuyển sang `wait`. Nó chưa làm giảm độ tin cậy của dự báo theo tuổi mẫu và sai số residual.

## Bài học kiến trúc từ các hệ thống khác

### HELIOS

Action-chain của HELIOS có hai vật thể tách biệt là action generator và action-chain evaluator. Generator tạo action-state pair và ước lượng state sau hành động. Evaluator chấm chuỗi cuối cùng. Điều này quan trọng hơn việc tăng số if/else vì state sau mỗi action trở thành đầu vào cho action tiếp theo.

HELIOS cũng dùng short lookahead và field evaluator, nhưng đây là một cảnh báo. Nếu evaluator không phản ánh đúng giá trị chiến thuật, tree search chỉ tìm nhanh hơn trong hướng sai. Vì vậy DLS cần thiết kế state value và uncertainty trước khi tăng độ sâu.

### CYRUS

CYRUS coi pass prediction là cây các `Pass-State-Value`. Mỗi node có trạng thái với một ball owner. Best-first search mở rộng node có giá trị cao, giới hạn số nhánh và loại cầu thủ đã là owner để tránh vòng lặp. Cách này phù hợp với DLS ở chỗ chỉ cần dự báo một số người nhận có ích, không cần liệt kê mọi cầu thủ.

CYRUS còn dùng pass prediction cho unmarking và matching để phân công kèm người. Đây là mối liên hệ còn thiếu trong DLS. Một đường chuyền phải được đánh giá cùng phản ứng chạy chỗ của đồng đội và việc nó mở hoặc đóng khoảng trống cho hành động sau.

### B-Human

B-Human tách StrategyBehaviorControl khỏi SkillBehaviorControl. Strategy chọn vai trò, mục tiêu và nhiệm vụ cấp cao. Skill kiểm tra precondition, postcondition, phản ứng ngắn hạn và chi tiết hóa lệnh. Skill có thể override chiến lược khi có duel, thủ môn hoặc tình huống khẩn cấp.

Đây là hướng phù hợp với DLS hơn việc để planner trực tiếp giữ queue A/B/C. Planner cần phát hành một mục tiêu và một cửa sổ thực hiện. Skill layer cần quyết định giữ, hủy, thay hướng, nhả nút hoặc chuyển sang hành động an toàn khi engine phản hồi khác dự báo.

### Google Research Football

GRF cho thấy simulator, observation, action và scenario cần là các ranh giới riêng. DLS không có quyền đặt lại engine hoặc phát lệnh cho toàn đội, vì vậy forward model phải ghi rõ phần nào là engine physics, phần nào là phản ứng AI ước lượng và phần nào là bất định quan sát. Không nên gọi một mô hình hình học đơn lẻ là simulator hoàn chỉnh.

## Kiến trúc đề xuất

Tên tạm thời của thiết kế là **Belief–Response–Chain Controller**. Đây là thiết kế nghiên cứu độc lập, chưa tích hợp vào Lab 1.1.

### 1. BeliefState

Mỗi frame được chuyển thành một belief state gồm bốn lớp.

```text
BeliefState {
  physical: positions, velocities, orientations, energy, ball state,
  engine: phase, selected, owners, touch queues, schedule, animation,
  tactical: possession mode, roles, pressure, control maps, threats,
  uncertainty: age, residual, missing ids, interval bounds, confidence flags,
  history: accepted observations, recent commands, contact and task transitions
}
```

Belief không được biến phần thiếu thành số đo giả. Với một đại lượng chưa biết, lưu khoảng `[lower, upper]`, cờ `unknown` hoặc tập giả thuyết. `quality`, `age` và `residual` phải đi vào giới hạn của forward model.

### 2. Typed Action Schema

Mọi primitive hoặc macro action phải có cùng giao diện.

```text
Action {
  family: carry | groundPass | loftPass | cross | shot |
          press | cover | support | intercept | oneTouch,
  actor, target, parameters,
  preconditions(state),
  commitment: start, cancelDeadline, releaseDeadline,
  interruptibility: interruptible | committed,
  effects(state, responseScenario),
  observationTests,
  fallbackActions
}
```

`preconditions` là điều kiện hợp lệ của engine và điều kiện chiến thuật. `effects` không trả về một state duy nhất. Nó trả về các response scenarios gồm bóng tự do, nhận bóng, bị cắt, tranh chấp, thủ môn can thiệp hoặc lệnh bị đổi.

### 3. Response Model

DLS chỉ cho tool điều khiển cầu thủ được chọn. Vì vậy response model không cố ra lệnh cho 21 cầu thủ còn lại. Nó tạo tập phản ứng hợp lý từ trạng thái hiện tại.

Mỗi actor có các response template theo task, vị trí bóng, threat và lịch sử.

```text
response = {
  label,
  state_delta_bounds,
  arrival_interval,
  possession_outcome,
  role_changes,
  exposed_space,
  interruption_risk
}
```

Trước mắt dùng ba tầng.

- **Physics response** dùng `step`, `route`, `reach`, quỹ đạo và lịch engine đã khôi phục.
- **Role response** dùng các policy có điều kiện như chạy nhận, bọc lót, đổi kèm, giữ vị trí hoặc lao vào tranh chấp.
- **Adversarial envelope** tạo phản ứng xấu nhưng còn khả thi của đối thủ. Đây là cận an toàn, không phải xác suất.

Nếu chưa biết trọng số phản ứng, planner dùng cận dưới và độ rộng khoảng. Không gọi cận này là xác suất thành công.

### 4. State Value dạng vector và khoảng

Thay vì một payoff hình học, mỗi state có vector giá trị.

```text
V(s) = {
  legality,
  possessionSafety,
  scoringOpportunity,
  progression,
  supportability,
  defensiveBalance,
  counterAttackExposure,
  executionRisk,
  uncertaintyWidth
}
```

`legality` và các điều kiện không thể thực hiện là ràng buộc cứng. Các state còn lại được lọc theo Pareto dominance. Chỉ khi còn nhiều state không bị lấn át mới dùng một utility khoảng để chọn.

```text
robustUtility(I) = lower(I) - riskAversion * (upper(I) - lower(I))
```

Công thức này là một quy ước xếp hạng có giải thích, không phải xác suất và chưa được hiệu chỉnh thực nghiệm. `riskAversion` phải là cấu hình chiến lược, không được giả vờ là tham số engine.

### 5. Action-chain planner

Planner được tổ chức theo ba tầng.

1. **Mode layer** chọn transition giữa attack, defend, loose-ball và restart dựa trên possession belief, threat và độ tin cậy.
2. **Role/task layer** chọn mục tiêu cấp cao như giữ bóng, tiến tuyến, tạo người nhận, mở khoảng trống, ngăn đường sút hoặc gọi hỗ trợ.
3. **Chain layer** tìm chuỗi action-state với horizon theo thời gian chứ không theo số action cố định.

Chain search nên dùng bounded best-first hoặc beam search có Pareto frontier. Mỗi node giữ state, action prefix, response scenarios, interval value, commitment window và lý do bị loại. Mỗi vòng chỉ mở rộng action hợp lệ và các response scenario có giá trị thông tin hoặc nguy cơ cao.

```text
root = beliefState
frontier = {Node(root, emptyChain)}
for t in decisionBudget:
  next = []
  for node in frontier:
    for action in actions(node.state):
      if !preconditions(action, node.state): continue
      for response in responseModel(node.state, action):
        child = transition(node, action, response)
        child.interval = evaluateInterval(child.state, child.history)
        next.push(child)
  next = paretoFilter(next)
  frontier = topByRobustUtility(next, beamWidth)
return bestRootAction(frontier)
```

Độ sâu không nên cố định là hai action. Mỗi action có thời lượng và commitment window. Planner mở rộng cho tới khi hết ngân sách thời gian, xảy ra terminal event hoặc độ rộng bất định vượt ngưỡng. Một chuyền nhanh có thể nhìn được nhiều ply hơn một cú sút đang charge.

### 6. Receding horizon và hủy kế hoạch

Chỉ lệnh đầu tiên hoặc một đoạn rất ngắn được giao cho skill layer. Sau mỗi frame ổn định, planner cập nhật belief và tái lập kế hoạch. Một chain bị hủy nếu xảy ra một trong các điều kiện sau.

- Người được chọn, người giữ bóng hoặc queue không còn khớp precondition.
- Sự kiện contact, task hoặc phase tạo ra epoch mới.
- Quan sát mới nằm ngoài interval mà chain đã cam kết.
- Hành động hiện tại đã qua cancel deadline.
- Có threat khẩn cấp vượt ngưỡng an toàn của mode.

Kế hoạch cũ có thể giữ **mục tiêu** như tạo khoảng trống hoặc thoát áp sát. Chỉ giữ **lệnh cảm ứng** khi precondition, queue và cửa sổ thời gian vẫn còn hợp lệ.

### 7. Phòng thủ và phối hợp

Phòng thủ cần tách threat generation khỏi defender assignment.

- Threat generator tạo các đường dẫn có thể sút, chuyền, chạy đón hoặc đổi hướng.
- Assignment solver ghép defender với threat bằng chi phí ETA, độ nguy hiểm còn lại, khoảng trống bị bỏ lại và khả năng gọi hỗ trợ.
- Skill layer chuyển assignment của cầu thủ điều khiển thành press, contain, cover hoặc support.

Đối với nhiều defender, dùng min-cost matching hoặc dynamic programming nhỏ thay vì chọn cầu thủ gần nhất. Sau assignment, phải chấm lại threat do khoảng trống mới xuất hiện. Đây là phản hồi hai chiều giữa kèm người và không gian.

### 8. Điều khiển và planner

Planner không được biết chi tiết cảm ứng hơn mức cần thiết. Nó phát hành `SkillGoal`.

```text
SkillGoal {
  objective,
  targetPoint or targetPlayer,
  desiredAction,
  latestStart,
  cancelDeadline,
  acceptableModes,
  safetyFallback,
  evidenceRequired
}
```

Skill layer chuyển `SkillGoal` thành joystick và A/B/C dựa trên queue thực tế. Actuator xác nhận DOWN, HOLD, UP và phản hồi engine. Nếu lệnh chưa được engine xác nhận, planner không được coi nó là đã thực hiện.

## So sánh các hướng tìm kiếm

| Phương pháp | Ưu điểm | Vấn đề với DLS | Kết luận |
|---|---|---|---|
| If/else và ngưỡng | Rẻ, dễ kiểm tra | Vỡ khi phản ứng AI và trạng thái chuyển pha | Chỉ dùng cho safety gates |
| Scalar weighted planner hiện tại | Dễ mở rộng | Trọng số che mâu thuẫn và không thể hiện bất định | Không nên là lõi |
| Full joint MCTS | Mô hình hóa được nhiều tác nhân | Không điều khiển được 21 cầu thủ, branch rất lớn | Không phù hợp trực tiếp |
| RL policy end-to-end | Có thể học policy phức tạp | Cần môi trường và dữ liệu phản thực tế, khó giải thích | Chưa dùng |
| Action-chain best-first | Giải thích được, hợp macro action | Phụ thuộc chất lượng forward model/evaluator | Phù hợp làm lõi |
| Beam search theo horizon thời gian | Bounded, dễ chạy real-time, giữ nhiều phương án | Có thể bỏ nhánh hiếm nhưng tốt | Phù hợp làm baseline mới |
| Robust MPC với scenario envelope | Xử lý lệnh liên tục và bất định | Cần response model và interval đáng tin | Hướng đích |
| Hierarchical Strategy–Skill | Tách chiến thuật khỏi thao tác, cho phép override | Tăng số giao diện cần kiểm soát | Nên dùng làm kiến trúc bao |

## Lộ trình phát triển thuật toán, chưa tích hợp

### Giai đoạn A, mô hình hóa

- Định nghĩa `BeliefState`, `ResponseScenario`, `ActionSchema`, `SkillGoal`.
- Chuyển `Monitor` quality, age, residual và epoch thành uncertainty bounds.
- Tách generator, transition, evaluator và actuator khỏi `planner.mjs` bằng interface thuần dữ liệu.

### Giai đoạn B, forward model phân nhánh

- Dùng engine physics đã khôi phục cho ball/player kinematics.
- Viết response templates cho teammate run, opponent press, cover, interception, keeper response và contact contest.
- Trả về interval và nhãn nguyên nhân thay vì một kết quả duy nhất.

### Giai đoạn C, chain planner

- Bounded best-first hoặc beam search theo thời gian.
- Pareto filter trước robust ranking.
- Giữ root action ổn định trong commitment window, nhưng tái lập kế hoạch khi belief vượt bounds.

### Giai đoạn D, defensive assignment

- Threat map và min-cost matching.
- Chấm lại space sau khi gán defender.
- Tách nhiệm vụ cầu thủ điều khiển khỏi nhiệm vụ đồng đội được dự báo.

### Giai đoạn E, adapter của Lab 1.1

- Lab 1.1 giữ nguyên.
- Thiết kế mới chỉ đọc cùng frame schema và dùng một adapter sinh `SkillGoal` giả lập.
- Chưa nối vào actuator, chưa chạy replay và chưa chạy game trong giai đoạn nghiên cứu này.

## Các giả định và giới hạn

- Mô hình phản ứng của AI đồng đội và đối thủ chưa được xác minh cho hành động mới. Các response template chỉ là giả thuyết có cấu trúc.
- Dữ liệu frame hiện có không bảo đảm quan sát toàn bộ decision state nội bộ của engine.
- DLS chỉ cho phép điều khiển trực tiếp cầu thủ được chọn. Không thể áp dụng trực tiếp các thuật toán điều khiển joint action của RoboCup.
- Các interval và robust utility cần được hiệu chỉnh sau này trên dữ liệu độc lập. Trước khi hiệu chỉnh, chúng chỉ là cận và quy tắc xếp hạng.
- Không có kết luận nào trong tài liệu này chứng minh tỷ lệ chuyền, sút, ghi bàn hoặc kết quả trận sẽ tăng.

## Kiến thức đã đủ để xây dựng bản thiết kế

- Tách planner, response model, skill layer và actuator là cần thiết.
- Candidate action phải có precondition, commitment, effect và fallback.
- Chuỗi hành động phải truyền state sau action, không chấm từng action độc lập.
- Đồng đội và đối thủ phải được biểu diễn bằng response scenarios, không phải một quỹ đạo duy nhất.
- Phòng thủ cần assignment và re-evaluation của khoảng trống.
- Uncertainty phải đi vào giá trị và điều kiện replan.

## Chưa đủ để kết luận

- Phân phối thực của các response scenarios.
- Khả năng dự báo đổi nhiệm vụ AI sau từng loại thao tác.
- Giới hạn thời gian thực tế của commitment và cancel cho mọi animation.
- Hiệu quả thực nghiệm của beam search, best-first hoặc robust MPC trên DLS.
- Hàm giá trị cuối cùng phù hợp với mục tiêu thắng trận.

## Kiểm chứng bắt buộc ở đợt sau

Khi được yêu cầu chuyển sang thực nghiệm, cần kiểm tra từng lớp riêng. Trước hết kiểm tra state reconstruction và interval. Sau đó kiểm tra từng response template. Cuối cùng so sánh chain planner với 1.1 trên các tình huống độc lập, ghi rõ kế hoạch mới có tạo cơ hội tốt hơn hay chỉ thay đổi các con số nội bộ.

