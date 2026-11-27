import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { NOTIFICATION_TYPES, REPORT_REASONS, REPORT_STATUSES, REPORT_TARGETS } from '@wandermatch/shared';

const notificationSchema = new Schema(
  {
    recipient: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    title: { type: String, required: true },
    body: { type: String, default: '' },
    link: { type: String, default: null },
    readAt: { type: Date, default: null },
    /** Same key twice = same event; the unique index makes delivery idempotent. */
    dedupeKey: { type: String, default: undefined },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
notificationSchema.index({ recipient: 1, readAt: 1, createdAt: -1 });
notificationSchema.index(
  { recipient: 1, dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } },
);
// Retention: notifications are removed automatically after 180 days.
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 180 * 86400 });
export type NotificationDoc = HydratedDocument<InferSchemaType<typeof notificationSchema>>;
export const Notification = model('Notification', notificationSchema);

const reportSchema = new Schema(
  {
    reporter: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    reportedUser: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    targetType: { type: String, enum: REPORT_TARGETS, required: true },
    targetId: { type: Schema.Types.ObjectId, required: true },
    /** Snapshot of the reported content so moderators see what the reporter saw. */
    targetPreview: { type: String, default: '' },
    reason: { type: String, enum: REPORT_REASONS, required: true },
    description: { type: String, default: '', maxlength: 1000 },
    status: { type: String, enum: REPORT_STATUSES, default: 'PENDING' },
    assignedTo: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    adminNotes: {
      type: [
        new Schema({ author: { type: Schema.Types.ObjectId, ref: 'User' }, note: String, at: Date }, { _id: false }),
      ],
      default: [],
    },
    resolution: { type: String, default: '' },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
reportSchema.index({ status: 1, createdAt: -1 });
reportSchema.index({ reportedUser: 1, createdAt: -1 });
reportSchema.index({ reporter: 1, targetType: 1, targetId: 1 });
export type ReportDoc = HydratedDocument<InferSchemaType<typeof reportSchema>>;
export const Report = model('Report', reportSchema);

const blockSchema = new Schema(
  {
    blocker: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    blocked: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
blockSchema.index({ blocker: 1, blocked: 1 }, { unique: true });
blockSchema.index({ blocked: 1 });
export const Block = model('Block', blockSchema);

const auditLogSchema = new Schema(
  {
    /** null = an automated system action. */
    actor: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    action: { type: String, required: true },
    targetType: { type: String, required: true },
    targetId: { type: String, required: true },
    metadata: { type: Schema.Types.Mixed, default: {} },
    ip: { type: String, default: '' },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ targetType: 1, targetId: 1, createdAt: -1 });
export const AuditLog = model('AuditLog', auditLogSchema);

const contactMessageSchema = new Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true },
    subject: { type: String, required: true },
    message: { type: String, required: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
export const ContactMessage = model('ContactMessage', contactMessageSchema);
