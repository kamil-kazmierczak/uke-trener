// Spaced repetition scheduler, UKE exam scoring, readiness estimator, streak & badges
export const WARSAW_TZ = "Europe/Warsaw";

export function warsawDateKey(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: WARSAW_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function addDaysToDateKey(dateKey, deltaDays) {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function daysBetweenDateKeys(fromKey, toKey) {
  const [y1, m1, d1] = fromKey.split("-").map(Number);
  const [y2, m2, d2] = toKey.split("-").map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86400000);
}

export function createEmptyCard() {
  return {
    reps: 0,
    intervalDays: 0,
    ease: 2.3,
    dueAt: null,
    lastReviewedAt: null,
    totalAttempts: 0,
    totalCorrect: 0,
    lapses: 0,
    recent: [], // last 5 booleans
  };
}

export function reviewCard(prevCard, isCorrect, now = new Date(), examDate = null) {
  const card = prevCard ? { ...prevCard, recent: [...(prevCard.recent || [])] } : createEmptyCard();
  card.totalAttempts += 1;
  card.lastReviewedAt = now.toISOString();
  card.recent.push(Boolean(isCorrect));
  if (card.recent.length > 5) card.recent.shift();

  if (isCorrect) {
    card.totalCorrect += 1;
    if (card.reps === 0) {
      card.intervalDays = 1;
    } else if (card.reps === 1) {
      card.intervalDays = 3;
    } else {
      card.intervalDays = Math.min(45, Math.max(4, Math.round(card.intervalDays * card.ease)));
    }
    card.reps += 1;
    card.ease = Math.min(2.8, Number((card.ease + 0.08).toFixed(2)));

    // If exam date is set and upcoming, cap interval so card returns before exam
    if (examDate) {
      const todayKey = warsawDateKey(now);
      const daysLeft = daysBetweenDateKeys(todayKey, examDate);
      if (daysLeft > 1 && card.intervalDays >= daysLeft) {
        card.intervalDays = Math.max(1, Math.floor(daysLeft * 0.6));
      }
    }
    card.dueAt = new Date(now.getTime() + card.intervalDays * 86400000).toISOString();
  } else {
    card.reps = 0;
    card.lapses += 1;
    card.intervalDays = 0;
    card.ease = Math.max(1.3, Number((card.ease - 0.2).toFixed(2)));
    // Mistakes return sooner (10 minutes)
    card.dueAt = new Date(now.getTime() + 10 * 60000).toISOString();
  }

  return card;
}

export function isCardMastered(card) {
  if (!card || card.totalAttempts === 0) return false;
  if (card.reps >= 2) return true;
  if (card.recent && card.recent.length >= 2) {
    const lastTwo = card.recent.slice(-2);
    return lastTwo[0] && lastTwo[1];
  }
  return false;
}

export function isCardDue(card, now = new Date()) {
  if (!card || !card.dueAt) return false;
  return new Date(card.dueAt).getTime() <= now.getTime();
}

export function computeDailyTarget(bank, progress, now = new Date()) {
  const total = bank.questions.length;
  let mastered = 0;
  for (const q of bank.questions) {
    if (isCardMastered(progress.cards[q.id])) mastered += 1;
  }
  const remaining = Math.max(0, total - mastered);
  const examDate = progress.settings?.examDate || null;
  if (!examDate) {
    return { targetCount: 20, reason: "domyślne tempo (10–15 min dziennie)", daysLeft: null };
  }
  const todayKey = warsawDateKey(now);
  const daysLeft = daysBetweenDateKeys(todayKey, examDate);
  if (daysLeft <= 0) {
    return { targetCount: 25, reason: "dzień egzaminu lub termin minął — szybka powtórka", daysLeft };
  }
  // Need ~2 passes on remaining questions plus buffer
  const neededPerDay = Math.ceil((remaining * 1.5) / daysLeft);
  const targetCount = Math.min(50, Math.max(15, neededPerDay));
  return {
    targetCount,
    reason: `dopasowane do daty egzaminu (${daysLeft} dni, pozostało ${remaining} nieopanowanych)`,
    daysLeft,
  };
}

export function buildDailySession(bank, progress, now = new Date(), requestedCount = null) {
  const { targetCount } = computeDailyTarget(bank, progress, now);
  const limit = requestedCount ? Math.min(60, Math.max(5, requestedCount)) : targetCount;

  const due = [];
  const unseenBySubject = new Map();
  const weakNotDue = [];

  for (const q of bank.questions) {
    const c = progress.cards[q.id];
    if (!c || c.totalAttempts === 0) {
      if (!unseenBySubject.has(q.subject_id)) unseenBySubject.set(q.subject_id, []);
      unseenBySubject.get(q.subject_id).push(q.id);
    } else if (isCardDue(c, now)) {
      const overdueMs = now.getTime() - new Date(c.dueAt).getTime();
      const flagBoost = progress.flags[q.id] ? 1e9 : 0;
      const lapseBoost = (c.lapses || 0) * 86400000;
      due.push({ id: q.id, priority: overdueMs + lapseBoost + flagBoost });
    } else if (!isCardMastered(c)) {
      weakNotDue.push({ id: q.id, priority: (c.lapses || 0) * 10 - (c.reps || 0) });
    }
  }

  due.sort((a, b) => b.priority - a.priority);
  weakNotDue.sort((a, b) => b.priority - a.priority);

  // Up to 65% due reviews, rest new questions (or fill from whichever pool has items)
  const maxDue = Math.min(due.length, Math.ceil(limit * 0.65));
  const selected = due.slice(0, maxDue).map((x) => x.id);
  const selectedSet = new Set(selected);

  // Round-robin new questions across subjects (prioritizing subjects with lower coverage)
  const subjectIds = [1, 2, 3, 4];
  let idx = 0;
  let guard = 0;
  while (selected.length < limit && guard < 2000) {
    guard++;
    const sid = subjectIds[idx % subjectIds.length];
    idx++;
    const pool = unseenBySubject.get(sid);
    if (pool && pool.length > 0) {
      const qid = pool.shift();
      if (!selectedSet.has(qid)) {
        selected.push(qid);
        selectedSet.add(qid);
      }
    }
    if ([...unseenBySubject.values()].every((p) => p.length === 0)) break;
  }

  // If still below limit, add remaining due reviews, then weak cards
  for (const item of due.slice(maxDue)) {
    if (selected.length >= limit) break;
    if (!selectedSet.has(item.id)) {
      selected.push(item.id);
      selectedSet.add(item.id);
    }
  }
  for (const item of weakNotDue) {
    if (selected.length >= limit) break;
    if (!selectedSet.has(item.id)) {
      selected.push(item.id);
      selectedSet.add(item.id);
    }
  }

  return {
    questionIds: selected,
    dueCount: due.length,
    newCount: selected.filter((id) => !progress.cards[id] || progress.cards[id].totalAttempts === 0).length,
    reviewCount: selected.filter((id) => progress.cards[id] && progress.cards[id].totalAttempts > 0).length,
  };
}

function nCk(n, k) {
  let r = 1;
  for (let i = 1; i <= k; i++) {
    r = (r * (n - i + 1)) / i;
  }
  return r;
}

export function binomialAtLeast(n, kMin, p) {
  const clamped = Math.max(0, Math.min(1, p));
  let sum = 0;
  for (let k = kMin; k <= n; k++) {
    sum += nCk(n, k) * Math.pow(clamped, k) * Math.pow(1 - clamped, n - k);
  }
  return Math.max(0, Math.min(1, sum));
}

export function estimateQuestionProb(card) {
  if (!card || card.totalAttempts === 0) return 1 / 3; // random guess baseline
  const recent = card.recent && card.recent.length > 0 ? card.recent : [];
  const recentAcc = recent.length > 0
    ? recent.filter(Boolean).length / recent.length
    : card.totalCorrect / card.totalAttempts;
  // Blend with prior (strength 1.5) so 1 lucky guess doesn't jump to 100%
  const weight = recent.length;
  const blended = (recentAcc * weight + 0.33 * 1.2) / (weight + 1.2);
  const stabilityBonus = Math.min(0.12, (card.reps || 0) * 0.04);
  return Math.max(0.15, Math.min(0.97, blended + stabilityBonus));
}

export function computeReadiness(bank, progress, now = new Date()) {
  const subjects = [];
  let overallPassProb = 1;
  let totalMastered = 0;
  let totalSeen = 0;
  let totalDue = 0;

  for (const s of bank.subjects) {
    const qs = bank.questions.filter((q) => q.subject_id === s.id);
    let seen = 0;
    let mastered = 0;
    let due = 0;
    let probSum = 0;

    for (const q of qs) {
      const c = progress.cards[q.id];
      if (c && c.totalAttempts > 0) seen += 1;
      if (isCardMastered(c)) mastered += 1;
      if (isCardDue(c, now)) due += 1;
      probSum += estimateQuestionProb(c);
    }

    const avgP = qs.length > 0 ? probSum / qs.length : 1 / 3;
    const passProb = binomialAtLeast(8, 6, avgP);
    overallPassProb *= passProb;
    totalMastered += mastered;
    totalSeen += seen;
    totalDue += due;

    subjects.push({
      id: s.id,
      slug: s.slug,
      name: s.name,
      total: qs.length,
      seen,
      mastered,
      due,
      expectedAccuracy: Math.round(avgP * 100),
      estimatedPassProb: Math.round(passProb * 100),
    });
  }

  return {
    totalQuestions: bank.questions.length,
    totalSeen,
    totalMastered,
    totalDue,
    overallEstimatedPassProb: Math.round(overallPassProb * 100),
    subjects,
  };
}

export function computeStreak(studyDaysMap, now = new Date()) {
  const days = Object.keys(studyDaysMap || {}).filter((k) => (studyDaysMap[k] || 0) > 0).sort();
  if (days.length === 0) return { current: 0, longest: 0, studiedToday: false, todayCount: 0 };

  const todayKey = warsawDateKey(now);
  const yesterdayKey = addDaysToDateKey(todayKey, -1);
  const daySet = new Set(days);
  const studiedToday = daySet.has(todayKey);
  const todayCount = studyDaysMap[todayKey] || 0;

  let current = 0;
  let cursor = studiedToday ? todayKey : daySet.has(yesterdayKey) ? yesterdayKey : null;
  while (cursor && daySet.has(cursor)) {
    current += 1;
    cursor = addDaysToDateKey(cursor, -1);
  }

  let longest = 0;
  let run = 0;
  let prev = null;
  for (const d of days) {
    if (prev && daysBetweenDateKeys(prev, d) === 1) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longest) longest = run;
    prev = d;
  }

  return { current, longest, studiedToday, todayCount };
}

