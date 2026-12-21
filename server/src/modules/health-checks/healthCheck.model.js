import mongoose from 'mongoose';
import { env } from '../../config/env.js';

// Only known, generic diagnostics are retained; arbitrary upstream text can contain secrets.
const safeMessages = new Set([
  'Request timed out', 'Connection refused', 'DNS lookup failed',
  'Connection reset', 'TLS handshake failed', 'Unexpected HTTP status',
  'Network request failed', 'Health check failed',
  'Redirect responses are not followed', 'Destination blocked by security policy',
]);

const schema = new mongoose.Schema({
  monitorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Monitor', required: true },
  success: { type: Boolean, required: true },
  isSlow: { type: Boolean, default: false },
  analyticsCommitted: { type: Boolean, select: false },
  statusCode: { type: Number, default: null, min: 100, max: 599, validate: value => value === null || Number.isInteger(value) },
  responseTimeMs: { type: Number, required: true, min: 0 },
  errorType: { type: String, default: null, trim: true, maxlength: 80, match: /^[A-Za-z0-9_-]+$/ },
  errorMessage: {
    type: String, default: null,
    set: value => value == null ? null : safeMessages.has(value) ? value : 'Health check failed',
  },
  checkedAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
}, { collection: 'health_checks', toJSON: { transform: (_doc, result) => { delete result.analyticsCommitted; return result; } } });

schema.pre('validate', function () {
  if (this.checkedAt && (this.isNew || this.isModified('checkedAt'))) {
    this.expiresAt = new Date(this.checkedAt.getTime() + env.HEALTH_CHECK_RETENTION_DAYS * 86400000);
  }
});
schema.index({ monitorId: 1, checkedAt: -1 });
schema.index({ monitorId: 1, checkedAt: -1, _id: -1 });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const HealthCheck = mongoose.model('HealthCheck', schema);
