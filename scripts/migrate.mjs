#!/usr/bin/env node
import 'dotenv/config';
import dotenv from 'dotenv';
import path from 'node:path';
import mongoose from 'mongoose';
import User from '../src/models/user.js';
import Quiz from '../src/models/quiz.js';
import Response from '../src/models/response.js';
import Otp from '../src/models/otp.js';
import Flashcard from '../src/models/flashcard.js';
import LiveRoom from '../src/models/liveRoom.js';
import Feedback from '../src/models/feedback.js';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const isDryRun = process.argv.includes('--dry-run');

async function migrate() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('Error: MONGODB_URI is not set in .env.local or environment.');
    process.exit(1);
  }

  console.log(`Connecting to MongoDB (${isDryRun ? 'DRY RUN' : 'LIVE'})...`);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
  const db = mongoose.connection.db;

  const stats = {
    usersNormalized: 0,
    quizzesMigrated: 0,
    responsesMigrated: 0,
    indexesSynced: [],
  };

  // 1. Normalize user emails and mark legacy credential users as verified so old accounts stay active
  const usersCol = db.collection('users');
  const legacyUsers = await usersCol
    .find({
      $or: [{ emailVerified: { $exists: false } }, { xp: { $exists: false } }],
    })
    .toArray();

  for (const u of legacyUsers) {
    const update = {};
    if (u.email && u.email !== u.email.toLowerCase().trim()) {
      update.email = u.email.toLowerCase().trim();
    }
    if (u.emailVerified === undefined) {
      // Preserve access for pre-upgrade accounts
      update.emailVerified = u.createdAt ? new Date(u.createdAt) : new Date();
    }
    if (u.xp === undefined) update.xp = 0;
    if (u.level === undefined) update.level = 1;
    if (u.streak === undefined) update.streak = 0;
    if (u.longestStreak === undefined) update.longestStreak = 0;
    if (!Array.isArray(u.badges)) update.badges = [];
    if (!Array.isArray(u.oauthAccounts)) update.oauthAccounts = [];
    if (u.leaderboardOptIn === undefined) update.leaderboardOptIn = false;

    if (Object.keys(update).length > 0) {
      stats.usersNormalized++;
      if (!isDryRun) {
        await usersCol.updateOne({ _id: u._id }, { $set: update });
      }
    }
  }

  // 2. Convert Quiz.userid string -> ObjectId
  const quizzesCol = db.collection('quizzes');
  const stringUserQuizzes = await quizzesCol.find({ userid: { $type: 'string' } }).toArray();
  for (const q of stringUserQuizzes) {
    if (mongoose.isValidObjectId(q.userid)) {
      stats.quizzesMigrated++;
      if (!isDryRun) {
        await quizzesCol.updateOne(
          { _id: q._id },
          { $set: { userid: new mongoose.Types.ObjectId(q.userid) } }
        );
      }
    }
  }

  // 3. Convert Response.userid and Response.quizid string -> ObjectId
  const responsesCol = db.collection('responses');
  const stringResponses = await responsesCol
    .find({
      $or: [{ userid: { $type: 'string' } }, { quizid: { $type: 'string' } }],
    })
    .toArray();

  for (const r of stringResponses) {
    const setFields = {};
    if (typeof r.userid === 'string') {
      setFields.userid = mongoose.isValidObjectId(r.userid)
        ? new mongoose.Types.ObjectId(r.userid)
        : null;
    }
    if (typeof r.quizid === 'string' && mongoose.isValidObjectId(r.quizid)) {
      setFields.quizid = new mongoose.Types.ObjectId(r.quizid);
    }
    if (Object.keys(setFields).length > 0) {
      stats.responsesMigrated++;
      if (!isDryRun) {
        await responsesCol.updateOne({ _id: r._id }, { $set: setFields });
      }
    }
  }

  // 4. Sync schema indexes
  if (!isDryRun) {
    for (const model of [User, Quiz, Response, Otp, Flashcard, LiveRoom, Feedback]) {
      await model.syncIndexes();
      stats.indexesSynced.push(model.modelName);
    }
  }

  console.log('Migration complete:', JSON.stringify(stats, null, 2));
  await mongoose.disconnect();
}

migrate().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
