import { connectDatabase, disconnectDatabase } from '../config/db';
import { anonymizeDueAccounts } from '../services/account.service';
import { runExpirySweep } from '../services/matching/engine';

/** One-shot maintenance run for external schedulers (cron, Render cron job, GitHub Actions…). */
await connectDatabase();
const sweep = await runExpirySweep();
const anonymized = await anonymizeDueAccounts();
console.log(JSON.stringify({ ...sweep, anonymized }));
await disconnectDatabase();
