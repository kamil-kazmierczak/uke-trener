import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ProgressStore, validateProgressPayload } from "./lib/store.js";
import {
  buildDailySession,
  computeBadges,
  computeDailyTarget,
  computeReadiness,
  computeStreak,
  reviewCard,
  scoreMockExam,
  warsawDateKey,
} from "./lib/engine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const BANK_PATH = path.join(__dirname, "data", "questions_bank.json");
const PUBLIC_DIR = path.join(__dirname, "public");
const PROGRESS_PATH = path.join(DATA_DIR, "progress.json");

const bank = JSON.parse(fs.readFileSync(BANK_PATH, "utf8"));
const questionMap = new Map(bank.questions.map((q) => [q.id, q]));
const store = new ProgressStore(PROGRESS_PATH);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

function sendJson(res, status, obj, extraHeaders = {}) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    ...extraHeaders,
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 5 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error("Zbyt duży rozmiar żądania."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new Error("Nieprawidłowy JSON w treści żądania."));
      }
    });
    req.on("error", reject);
  });
}

function serveStatic(req, res, pathname) {
  const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const full = path.resolve(PUBLIC_DIR, rel);
  if (!full.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  if (!fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }
  const ext = path.extname(full).toLowerCase();
  const buf = fs.readFileSync(full);
  res.writeHead(200, {
    "Content-Type": MIME[ext] || "application/octet-stream",
    "Content-Length": buf.length,
    "Cache-Control": ext === ".png" ? "public, max-age=604800" : "no-cache",
  });
  res.end(req.method === "HEAD" ? undefined : buf);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    const pathname = url.pathname;
    const method = req.method;

    if (method === "GET" && pathname === "/api/health") {
      return sendJson(res, 200, { ok: true, questions: bank.questions.length });
    }
    if (method === "GET" && pathname === "/api/bank") {
      return sendJson(res, 200, bank);
    }
    if (method === "GET" && pathname === "/api/dashboard") {
      const progress = store.get();
      const now = new Date();
      const readiness = computeReadiness(bank, progress, now);
      const streak = computeStreak(progress.studyDays, now);
      const daily = computeDailyTarget(bank, progress, now);
      const badges = computeBadges(bank, progress, readiness, streak);
      return sendJson(res, 200, {
        readiness,
        streak,
        daily,
        badges,
        settings: progress.settings,
        flaggedCount: Object.values(progress.flags).filter(Boolean).length,
        notesCount: Object.values(progress.notes).filter((n) => n && n.trim()).length,
        examsCount: progress.exams.length,
        recentExams: progress.exams.slice(0, 10),
      });
    }
    if (method === "GET" && pathname === "/api/progress") {
      return sendJson(res, 200, store.get());
    }
    if (method === "GET" && pathname === "/api/export") {
      const payload = {
        exportedAt: new Date().toISOString(),
        app: "uke-egzamin-kat1",
        ...store.get(),
      };
      const dateKey = warsawDateKey(new Date());
      const body = JSON.stringify(payload, null, 2);
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="uke-egzamin-postep-${dateKey}.json"`,
        "Content-Length": Buffer.byteLength(body),
      });
      return res.end(body);
    }

    if (method === "POST" && pathname === "/api/session/daily") {
      const body = await readJsonBody(req);
      const count = body?.count ? Number(body.count) : null;
      return sendJson(res, 200, buildDailySession(bank, store.get(), new Date(), count));
    }

    if (method === "POST" && pathname === "/api/review") {
      const { questionId, selected } = await readJsonBody(req);
      const q = questionMap.get(questionId);
      if (!q) return sendJson(res, 404, { error: "Nie znaleziono pytania." });
      if (!["A", "B", "C"].includes(selected)) return sendJson(res, 400, { error: "Nieprawidłowa odpowiedź." });

      const progress = store.get();
      const now = new Date();
      const isCorrect = selected === q.correct;
      progress.cards[q.id] = reviewCard(progress.cards[q.id], isCorrect, now, progress.settings?.examDate);
      const dayKey = warsawDateKey(now);
      progress.studyDays[dayKey] = (progress.studyDays[dayKey] || 0) + 1;
      store.save(progress);

      return sendJson(res, 200, {
        questionId: q.id,
        isCorrect,
        correct: q.correct,
        correctText: q.options[q.correct],
        explanation: q.explanation,
        card: progress.cards[q.id],
        streak: computeStreak(progress.studyDays, now),
      });
    }

    if (method === "POST" && pathname === "/api/flag") {
      const { questionId, flagged } = await readJsonBody(req);
      if (!questionMap.has(questionId)) return sendJson(res, 404, { error: "Nie znaleziono pytania." });
      const progress = store.get();
      if (flagged) progress.flags[questionId] = true;
      else delete progress.flags[questionId];
      store.save(progress);
      return sendJson(res, 200, { questionId, flagged: Boolean(progress.flags[questionId]) });
    }

    if (method === "POST" && pathname === "/api/note") {
      const { questionId, note } = await readJsonBody(req);
      if (!questionMap.has(questionId)) return sendJson(res, 404, { error: "Nie znaleziono pytania." });
      const progress = store.get();
      const clean = typeof note === "string" ? note.trim() : "";
      if (clean) progress.notes[questionId] = clean;
      else delete progress.notes[questionId];
      store.save(progress);
      return sendJson(res, 200, { questionId, note: progress.notes[questionId] || "" });
    }

    if (method === "POST" && pathname === "/api/settings") {
      const { examDate } = await readJsonBody(req);
      if (examDate !== null && examDate !== "" && (typeof examDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(examDate))) {
        return sendJson(res, 400, { error: "Data egzaminu musi mieć format RRRR-MM-DD." });
      }
      const progress = store.get();
      progress.settings.examDate = examDate || null;
      store.save(progress);
      return sendJson(res, 200, {
        settings: progress.settings,
        daily: computeDailyTarget(bank, progress, new Date()),
      });
    }

    if (method === "POST" && pathname === "/api/exam/start") {
      const subjects = bank.subjects.map((s) => {
        const pool = bank.questions.filter((q) => q.subject_id === s.id).map((q) => q.id);
        for (let i = pool.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [pool[i], pool[j]] = [pool[j], pool[i]];
        }
        return {
          subjectId: s.id,
          subjectName: s.name,
          timeLimitSec: 8 * 60,
          passThreshold: 6,
          questionIds: pool.slice(0, 8),
        };
      });
      return sendJson(res, 200, { startedAt: new Date().toISOString(), subjects });
    }

    if (method === "POST" && pathname === "/api/exam/submit") {
      const { answersBySubject, durationsBySubject, startedAt } = await readJsonBody(req);
      if (!answersBySubject || typeof answersBySubject !== "object") {
        return sendJson(res, 400, { error: "Brak odpowiedzi egzaminacyjnych." });
      }
      const result = scoreMockExam(bank, answersBySubject, durationsBySubject || {});
      const now = new Date();
      const progress = store.get();
      const dayKey = warsawDateKey(now);
      for (const sr of result.subjectResults) {
        for (const d of sr.details) {
          if (d.selected && questionMap.has(d.questionId)) {
            progress.cards[d.questionId] = reviewCard(progress.cards[d.questionId], d.isCorrect, now, progress.settings?.examDate);
            progress.studyDays[dayKey] = (progress.studyDays[dayKey] || 0) + 1;
          }
        }
      }
      const record = {
        id: `exam_${Date.now()}`,
        startedAt: startedAt || now.toISOString(),
        finishedAt: now.toISOString(),
        ...result,
      };
      progress.exams.unshift(record);
      if (progress.exams.length > 100) progress.exams.length = 100;
      store.save(progress);
      return sendJson(res, 200, record);
    }

    if (method === "POST" && pathname === "/api/import") {
      const body = await readJsonBody(req);
      const clean = validateProgressPayload(body);
      store.save(clean);
      return sendJson(res, 200, {
        ok: true,
        cardsCount: Object.keys(clean.cards).length,
        examsCount: clean.exams.length,
        flagsCount: Object.keys(clean.flags).length,
        notesCount: Object.keys(clean.notes).length,
      });
    }

    if (method === "POST" && pathname === "/api/reset") {
      store.reset();
      return sendJson(res, 200, { ok: true });
    }

    if (method === "GET" || method === "HEAD") {
      return serveStatic(req, res, pathname);
    }

    res.writeHead(404);
    res.end("Not found");
  } catch (err) {
    sendJson(res, 400, { error: err.message || "Błąd serwera" });
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`UKE Egzamin Trainer running on http://0.0.0.0:${PORT} (data: ${PROGRESS_PATH})`);
});
