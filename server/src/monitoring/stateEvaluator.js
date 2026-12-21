const targetFailures = new Set(['HTTP_ERROR', 'HTTP_REDIRECT', 'TIMEOUT', 'DNS_ERROR', 'CONNECTION_REFUSED', 'CONNECTION_RESET', 'TLS_ERROR', 'NETWORK_ERROR']);

export const resetTracking = () => ({
  consecutiveFailures: 0, consecutiveSuccesses: 0, firstFailureAt: null, firstRecoveryAt: null,
});

export function evaluateState(monitor, observation) {
  const checkedAt = new Date(observation.checkedAt);
  const previous = monitor.lastCheckedAt && new Date(monitor.lastCheckedAt);
  const gap = previous && checkedAt - previous > 2 * monitor.intervalSeconds * 1000 + monitor.timeoutMs;
  const tracking = gap ? resetTracking() : monitor;
  const state = { status: monitor.status, ...resetTracking() };
  if (!observation.success && !targetFailures.has(observation.errorType)) return { state, transition: null };

  if (observation.success) {
    const successfulStatus = observation.responseTimeMs > monitor.latencyThresholdMs ? 'DEGRADED' : 'UP';
    if (monitor.status !== 'DOWN') return { state: { ...state, status: successfulStatus }, transition: null };
    const consecutiveSuccesses = Math.min(monitor.recoveryThreshold, (tracking.consecutiveSuccesses || 0) + 1);
    const firstRecoveryAt = tracking.consecutiveSuccesses > 0 && tracking.firstRecoveryAt ? tracking.firstRecoveryAt : checkedAt;
    if (consecutiveSuccesses >= monitor.recoveryThreshold) {
      return { state: { ...state, status: successfulStatus }, transition: { type: 'resolve', recoveredAt: firstRecoveryAt, resolvedAt: checkedAt } };
    }
    return { state: { ...state, consecutiveSuccesses, firstRecoveryAt }, transition: null };
  }

  const consecutiveFailures = Math.min(monitor.failureThreshold, (tracking.consecutiveFailures || 0) + 1);
  const firstFailureAt = tracking.consecutiveFailures > 0 && tracking.firstFailureAt ? tracking.firstFailureAt : checkedAt;
  const down = consecutiveFailures >= monitor.failureThreshold;
  return {
    state: { ...state, status: down ? 'DOWN' : monitor.status, consecutiveFailures, firstFailureAt },
    transition: down ? { type: 'open', reason: observation.errorType, startedAt: firstFailureAt, detectedAt: checkedAt } : null,
  };
}
