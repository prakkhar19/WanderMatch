import { logger } from '../config/logger';
import { anonymizeDueAccounts } from '../services/account.service';
import { runExpirySweep } from '../services/matching/engine';

const SWEEP_INTERVAL_MS = 60_000;
const ANONYMIZE_INTERVAL_MS = 6 * 60 * 60_000;

/**
 * In-process scheduler. All state lives in MongoDB and every job is idempotent,
 * so it is safe to run on several instances at once, to miss ticks, or to be
 * replaced by an external cron calling `npm run job:expire`.
 */
export function startScheduler(): () => void {
  let sweeping = false;
  const sweep = async () => {
    if (sweeping) return;
    sweeping = true;
    try {
      const result = await runExpirySweep();
      if (result.expiredMatches || result.expiredRequests || result.repaired || result.proposals)
        logger.info(result, 'Matching sweep');
    } catch (err) {
      logger.error({ err }, 'Matching sweep failed');
    } finally {
      sweeping = false;
    }
  };
  const anonymize = () =>
    anonymizeDueAccounts()
      .then((n) => n && logger.info({ accounts: n }, 'Anonymised deleted accounts'))
      .catch((err) => logger.error({ err }, 'Anonymisation failed'));

  const timers = [setInterval(sweep, SWEEP_INTERVAL_MS), setInterval(anonymize, ANONYMIZE_INTERVAL_MS)];
  timers.forEach((t) => t.unref());
  void sweep();
  void anonymize();
  return () => timers.forEach(clearInterval);
}