export function computeBadges(bank, progress, readiness, streak) {
  const topicBadges = bank.topics.map((t) => {
    const qs = bank.questions.filter((q) => q.topic === t.slug);
    const mastered = qs.filter((q) => isCardMastered(progress.cards[q.id])).length;
    const pct = qs.length > 0 ? Math.round((mastered / qs.length) * 100) : 0;
    return {
      id: `topic_${t.slug}`,
      kind: "topic",
      subject_id: t.subject_id,
      slug: t.slug,
      title: t.name,
      description: `Opanuj min. 80% pytań w temacie (${mastered}/${qs.length})`,
      earned: qs.length > 0 && mastered / qs.length >= 0.8,
      progress: pct,
      mastered,
      total: qs.length,
    };
  });

  const totalAnswers = Object.values(progress.cards || {}).reduce((acc, c) => acc + (c.totalAttempts || 0), 0);
  const hasPassedExam = (progress.exams || []).some((e) => e.passed);
  const allSubjectsReady = readiness.subjects.every((s) => s.estimatedPassProb >= 85);

  const milestoneBadges = [
    {
      id: "first_10",
      kind: "milestone",
      title: "Pierwsze wywołanie",
      description: "Odpowiedz na co najmniej 10 pytań",
      earned: totalAnswers >= 10,
      progress: Math.min(100, Math.round((totalAnswers / 10) * 100)),
    },
    {
      id: "streak_7",
      kind: "milestone",
      title: "Tydzień w eterze",
      description: "Utrzymaj serię 7 dni nauki z rzędu",
      earned: streak.longest >= 7,
      progress: Math.min(100, Math.round((streak.longest / 7) * 100)),
    },
    {
      id: "mastered_100",
      kind: "milestone",
      title: "Setka opanowanych",
      description: "Opanuj 100 pytań z bazy UKE",
      earned: readiness.totalMastered >= 100,
      progress: Math.min(100, Math.round((readiness.totalMastered / 100) * 100)),
    },
    {
      id: "exam_passed",
      kind: "milestone",
      title: "Próbny egzamin zdany",
      description: "Zdaj pełny próbny egzamin UKE (min. 6/8 z każdego przedmiotu)",
      earned: hasPassedExam,
      progress: hasPassedExam ? 100 : 0,
    },
    {
      id: "ready_cat1",
      kind: "milestone",
      title: "Gotowy na kategorię 1",
      description: "Osiągnij szacowaną szansę ≥ 85% w każdym z 4 przedmiotów",
      earned: allSubjectsReady,
      progress: Math.round(readiness.subjects.reduce((a, s) => a + Math.min(85, s.estimatedPassProb), 0) / (4 * 85) * 100),
    },
  ];

  return { milestones: milestoneBadges, topics: topicBadges };
}

