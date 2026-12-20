// A strategic result may update the active control plan only while it still
// belongs to a usable observation window. The dashboard may display rejected
// results, but the actuator never receives them through the active plan.
export function acceptStrategyPlan(active,candidate,now,age=55){
 if(!candidate||!Number.isFinite(candidate.at)||!Number.isFinite(now))
  return {plan:active,accepted:false,reason:'invalid-time'}
 const elapsed=now-candidate.at
 if(elapsed<0||elapsed>age)return {plan:active,accepted:false,reason:'stale',elapsed}
 return {plan:candidate,accepted:true,reason:'fresh',elapsed}
}

// An intermediate worker result is the fast fallback published while the
// strategic pass is still running. It must keep the single worker mailbox
// busy until the final result arrives, otherwise each frame queues another
// strategic pass and its plan ages out before it can be considered.
export function workerBusyForResult(intermediate){
 return Boolean(intermediate)
}

