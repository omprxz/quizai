const globalForBreaker = globalThis;
if (!globalForBreaker.__quizaiAiCircuitBreaker) {
  globalForBreaker.__quizaiAiCircuitBreaker = new Map();
}

const FAILURE_THRESHOLD = 2;

export function isModelCoolingDown(modelId) {
  const entry = globalForBreaker.__quizaiAiCircuitBreaker.get(modelId);
  if (!entry) return false;
  if (entry.cooldownUntil && entry.cooldownUntil > Date.now()) {
    return true;
  }
  if (entry.cooldownUntil && entry.cooldownUntil <= Date.now()) {
    globalForBreaker.__quizaiAiCircuitBreaker.delete(modelId);
  }
  return false;
}

export function recordModelFailure(modelId, cooldownSeconds = 120) {
  const store = globalForBreaker.__quizaiAiCircuitBreaker;
  const current = store.get(modelId) || { failures: 0, cooldownUntil: 0 };
  const failures = current.failures + 1;
  const cooldownUntil =
    failures >= FAILURE_THRESHOLD ? Date.now() + cooldownSeconds * 1000 : 0;
  store.set(modelId, { failures, cooldownUntil });
}

export function recordModelSuccess(modelId) {
  globalForBreaker.__quizaiAiCircuitBreaker.delete(modelId);
}

export function resetCircuitBreakers() {
  globalForBreaker.__quizaiAiCircuitBreaker.clear();
}
