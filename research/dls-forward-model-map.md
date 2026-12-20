# Bản đồ forward model DLS từ các module đã khôi phục

## Mục tiêu

Tài liệu này chuyển các hàm đã có trong kho thành các thành phần của forward model có điều kiện theo action. Nó không khẳng định mọi hàm là engine nguyên bản hoàn chỉnh. Mỗi mục được phân loại theo mức có thể dùng làm transition, cận, hoặc response hypothesis.

## 1. Phân vùng độ tin cậy

| Cơ chế | Module | Có thể dùng | Giới hạn |
|---|---|---|---|
| Bóng rời rạc và nảy | `engine/core/dls-lab/src/physics.mjs` | Transition xác định khi launch và `ground` đã biết | Không tự chọn animation/contact |
| Launch của A/B/C | `DLS27-forecast-167/engine.mjs` | Sinh ball initial state có điều kiện theo key, lực, góc | Hỗ trợ và nhánh engine sau launch còn tách biệt |
| Quỹ đạo chuyền | `passRow`, `step` | Ball corridor và thời gian đến | Không chứng minh người nhận cuối cùng |
| Chạy cầu thủ | `route`, `ramp`, `smoothTurn`, `velocity` | Nominal reachable tube | `order`, clip và task sau action có thể đổi |
| Race tới bóng | `race`, `arrival`, `flightLimit` | Cận ETA với pose và height đã biết | Fallback, lock, contact contest chưa đầy đủ |
| Queue cảm ứng | `chain-input`, `chain-model` | Precondition, deadline, queue transition | Chưa phải chiến thuật |
| A/B/C và tiếp xúc | `chain.predict`, `compare`, `advance` | Action-conditioned candidate state | Không quyết định outcome AI sau contact |
| Tranh chấp | `contest.mjs` | Cấu trúc điều kiện và jitter đầu vào | Seed và phân xử thực tế có thể ẩn |
| Secondary press | `pressure.mjs` | Cận vị trí pressure và gate support | `draw`, task switch và arbitration chưa đủ |
| Keeper/goal gate | `prior.mjs`, `free`, `keeper` | Cận khả năng chặn và vùng bóng | Phản ứng animation và timing còn thiếu |

## 2. Physics transition của bóng

`step(ball, ground)` là transition rời rạc cho vector bóng

```text
b = (X,Y,Z,x,y,z,A,B,F,s)
X' = X + x
Y' = Y + y
Z' = Z + z
b' = ground_or_air_update(b, ground)
```

Nhánh ground dùng ngưỡng `Z <= 4119`, độ giảm `g`, ma sát `f`, bounce và signed truncation. Nhánh air dùng bảng `constants.air` và spin terms từ `A`, `B`, `F`.

Trong forward model, `step` nên là transition nền duy nhất cho ball physics. Các action khác chỉ sinh initial launch state. Không nên cộng thêm một quỹ đạo hình học sau khi đã gọi `step` vì sẽ double count physics.

`shotBall`, `plan`, `passRow` và `lockedKick` sinh những tham số đầu vào khác nhau.

```text
launch = L(frame, key, n, angle, contactMode, attributes)
ball_{t+1} = step(ball_t, ground)
```

`L` là action model. `step` là transition physics. Việc keeper có bắt, đẩy hay để bóng đi tiếp thuộc response model sau corridor, không thuộc `L`.

## 3. Player transition có điều kiện theo joystick và task

`route(p, h, queue)` là mô hình cầu thủ gần với forward model nhất trong kho. Mỗi tick nó thực hiện các bước sau.

1. Đọc command pending bằng `order(p, D-j)`.
2. Chọn `goal` từ command hoặc target hiện tại.
3. Tính bearing từ vị trí tới goal.
4. Giới hạn turn bằng `[-64, 64]` và cập nhật `smoothTurn`.
5. Cập nhật `run` qua `ramp`, giới hạn bởi `cap` và energy.
6. Tính velocity từ `speed`, clip, angle, drift và old blend.
7. Cập nhật vị trí.

Có thể biểu diễn nó như

```text
u_t = order(p, t)
θ_{t+1} = θ_t + clamp(wrap(bearing(goal_t) - θ_t), -64, 64)
s_{t+1} = smoothTurn(s_t, turn_t)
r_{t+1} = ramp(p, r_t, target_t)
v_{t+1} = velocity(p, r_{t+1}, θ_{t+1}, drift_t, s_{t+1})
p_{t+1} = p_t + v_{t+1}
```

