import { connectDatabase, disconnectDatabase } from '../config/db';
import { AuditLog, User } from '../models';

/** Usage: npm run make-admin -w server -- person@example.com — the ONLY way to grant the admin role. */
const email = process.argv[2]?.toLowerCase();
if (!email) {
  console.error('Usage: npm run make-admin -w server -- <email>');
  process.exit(1);
}
await connectDatabase();
const user = await User.findOneAndUpdate({ email }, { $set: { role: 'ADMIN' } }, { new: true });
if (!user) console.error(`No account found for ${email}`);
else {
  await AuditLog.create({
    actor: null,
    action: 'user.grant_admin',
    targetType: 'User',
    targetId: String(user._id),
    metadata: { via: 'cli' },
  });
  console.log(`${email} is now an administrator.`);
}
await disconnectDatabase();
process.exit(user ? 0 : 1);
