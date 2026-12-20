import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  monitorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Monitor', required: true },
  status: { type: String, enum: ['OPEN', 'RESOLVED'], default: 'OPEN', required: true },
  reason: { type: String, required: true, trim: true },
  startedAt: { type: Date, required: true },
  detectedAt: { type: Date, required: true },
  recoveredAt: { type: Date, default: null },
  resolvedAt: { type: Date, default: null },
  downtimeSeconds: { type: Number, min: 0, default: null },
}, { collection: 'incidents', timestamps: true });

schema.index({ monitorId: 1, startedAt: -1 });
schema.index({ monitorId: 1 }, { unique: true, partialFilterExpression: { status: 'OPEN' } });

export const Incident = mongoose.model('Incident', schema);
