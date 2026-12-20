import mongoose from 'mongoose';
import { z } from 'zod';

const schema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
  email: { type: String, required: true, trim: true, lowercase: true, unique: true, validate: value => z.email().safeParse(value).success },
  passwordHash: { type: String, required: true, select: false },
}, {
  collection: 'users',
  timestamps: true,
  toJSON: { transform: (_doc, result) => { delete result.passwordHash; return result; } },
});

export const User = mongoose.model('User', schema);