export function scoreMockExam(bank, answersBySubject, durationsBySubject = {}) {
  const qMap = new Map(bank.questions.map((q) => [q.id, q]));
  const subjectResults = [];
  const wrongQuestionIds = [];

  for (const s of bank.subjects) {
    const items = answersBySubject[String(s.id)] || answersBySubject[s.id] || [];
    let correct = 0;
    const details = items.map((item) => {
      const q = qMap.get(item.questionId);
      const isCorrect = Boolean(q && item.selected && item.selected === q.correct);
      if (isCorrect) correct += 1;
      else if (q) wrongQuestionIds.push(q.id);
      return {
        questionId: item.questionId,
        selected: item.selected || null,
        correct: q ? q.correct : null,
        isCorrect,
      };
    });
    const passed = correct >= 6;
    subjectResults.push({
      subjectId: s.id,
      subjectName: s.name,
      total: items.length,
      correct,
      passed,
      durationSec: durationsBySubject[String(s.id)] || durationsBySubject[s.id] || 0,
      details,
    });
  }

  const passed = subjectResults.length === 4 && subjectResults.every((r) => r.passed);
  const totalCorrect = subjectResults.reduce((a, r) => a + r.correct, 0);
  const totalQuestions = subjectResults.reduce((a, r) => a + r.total, 0);

  return {
    passed,
    totalCorrect,
    totalQuestions,
    subjectResults,
    wrongQuestionIds,
  };
}