Đây là transition danh định có điều kiện trên `goal`, `target`, `anim`, `mode`, `energy`, `drift`, `order` và `queue`. Nó chưa phải một policy AI. Khi task đổi, `goal_t` và `target_t` có thể thay đổi mà không do joystick hiện tại.

### Cận reachable

`arrival` dùng `alpha`, `delay`, `flightLimit`, pose, velocity và ball path để tìm tick đầu tiên mà margin không âm. Điều này tạo được `ETA interval` nếu mỗi biến chưa biết được lưu thành bounds.

```text
Reach_i(t) = radius(alpha(attr_i,t), speed_i, t-delay_i)
              + pose_drift_i(t)
Arrival_i = min { t | BallCorridor(t) ∩ Reach_i(t) != ∅ }
```

Không nên lưu một ETA duy nhất khi `delay`, height, pose hoặc task chưa chắc chắn. Lưu `[earliest, latest]` và nguyên nhân mở rộng khoảng.

## 4. Action model cho A/B/C

`plan(f,id,key,n,deg)` là nơi có thể tạo action-conditioned launch model.

- A gần khung thành dùng `shotParams`, `shotBall`, `correct`, `capped` và `dispersion`.
- B dùng `liftB`, `pass`, `race` và `passRow`.
- C dùng launch velocity với độ cao cố định hiện tại và cần tách riêng loại loft/cross.

Một candidate phải giữ toàn bộ provenance.

```text
ActionCandidate {
  key, n, angle,
  launch,
  sourceModel,
  assistMode,
  contactMode,
  intendedReceiver,
  receiverEvidence,
  preconditions,
  cancelDeadline,
  launchDeadline
}
```

`intendedReceiver` từ `pass()` chỉ là kết quả tối ưu của race model. Nó không phải owner tương lai. Owner hypothesis chỉ được nâng cấp khi response set có contact evidence và possession event phù hợp.

## 5. Race model và phản ứng người nhận

`pass(f, src, O, a, v, mode)` thử các offset góc, chạy `race()` cho hai đội và chấm

```text
score(angle) = opponentCost(angle) - teammateCost(angle)
```

Đây là một forward-model component hữu ích vì nó đã gắn launch với arrival của nhiều cầu thủ. Tuy nhiên, nó đang tối ưu receiver theo race, chưa đưa task arbitration và contact animation vào state transition.

Nên chuyển kết quả thành response branches.

```text
receiverBranches = [
  {label:'teammate-arrives-first', condition: ownArrival < opponentArrival},
  {label:'opponent-arrives-first', condition: opponentArrival < ownArrival},
  {label:'duel', condition: intervals-overlap},
  {label:'no-contact', condition: corridor-leaves-reachable-set}
]
```

Nếu các ETA là intervals giao nhau, không được tự chọn branch teammate chỉ vì nominal ETA nhỏ hơn.

## 6. Queue, contact và commitment

`chain-model.state` đọc `group`, `eta`, `task`, `has`, `delay`, `kind`, `rem` và queue A/B/C. `chain.predict` phân loại `locked`, `charging`, `queued`, `carry`, `incoming`, `unassigned`. `chain-input.transition` mô phỏng accepted edge set và queue.

Đây là phần nên làm precondition và commitment state.

```text
ContactPrecondition =
  selected == actor
  ∧ phase == playing
  ∧ queue_mask == touch_mask
  ∧ action key accepted
  ∧ contact window intersects action deadline
```

Một queued action chưa phải contact. Một `KICK` schedule chưa phải ball launch. Một launch dự báo chưa phải possession transfer. Ba mốc này phải là event riêng trong SMDP.

## 7. Contact và contest

`contest.tackleScore` cho thấy kết quả tranh chấp phụ thuộc `jitter(seed,id)`, body delta, opposite delta, miss, velocity error và base. Nếu seed hoặc arbitration order không nằm trong frame, nó phải được gắn là latent response variable.

```text
DuelOutcome ∈ {
  clean-win,
  clean-loss,
  loose-ball,
  interrupted,
  foul-or-stop
}
```

