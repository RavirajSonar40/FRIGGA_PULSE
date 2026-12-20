import mongoose from 'mongoose';

const nonNegativeInteger = { type: Number, min: 0, validate: Number.isInteger, default: 0 };
const nullableDate = { type: Date, default: null };
const nullableNumber = { type: Number, min: 0, default: null };

const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  name: { type: String, required: true, trim: true },
  url: {
    type: String, required: true, trim: true,
    validate: {
      validator(value) {
        try {
          const url = new URL(value);
          return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
        } catch { return false; }
      },
      message: 'URL must be an HTTP or HTTPS endpoint without embedded credentials',
    },
  },
  method: { type: String, enum: ['GET'], default: 'GET', required: true },
  intervalSeconds: { type: Number, enum: [15, 30, 60, 120, 300], default: 30, required: true },
  timeoutMs: { type: Number, min: 1000, max: 10000, default: 5000, required: true },
  latencyThresholdMs: {
    type: Number, min: Number.MIN_VALUE, default: 500, required: true,
    validate: { validator(value) { return value < this.timeoutMs; }, message: 'Latency threshold must be lower than timeout' },
  },
  failureThreshold: { type: Number, min: 1, max: 5, default: 3, validate: Number.isInteger, required: true },
  recoveryThreshold: { type: Number, min: 1, max: 3, default: 2, validate: Number.isInteger, required: true },
  status: { type: String, enum: ['UNKNOWN', 'UP', 'DEGRADED', 'DOWN'], default: 'UNKNOWN', required: true },
  isPaused: { type: Boolean, default: false, required: true },
  consecutiveFailures: { ...nonNegativeInteger, required: true },
  consecutiveSuccesses: { ...nonNegativeInteger, required: true },
  firstFailureAt: nullableDate,
  firstRecoveryAt: nullableDate,
  lastCheckedAt: nullableDate,
  lastResponseTimeMs: nullableNumber,
  lastStatusCode: nullableNumber,
  nextCheckAt: { type: Date, default: Date.now, required: true },
}, { collection: 'monitors', timestamps: true });

schema.index({ userId: 1, createdAt: -1 });
schema.index({ isPaused: 1, nextCheckAt: 1 });

export const Monitor = mongoose.model('Monitor', schema);
