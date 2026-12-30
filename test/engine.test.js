import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {
  reviewCard,
  buildDailySession,
  computeDailyTarget,
  computeReadiness,
  computeStreak,
  computeBadges,
  scoreMockExam,
  warsawDateKey,
} from "../lib/engine.js";
import { ProgressStore, createEmptyProgress, validateProgressPayload } from "../lib/store.js";

const bank = JSON.parse(fs.readFileSync(new URL("../data/questions_bank.json", import.meta.url), "utf8"));

test("question bank integrity: 521 questions, 3 options, keys, explanations, topics, images", () => {
  assert.equal(bank.questions.length, 521);
  const bySubject = { 1: 0, 2: 0, 3: 0, 4: 0 };
  const validTopics = new Set(bank.topics.map((t) => t.slug));
  let figLinks = 0;

  for (const q of bank.questions) {
    bySubject[q.subject_id] += 1;
    assert.ok(["A", "B", "C"].includes(q.correct), `Bad key on ${q.id}`);
    assert.ok(q.options.A && q.options.B && q.options.C, `Missing option on ${q.id}`);
    assert.ok(q.explanation && q.explanation.length >= 20, `Missing explanation on ${q.id}`);
    assert.ok(validTopics.has(q.topic), `Bad topic on ${q.id}: ${q.topic}`);
    for (const im of q.images) {
      figLinks += 1;
      const imgPath = new URL(`../public/images/${im.file}`, import.meta.url);
      assert.ok(fs.existsSync(imgPath), `Missing image ${im.file}`);
    }
  }
  assert.deepEqual(bySubject, { 1: 338, 2: 40, 3: 75, 4: 68 });
  assert.equal(figLinks, 60);
});

test("spaced repetition scheduler: correct extends interval, wrong returns in 10 min", () => {
  const t0 = new Date("2026-12-30T15:00:00.000Z");
  let c = reviewCard(null, true, t0);
  assert.equal(c.reps, 1);
  assert.equal(c.intervalDays, 1);

  const t1 = new Date("2026-12-31T15:00:00.000Z");
  c = reviewCard(c, true, t1);
  assert.equal(c.reps, 2);
  assert.equal(c.intervalDays, 3);

  const t2 = new Date("2027-01-03T15:00:00.000Z");
  c = reviewCard(c, false, t2);
  assert.equal(c.reps, 0);
  assert.equal(c.lapses, 1);
  assert.equal(c.intervalDays, 0);
  assert.equal(new Date(c.dueAt).getTime() - t2.getTime(), 10 * 60000);
});

test("daily session mixes due reviews and new questions and respects exam date pace", () => {
  const now = new Date("2026-12-30T15:00:00.000Z");
  const progress = createEmptyProgress();
  // Add 5 overdue cards
  for (let i = 0; i < 5; i++) {
    const q = bank.questions[i];
    progress.cards[q.id] = {
      reps: 1,
      intervalDays: 1,
      ease: 2.3,
      dueAt: new Date(now.getTime() - 3600000).toISOString(),
      lastReviewedAt: new Date(now.getTime() - 86400000).toISOString(),
      totalAttempts: 1,
      totalCorrect: 1,
      lapses: 0,
      recent: [true],
    };
  }
  const session = buildDailySession(bank, progress, now);
  assert.equal(session.questionIds.length, 20);
  assert.equal(session.reviewCount, 5);
  assert.equal(session.newCount, 15);

  // With close exam date, daily target adapts upward
  progress.settings.examDate = "2027-01-20";
  const target = computeDailyTarget(bank, progress, now);
  assert.ok(target.targetCount > 20, `Expected >20, got ${target.targetCount}`);
});

test("mock exam scoring enforces 6/8 per subject and all-4 pass rule", () => {
  const makeAnswers = (counts) => {
    const res = {};
    for (const sid of [1, 2, 3, 4]) {
      const qs = bank.questions.filter((q) => q.subject_id === sid).slice(0, 8);
      res[sid] = qs.map((q, idx) => ({
        questionId: q.id,
        selected: idx < counts[sid - 1] ? q.correct : q.correct === "A" ? "B" : "A",
      }));
    }
    return res;
  };

  const passRes = scoreMockExam(bank, makeAnswers([6, 7, 8, 6]));
  assert.equal(passRes.passed, true);
  assert.equal(passRes.totalCorrect, 27);
  assert.equal(passRes.wrongQuestionIds.length, 5);

  const failRes = scoreMockExam(bank, makeAnswers([8, 8, 8, 5]));
  assert.equal(failRes.passed, false);
  assert.equal(failRes.subjectResults[3].passed, false);
  assert.equal(failRes.wrongQuestionIds.length, 3);
});

test("readiness, Warsaw streak, badges and store export/import round-trip", () => {
  const tmpFile = path.join(os.tmpdir(), `uke-test-${Date.now()}.json`);
  const store = new ProgressStore(tmpFile);
  const now = new Date("2026-12-30T15:00:00.000Z");

  const r0 = computeReadiness(bank, store.get(), now);
  assert.ok(r0.overallEstimatedPassProb < 5);

  const p = store.get();
  p.studyDays["2026-12-28"] = 10;
  p.studyDays["2026-12-29"] = 12;
  p.studyDays[warsawDateKey(now)] = 5;
  p.flags["s1_q001"] = true;
  p.notes["s1_q001"] = "Szkło to izolator";
  store.save(p);

  const streak = computeStreak(store.get().studyDays, now);
  assert.equal(streak.current, 3);
  assert.equal(streak.studiedToday, true);

  const badges = computeBadges(bank, store.get(), r0, streak);
  assert.equal(badges.topics.length, 20);
  assert.equal(badges.milestones.length, 5);

  // Round-trip validation
  const exported = JSON.parse(JSON.stringify(store.get()));
  const validated = validateProgressPayload(exported);
  assert.equal(validated.notes["s1_q001"], "Szkło to izolator");
  assert.equal(validated.flags["s1_q001"], true);
  assert.throws(() => validateProgressPayload({ schemaVersion: 99 }));

  fs.unlinkSync(tmpFile);
});