Không nên đưa `tackleScore` thành xác suất. Có thể dùng nó để sinh điều kiện loại hoặc khoảng nguy cơ khi toàn bộ input đã biết.

## 8. Support và secondary press

`pressure.assist` có các gate dựa trên slot, sign, khoảng cách, timer, gap và biến `draw`. Khi `draw` chưa biết, kết quả có ba trạng thái `true`, `false`, `unknown`. `pressure.pressure` sinh point, angle và code cho slot 12/13.

Do đó secondary press nên có response set

```text
supportBranches = [
  {label:'support-confirmed', condition: gate == true},
  {label:'support-delayed', condition: gate unknown or timer pending},
  {label:'support-denied', condition: gate == false}
]
```

Planner không được tính benefit của support-confirmed vào guaranteed value khi `draw` hoặc task transition chưa xác định.

## 9. Keeper và vùng sút

`free`, `keeper`, `flightLimit`, `reachHeight` và `prior` có thể tạo corridor và các cận chặn. Một shot branch cần chứa

```text
ShotOutcome {
  goalCorridor,
  keeperReachInterval,
  blockInterval,
  reboundInterval,
  outOfPlayInterval,
  terminalEvent
}
```

Chỉ một `goalCorridor` không đủ chứng minh goal. Goal cần là response branch sau khi keeper reach, ball path và terminal gate đều không giao nhau. Ngược lại, `possible goal` không được bù cho `guaranteed turnover` trong value vector.

## 10. Cấu trúc transition đề xuất cho DLS

```text
DlsBelief {
  frame,
  ballSet,
  playerSets,
  queueState,
  contactHypotheses,
  possessionHypotheses,
  taskHypotheses,
  actionHistory,
  uncertaintyReasons
}

DlsAction {
  key, power, angle, joystick,
  launchModel,
  durationBounds,
  cancelDeadline,
  effectsOnControlFields
}

DlsResponse {
  label,
  condition,
  engineEvents,
  uncontrolledFields,
  nextBelief,
  duration,
  spaceDelta,
  terminal
}
```

Transition cần chạy theo thứ tự

```text
precondition
→ queue transition
→ launch/contact event
→ ball physics
→ player reachable sets
→ response arbitration
→ possession/task update
→ space update
→ terminal and value bounds
```

Không được chạy space evaluator trước possession/task update vì khoảng trống và quyền kiểm soát phụ thuộc vào người thực sự chạm bóng.

## 11. Cơ chế nào đã đủ để dùng làm lõi

- `step` đủ rõ để làm ball physics transition khi launch state biết.
- `route`, `ramp`, `smoothTurn`, `speed`, `alpha` đủ để tạo nominal player trajectory và reachable bounds ban đầu.
- `arrival`, `flightLimit` đủ để tạo ETA intervals có điều kiện.
- `chain-model` và `chain-input` đủ để mô hình hóa queue precondition, schedule và commitment event.
- `pass`, `race`, `free` đủ để sinh candidate corridor và receiver/keeper response hypotheses.

## 12. Cơ chế chưa thể kết luận bằng tĩnh

- AI task sau khi chuyền hoặc sau khi bị áp sát.
- Arbitration khi nhiều cầu thủ cùng tới contact window.
- Phân phối và seed của tackle/contact jitter trong mọi tình huống.
- Keeper animation và phản ứng sau khi corridor giao reach interval.
- Việc `intendedReceiver` có được engine ưu tiên trong mọi assist mode.
- Tương quan giữa queue lịch sử, animation và việc hủy hoặc đổi action.

## 13. Hệ quả đối với planner

Forward model của DLS không nên là một response template tổng quát. Nó phải là composition của các transition có mã nguồn cụ thể, sau đó mới thêm response branches cho phần AI chưa xác định.

```text
F_DLS = F_queue
      ∘ F_contact
      ∘ F_launch
      ∘ F_ballPhysics
      ∘ F_reachablePlayers
      ∘ F_responseArbitration
      ∘ F_possessionTask
      ∘ F_space
```

Trong composition này, sáu thành phần đầu đã có một phần mã khôi phục. `F_responseArbitration` và phần lớn `F_possessionTask` vẫn là tập giả thuyết có điều kiện. Đây là giới hạn nền tảng cần giữ trong mọi kế hoạch sau này.

