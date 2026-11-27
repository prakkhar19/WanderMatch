import { Router } from 'express';
import multer from 'multer';
import {
  LIMITS,
  profileUpdateSchema,
  settingsSchema,
  type ProfileUpdateInput,
  type SettingsInput,
} from '@wandermatch/shared';
import { requireAuth, uid } from '../middleware/auth';
import { sensitiveLimiter } from '../middleware/rateLimit';
import { validate } from '../middleware/validate';
import { getDashboard } from '../services/dashboard.service';
import * as safety from '../services/safety.service';
import * as users from '../services/user.service';
import { body, handler, ok, param } from '../utils/http';

/** /api/users — other people: public profiles and blocking. */
export const userRoutes = Router();
userRoutes.use(requireAuth);
userRoutes.get(
  '/me/blocked',
  handler(async (req, res) => ok(res, await safety.listBlocked(uid(req)))),
);
userRoutes.get(
  '/:userId',
  validate(),
  handler(async (req, res) => ok(res, await users.getPublicProfile(uid(req), param(req, 'userId')))),
);
userRoutes.post(
  '/:userId/block',
  sensitiveLimiter,
  validate(),
  handler(async (req, res) => {
    await safety.blockUser(uid(req), param(req, 'userId'));
    ok(res, null, 'Traveller blocked. They can no longer match with or message you.');
  }),
);
userRoutes.delete(
  '/:userId/block',
  validate(),
  handler(async (req, res) => {
    await safety.unblockUser(uid(req), param(req, 'userId'));
    ok(res, null, 'Traveller unblocked.');
  }),
);

/** /api/profiles — the signed-in user's own profile, settings, avatar and dashboard. */
export const profileRoutes = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: LIMITS.avatarMaxBytes, files: 1 } });
profileRoutes.use(requireAuth);
profileRoutes.get(
  '/me',
  handler(async (req, res) => ok(res, await users.getMe(uid(req)))),
);
profileRoutes.patch(
  '/me',
  validate({ body: profileUpdateSchema }),
  handler(async (req, res) =>
    ok(res, await users.updateProfile(uid(req), body<ProfileUpdateInput>(req)), 'Profile saved'),
  ),
);
profileRoutes.patch(
  '/me/settings',
  validate({ body: settingsSchema }),
  handler(async (req, res) =>
    ok(res, await users.updateSettings(uid(req), body<SettingsInput>(req)), 'Settings saved'),
  ),
);
profileRoutes.post(
  '/me/avatar',
  sensitiveLimiter,
  upload.single('avatar'),
  handler(async (req, res) => ok(res, await users.setAvatar(uid(req), req.file), 'Profile photo updated')),
);
profileRoutes.delete(
  '/me/avatar',
  handler(async (req, res) => ok(res, await users.removeAvatar(uid(req)), 'Profile photo removed')),
);
profileRoutes.get(
  '/me/dashboard',
  handler(async (req, res) => ok(res, await getDashboard(uid(req)))),
);
