import mongoose from 'mongoose';
import { env } from './env.js';
import { User } from '../modules/auth/user.model.js';
import { Monitor } from '../modules/monitors/monitor.model.js';
import { HealthCheck } from '../modules/health-checks/healthCheck.model.js';
import { Incident } from '../modules/incidents/incident.model.js';

export async function initializeIndexes() {
  await Promise.all([User, Monitor, HealthCheck, Incident].map(model => model.createIndexes()));
}

export async function connectDatabase() {
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  await initializeIndexes();
  console.log('MongoDB connected');
}

export async function disconnectDatabase() {
  await mongoose.disconnect();
}
