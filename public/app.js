const state = {
  bank: null,
  qMap: new Map(),
  topicMap: new Map(),
  subjectMap: new Map(),
  dashboard: null,
  progress: null,
  view: "dashboard",
  // Study session state
  study: null,
  // Mock exam state
  exam: null,
  examResult: null,
  // Bank browser filters
  bankFilter: { query: "", subject: "all", topic: "all", status: "all", onlyImages: false, page: 1, expanded: null },
  // Keyboard chord
  gChord: false,
  gTimer: null,
};

const root = document.getElementById("app-root");
const shortcutBar = document.getElementById("shortcut-bar");

function esc(s) {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

function formatDateTimePL(iso) {
  if (!iso) return "";
  return new Intl.DateTimeFormat("pl-PL", {
    timeZone: "Europe/Warsaw",
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(iso));
}

function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add("hidden"), 2600);
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...opts,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Błąd serwera");
  return data;
}

async function refreshState() {
  const [dashboard, progress] = await Promise.all([api("/api/dashboard"), api("/api/progress")]);
  state.dashboard = dashboard;
  state.progress = progress;
  updateSidebarStreak();
}

function updateSidebarStreak() {
  const s = state.dashboard?.streak;
  if (!s) return;
  const el = document.getElementById("sidebar-streak-text");
  const dayWord = s.current === 1 ? "dzień" : "dni";
  el.textContent = `Seria: ${s.current} ${dayWord} · dziś: ${s.todayCount}`;
}

function setView(view) {
  if (state.exam && !state.exam.finished && view !== "exam") {
    if (!confirm("Trwa próbny egzamin UKE. Czy na pewno chcesz przerwać i zmienić zakładkę?")) return;
    stopExamTimer();
    state.exam = null;
  }
  state.view = view;
  document.querySelectorAll(".nav-item").forEach((b) => {
    b.classList.toggle("active", b.dataset.view === view);
  });
  render();
}

function updateShortcutBar() {
  const items = [];
  if (state.view === "daily" && state.study && !state.study.done) {
    items.push("<span><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> odpowiedź</span>");
    items.push("<span><kbd>Enter</kbd> następne</span>");
    items.push("<span><kbd>F</kbd> trudne</span>");
    items.push("<span><kbd>N</kbd> notatka</span>");
  } else if (state.view === "exam" && state.exam && !state.exam.finished) {
    items.push("<span><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> zaznacz odpowiedź</span>");
    items.push("<span><kbd>←</kbd><kbd>→</kbd> zmień pytanie</span>");
    items.push("<span><kbd>Enter</kbd> dalej</span>");
  } else {
    items.push("<span><kbd>G</kbd> + <kbd>1</kbd>–<kbd>6</kbd> nawigacja</span>");
    items.push("<span><kbd>?</kbd> skróty Mac</span>");
  }
  shortcutBar.innerHTML = items.join("");
}

// ==================== DASHBOARD ====================
function renderDashboard() {
  const d = state.dashboard;
  const r = d.readiness;
  const s = d.streak;
  const earnedTopicBadges = d.badges.topics.filter((b) => b.earned).length;
  const earnedMilestones = d.badges.milestones.filter((b) => b.earned).length;

  root.innerHTML = `
    <div class="stack">
      <div class="card hero-card">
        <div class="row-between" style="margin-bottom:14px;">
          <div>
            <h1 style="color:#fff;">Gotowość do egzaminu UKE (kat. 1)</h1>
            <p class="subtitle" style="margin:0;">Oficjalna baza 521 pytań · 4 przedmioty · próg zdania 6/8 w każdym</p>
          </div>
          <div class="row">
            <label style="font-size:12.5px;color:#cbd5e1;" for="exam-date-input">Data egzaminu:</label>
            <input type="date" id="exam-date-input" class="date-input" value="${esc(d.settings.examDate || "")}" />
            ${d.settings.examDate ? '<button class="btn btn-sm btn-ghost" id="clear-date-btn" style="background:rgba(255,255,255,0.12);color:#fff;border-color:rgba(255,255,255,0.2);">Wyczyść</button>' : ""}
          </div>
        </div>

        <div class="hero-metrics">
          <div class="hero-metric">
            <div class="hero-metric-val">${r.overallEstimatedPassProb}%</div>
            <div class="hero-metric-lbl">Szacowana szansa zdania całości (szacunek)</div>
          </div>
          <div class="hero-metric">
            <div class="hero-metric-val">${r.totalMastered} / ${r.totalQuestions}</div>
            <div class="hero-metric-lbl">Opanowanych pytań · przerobiono ${r.totalSeen}</div>
          </div>
          <div class="hero-metric">
            <div class="hero-metric-val">${d.daily.targetCount} pytań</div>
            <div class="hero-metric-lbl">Zalecana porcja dzienna (${esc(d.daily.reason)})</div>
          </div>
          <div class="hero-metric">
            <div class="hero-metric-val">${s.current} ${s.current === 1 ? "dzień" : "dni"}</div>
            <div class="hero-metric-lbl">Seria nauki (czas polski) · rekord: ${s.longest}</div>
          </div>
        </div>

        <div class="row">
          <button class="btn btn-primary" id="hero-start-daily" style="background:#14b8a6;color:#042f2e;">
            Rozpocznij codzienną sesję (${d.daily.targetCount} pytań)
          </button>
          <button class="btn btn-ghost" id="hero-start-exam" style="background:rgba(255,255,255,0.12);color:#fff;border-color:rgba(255,255,255,0.25);">
            Próbny egzamin UKE (4 × 8 pytań)
          </button>
          ${d.flaggedCount > 0 ? `<button class="btn btn-ghost" id="hero-start-flagged" style="background:rgba(251,191,36,0.18);color:#fef3c7;border-color:rgba(251,191,36,0.35);">Ćwicz trudne (${d.flaggedCount})</button>` : ""}
        </div>
      </div>

      <div>
        <h2>Postęp i szacowana szansa zdania według przedmiotów</h2>
        <div class="grid-2">
          ${r.subjects.map((sub) => {
            const pct = Math.round((sub.mastered / sub.total) * 100);
            const probClass = sub.estimatedPassProb >= 80 ? "pill-green" : sub.estimatedPassProb >= 50 ? "pill-amber" : "pill-red";
            return `
              <div class="card">
                <div class="row-between" style="margin-bottom:8px;">
                  <h3 style="margin:0;">${sub.id}. ${esc(sub.name)}</h3>
                  <span class="pill ${probClass}">Szac. zdania: ${sub.estimatedPassProb}%</span>
                </div>
                <div class="bar" style="margin-bottom:10px;">
                  <div class="bar-fill ${pct >= 80 ? "green" : ""}" style="width:${pct}%"></div>
                </div>
                <div class="row-between muted" style="font-size:13px;">
                  <span>Opanowane: <strong>${sub.mastered}/${sub.total}</strong> (${pct}%) · do powtórki: <strong>${sub.due}</strong></span>
                  <button class="btn btn-sm btn-ghost" data-practice-subject="${sub.id}">Poćwicz</button>
                </div>
              </div>
            `;
          }).join("")}
        </div>
      </div>

      <div class="card">
        <div class="row-between" style="margin-bottom:12px;">
          <h2 style="margin:0;">Odznaki i opanowane tematy</h2>
          <span class="pill pill-teal">Zdobyte: ${earnedMilestones + earnedTopicBadges} / ${d.badges.milestones.length + d.badges.topics.length}</span>
        </div>
        <div class="badge-grid" style="margin-bottom:14px;">
          ${d.badges.milestones.map((b) => `
            <div class="badge-item ${b.earned ? "earned" : ""}">
              <div class="badge-title">${b.earned ? "★ " : "○ "}${esc(b.title)}</div>
              <div class="badge-desc">${esc(b.description)}</div>
              <div class="bar"><div class="bar-fill ${b.earned ? "green" : ""}" style="width:${b.progress}%"></div></div>
            </div>
          `).join("")}
        </div>
        <details>
          <summary style="cursor:pointer;font-weight:600;font-size:14px;color:var(--primary);">
            Odznaki tematyczne (${earnedTopicBadges} / ${d.badges.topics.length} opanowanych)
          </summary>
          <div class="badge-grid" style="margin-top:12px;">
            ${d.badges.topics.map((b) => `
              <div class="badge-item ${b.earned ? "earned" : ""}">
                <div class="badge-title">${b.earned ? "✓ " : ""}${esc(b.title)}</div>
                <div class="badge-desc">${b.mastered}/${b.total} opanowanych (${b.progress}%)</div>
                <div class="bar"><div class="bar-fill ${b.earned ? "green" : ""}" style="width:${b.progress}%"></div></div>
              </div>
            `).join("")}
          </div>
        </details>
      </div>
    </div>
  `;

  document.getElementById("hero-start-daily").onclick = () => startDailySession();
  document.getElementById("hero-start-exam").onclick = () => {
    setView("exam");
    startMockExam();
  };
  const flaggedBtn = document.getElementById("hero-start-flagged");
  if (flaggedBtn) flaggedBtn.onclick = () => startFlaggedSession();

  document.getElementById("exam-date-input").onchange = async (e) => {
    await api("/api/settings", { method: "POST", body: JSON.stringify({ examDate: e.target.value || null }) });
    await refreshState();
    toast("Zapisano datę egzaminu i przeliczono tempo nauki.");
    render();
  };
  const clearBtn = document.getElementById("clear-date-btn");
  if (clearBtn) {
    clearBtn.onclick = async () => {
      await api("/api/settings", { method: "POST", body: JSON.stringify({ examDate: null }) });
      await refreshState();
      toast("Wyczyszczono datę egzaminu.");
      render();
    };
  }
  root.querySelectorAll("[data-practice-subject]").forEach((btn) => {
    btn.onclick = () => startCustomSession(
      state.bank.questions.filter((q) => q.subject_id === Number(btn.dataset.practiceSubject)).map((q) => q.id),
      `Przedmiot: ${state.subjectMap.get(Number(btn.dataset.practiceSubject)).name}`
    );
  });
}

// ==================== STUDY SESSION ====================
async function startDailySession(count = null) {
  const session = await api("/api/session/daily", {
    method: "POST",
    body: JSON.stringify(count ? { count } : {}),
  });
  openStudyQueue(
    session.questionIds,
    `Codzienna sesja (${session.reviewCount} powtórek, ${session.newCount} nowych)`
  );
}

function startFlaggedSession() {
  const ids = Object.keys(state.progress.flags || {}).filter((id) => state.progress.flags[id]);
  if (ids.length === 0) {
    toast("Nie masz jeszcze pytań oznaczonych jako trudne.");
    return;
  }
  openStudyQueue(shuffle(ids), `Trudne pytania (${ids.length})`);
}

function startCustomSession(questionIds, title, limit = 25) {
  if (!questionIds.length) {
    toast("Brak pytań w wybranym zestawie.");
    return;
  }
  // Prioritize unseen/weak questions
  const sorted = [...questionIds].sort((a, b) => {
    const ca = state.progress.cards[a];
    const cb = state.progress.cards[b];
    const sa = !ca ? 0 : ca.reps;
    const sb = !cb ? 0 : cb.reps;
    return sa - sb || Math.random() - 0.5;
  });
  openStudyQueue(sorted.slice(0, limit), title);
}

function openStudyQueue(ids, title) {
  state.study = {
    title,
    queue: [...ids],
    initialTotal: ids.length,
    index: 0,
    shuffledOpts: null,
    answered: null,
    correctCount: 0,
    wrongIds: [],
    requeued: new Set(),
    noteOpen: false,
    done: false,
  };
  prepareCurrentStudyQuestion();
  state.view = "daily";
  document.querySelectorAll(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.view === "daily"));
  render();
}

function prepareCurrentStudyQuestion() {
  const st = state.study;
  if (!st || st.index >= st.queue.length) {
    if (st) st.done = true;
    return;
  }
  const q = state.qMap.get(st.queue[st.index]);
  st.shuffledOpts = shuffle(["A", "B", "C"]).map((origKey) => ({
    origKey,
    text: q.options[origKey],
  }));
  st.answered = null;
  st.noteOpen = false;
}

async function answerStudyOption(optIdx) {
  const st = state.study;
  if (!st || st.done || st.answered) return;
  const opt = st.shuffledOpts[optIdx];
  if (!opt) return;
  const qid = st.queue[st.index];
  const res = await api("/api/review", {
    method: "POST",
    body: JSON.stringify({ questionId: qid, selected: opt.origKey }),
  });
  st.answered = {
    selectedOrig: opt.origKey,
    isCorrect: res.isCorrect,
    correctOrig: res.correct,
    explanation: res.explanation,
  };
  if (res.isCorrect) {
    st.correctCount += 1;
  } else {
    if (!st.wrongIds.includes(qid)) st.wrongIds.push(qid);
    // Re-queue mistake once later in this session so it returns sooner
    if (!st.requeued.has(qid)) {
      st.requeued.add(qid);
      const insertAt = Math.min(st.queue.length, st.index + 4);
      st.queue.splice(insertAt, 0, qid);
    }
  }
  await refreshState();
  render();
}

function nextStudyQuestion() {
  const st = state.study;
  if (!st || !st.answered) return;
  st.index += 1;
  prepareCurrentStudyQuestion();
  render();
}

async function toggleFlag(qid) {
  const next = !Boolean(state.progress.flags[qid]);
  await api("/api/flag", { method: "POST", body: JSON.stringify({ questionId: qid, flagged: next }) });
  await refreshState();
  toast(next ? "Oznaczono jako trudne." : "Usunięto oznaczenie trudnego pytania.");
  render();
}

async function saveNote(qid, text) {
  await api("/api/note", { method: "POST", body: JSON.stringify({ questionId: qid, note: text }) });
  await refreshState();
  toast(text.trim() ? "Zapisano notatkę." : "Usunięto notatkę.");
  if (state.study) state.study.noteOpen = false;
  render();
}

function renderDaily() {
  if (!state.study) {
    const d = state.dashboard;
    root.innerHTML = `
      <div class="card q-card">
        <h1>Codzienna sesja powtórkowa</h1>
        <p class="subtitle">
          Algorytm powtórek rozłożonych w czasie dobiera mieszankę zaległych powtórek i nowych pytań.
          Błędy wracają jeszcze w tej samej sesji i szybciej trafiają do powtórki.
        </p>
        <div class="grid-3" style="margin-bottom:20px;">
          <div class="card" style="background:var(--surface-alt);box-shadow:none;">
            <div class="mono" style="font-size:22px;font-weight:700;">${d.daily.targetCount}</div>
            <div class="muted">Zalecana liczba pytań</div>
          </div>
          <div class="card" style="background:var(--surface-alt);box-shadow:none;">
            <div class="mono" style="font-size:22px;font-weight:700;">${d.readiness.totalDue}</div>
            <div class="muted">Czekające powtórki</div>
          </div>
          <div class="card" style="background:var(--surface-alt);box-shadow:none;">
            <div class="mono" style="font-size:22px;font-weight:700;">${d.readiness.totalQuestions - d.readiness.totalSeen}</div>
            <div class="muted">Nowe pytania w bazie</div>
          </div>
        </div>
        <div class="row">
          <button class="btn btn-primary" id="btn-start-default">Rozpocznij sesję (${d.daily.targetCount} pytań)</button>
          <button class="btn btn-ghost" id="btn-start-short">Krótka (10 pytań)</button>
          <button class="btn btn-ghost" id="btn-start-long">Dłuższa (30 pytań)</button>
        </div>
      </div>
    `;
    document.getElementById("btn-start-default").onclick = () => startDailySession();
    document.getElementById("btn-start-short").onclick = () => startDailySession(10);
    document.getElementById("btn-start-long").onclick = () => startDailySession(30);
    return;
  }

  const st = state.study;
  if (st.done) {
    const pct = Math.round((st.correctCount / st.queue.length) * 100);
    root.innerHTML = `
      <div class="card q-card">
        <span class="pill pill-green" style="margin-bottom:10px;">Sesja ukończona</span>
        <h1>Świetna robota!</h1>
        <p class="subtitle">${esc(st.title)}</p>
        <div class="grid-3" style="margin-bottom:20px;">
          <div class="card" style="background:var(--surface-alt);box-shadow:none;">
            <div class="mono" style="font-size:24px;font-weight:700;">${st.correctCount} / ${st.queue.length}</div>
            <div class="muted">Poprawne odpowiedzi (${pct}%)</div>
          </div>
          <div class="card" style="background:var(--surface-alt);box-shadow:none;">
            <div class="mono" style="font-size:24px;font-weight:700;">${st.wrongIds.length}</div>
            <div class="muted">Pytania z błędem</div>
          </div>
          <div class="card" style="background:var(--surface-alt);box-shadow:none;">
            <div class="mono" style="font-size:24px;font-weight:700;">${state.dashboard.streak.current} dni</div>
            <div class="muted">Aktualna seria nauki</div>
          </div>
        </div>
        <div class="row">
          <button class="btn btn-primary" id="btn-another-daily">Kolejna sesja</button>
          ${st.wrongIds.length > 0 ? `<button class="btn btn-secondary" id="btn-retry-wrong">Poćwicz błędy (${st.wrongIds.length})</button>` : ""}
          <button class="btn btn-ghost" id="btn-back-dash">Wróć na pulpit</button>
        </div>
      </div>
    `;
    document.getElementById("btn-another-daily").onclick = () => startDailySession();
    const rw = document.getElementById("btn-retry-wrong");
    if (rw) rw.onclick = () => openStudyQueue(shuffle(st.wrongIds), `Powtórka błędów (${st.wrongIds.length})`);
    document.getElementById("btn-back-dash").onclick = () => {
      state.study = null;
      setView("dashboard");
    };
    return;
  }

  const q = state.qMap.get(st.queue[st.index]);
  const subj = state.subjectMap.get(q.subject_id);
  const topic = state.topicMap.get(q.topic);
  const isFlagged = Boolean(state.progress.flags[q.id]);
  const note = state.progress.notes[q.id] || "";
  const pct = Math.round(((st.index + (st.answered ? 1 : 0)) / st.queue.length) * 100);

  root.innerHTML = `
    <div class="q-card stack">
      <div class="row-between">
        <div>
          <div style="font-weight:600;font-size:14px;">${esc(st.title)}</div>
          <div class="muted" style="font-size:12.5px;">Pytanie ${st.index + 1} z ${st.queue.length}</div>
        </div>
        <button class="btn btn-sm btn-ghost" id="btn-end-session">Zakończ sesję</button>
      </div>
      <div class="bar"><div class="bar-fill" style="width:${pct}%"></div></div>

      <div class="card">
        <div class="q-meta">
          <div class="row" style="gap:6px;">
            <span class="pill pill-teal">${esc(subj.name)}</span>
            <span class="pill">${esc(topic?.name || q.topic)}</span>
            <span class="pill mono">S${q.subject_id} #${q.number}</span>
          </div>
          <div class="row" style="gap:6px;">
            <button class="btn btn-sm ${isFlagged ? "pill-amber" : "btn-ghost"}" id="btn-flag">
              ${isFlagged ? "★ Trudne" : "☆ Oznacz trudne"} <kbd>F</kbd>
            </button>
            <button class="btn btn-sm btn-ghost" id="btn-note">
              ${note ? "✎ Notatka" : "+ Notatka"} <kbd>N</kbd>
            </button>
          </div>
        </div>

        <p class="q-text">${esc(q.question)}</p>

        ${q.images.map((im) => `
          <div class="q-figure">
            <img src="/images/${esc(im.file)}" alt="Rysunek do pytania" data-zoom="/images/${esc(im.file)}" />
            <div class="q-figure-cap">Rysunek z oficjalnej bazy UKE · kliknij, aby powiększyć</div>
          </div>
        `).join("")}

        <div class="options-list">
          ${st.shuffledOpts.map((opt, idx) => {
            let cls = "opt-btn";
            if (st.answered) {
              if (opt.origKey === st.answered.correctOrig) cls += " correct";
              else if (opt.origKey === st.answered.selectedOrig) cls += " wrong";
            }
            return `
              <button class="${cls}" data-opt="${idx}" ${st.answered ? "disabled" : ""}>
                <span class="opt-key">${idx + 1}</span>
                <span>${esc(opt.text)}</span>
              </button>
            `;
          }).join("")}
        </div>

        ${st.answered ? `
          <div class="feedback-box">
            <div class="feedback-official ${st.answered.isCorrect ? "ok" : "bad"}">
              <span>${st.answered.isCorrect ? "✓ Poprawna odpowiedź" : "✕ Błędna odpowiedź — wróci jeszcze w tej sesji"}</span>
              <span class="pill" style="background:rgba(255,255,255,0.75);">Oficjalny klucz UKE</span>
            </div>
            <div class="feedback-unofficial">
              <div class="unofficial-tag">Nieoficjalne wyjaśnienie (opracowanie własne)</div>
              <div>${esc(st.answered.explanation)}</div>
            </div>
          </div>
          <div class="row-between" style="margin-top:16px;">
            <span class="muted">Naciśnij <kbd>Enter</kbd>, aby przejść dalej</span>
            <button class="btn btn-primary" id="btn-next-q">
              ${st.index + 1 < st.queue.length ? "Następne pytanie →" : "Podsumowanie sesji →"}
            </button>
          </div>
        ` : ""}

        ${(st.noteOpen || note) ? `
          <div class="note-box">
            <div class="row-between" style="margin-bottom:6px;">
              <strong style="font-size:13px;">Twoja notatka do pytania</strong>
              ${!st.noteOpen ? '<button class="btn btn-sm btn-ghost" id="btn-edit-note">Edytuj</button>' : ""}
            </div>
            ${st.noteOpen ? `
              <textarea id="study-note-input" placeholder="Wpisz własną mnemotechnikę lub uwagę…">${esc(note)}</textarea>
              <div class="row" style="margin-top:8px;">
                <button class="btn btn-sm btn-primary" id="btn-save-note">Zapisz notatkę</button>
                <button class="btn btn-sm btn-ghost" id="btn-cancel-note">Anuluj</button>
              </div>
            ` : `<div style="font-size:13.5px;white-space:pre-wrap;">${esc(note)}</div>`}
          </div>
        ` : ""}
      </div>
    </div>
  `;

  document.getElementById("btn-end-session").onclick = () => {
    state.study = null;
    render();
  };
  document.getElementById("btn-flag").onclick = () => toggleFlag(q.id);
  document.getElementById("btn-note").onclick = () => {
    st.noteOpen = !st.noteOpen;
    render();
    if (st.noteOpen) document.getElementById("study-note-input")?.focus();
  };
  root.querySelectorAll("[data-opt]").forEach((btn) => {
    btn.onclick = () => answerStudyOption(Number(btn.dataset.opt));
  });
  const nextBtn = document.getElementById("btn-next-q");
  if (nextBtn) nextBtn.onclick = () => nextStudyQuestion();
  const editNoteBtn = document.getElementById("btn-edit-note");
  if (editNoteBtn) {
    editNoteBtn.onclick = () => {
      st.noteOpen = true;
      render();
      document.getElementById("study-note-input")?.focus();
    };
  }
  const saveNoteBtn = document.getElementById("btn-save-note");
  if (saveNoteBtn) {
    saveNoteBtn.onclick = () => saveNote(q.id, document.getElementById("study-note-input").value);
  }
  const cancelNoteBtn = document.getElementById("btn-cancel-note");
  if (cancelNoteBtn) {
    cancelNoteBtn.onclick = () => {
      st.noteOpen = false;
      render();
    };
  }
  bindZoomImages();
}

// ==================== MOCK EXAM ====================
let examInterval = null;

function stopExamTimer() {
  if (examInterval) {
    clearInterval(examInterval);
    examInterval = null;
  }
}

async function startMockExam() {
  stopExamTimer();
  const payload = await api("/api/exam/start", { method: "POST" });
  const subjects = payload.subjects.map((sub) => ({
    ...sub,
    questions: sub.questionIds.map((qid) => {
      const q = state.qMap.get(qid);
      return {
        questionId: qid,
        shuffledOpts: shuffle(["A", "B", "C"]).map((origKey) => ({
          origKey,
          text: q.options[origKey],
        })),
        selected: null,
      };
    }),
    remainingSec: sub.timeLimitSec,
    durationSec: 0,
  }));

  state.exam = {
    startedAt: payload.startedAt,
    subjects,
    subjectIdx: 0,
    qIdx: 0,
    finished: false,
  };
  state.examResult = null;
  startExamTimer();
  render();
}

function startExamTimer() {
  stopExamTimer();
  examInterval = setInterval(() => {
    const ex = state.exam;
    if (!ex || ex.finished) {
      stopExamTimer();
      return;
    }
    const sub = ex.subjects[ex.subjectIdx];
    sub.remainingSec -= 1;
    sub.durationSec += 1;
    const timerEl = document.getElementById("exam-timer-val");
    if (timerEl) {
      timerEl.textContent = formatTime(sub.remainingSec);
      timerEl.className = "exam-timer" + (sub.remainingSec <= 60 ? " danger" : sub.remainingSec <= 120 ? " warn" : "");
    }
    if (sub.remainingSec <= 0) {
      advanceExamSubject(true);
    }
  }, 1000);
}

async function advanceExamSubject(timedOut = false) {
  const ex = state.exam;
  if (!ex || ex.finished) return;
  if (timedOut) {
    toast(`Czas na przedmiot „${ex.subjects[ex.subjectIdx].subjectName}” minął.`);
  }
  if (ex.subjectIdx < ex.subjects.length - 1) {
    ex.subjectIdx += 1;
    ex.qIdx = 0;
    render();
  } else {
    stopExamTimer();
    ex.finished = true;
    const answersBySubject = {};
    const durationsBySubject = {};
    for (const sub of ex.subjects) {
      answersBySubject[sub.subjectId] = sub.questions.map((item) => ({
        questionId: item.questionId,
        selected: item.selected,
      }));
      durationsBySubject[sub.subjectId] = sub.durationSec;
    }
    const record = await api("/api/exam/submit", {
      method: "POST",
      body: JSON.stringify({
        startedAt: ex.startedAt,
        answersBySubject,
        durationsBySubject,
      }),
    });
    state.examResult = record;
    state.exam = null;
    await refreshState();
    render();
  }
}

function renderExam() {
  // Active exam
  if (state.exam && !state.exam.finished) {
    const ex = state.exam;
    const sub = ex.subjects[ex.subjectIdx];
    const item = sub.questions[ex.qIdx];
    const q = state.qMap.get(item.questionId);
    const answeredCount = sub.questions.filter((x) => x.selected).length;

    root.innerHTML = `
      <div class="q-card">
        <div class="exam-header">
          <div>
            <div style="font-size:12px;color:#94a3b8;text-transform:uppercase;letter-spacing:0.05em;">
              Próbny egzamin UKE · Przedmiot ${ex.subjectIdx + 1} z 4
            </div>
            <div style="font-size:18px;font-weight:700;">${esc(sub.subjectName)}</div>
          </div>
          <div id="exam-timer-val" class="exam-timer ${sub.remainingSec <= 60 ? "danger" : sub.remainingSec <= 120 ? "warn" : ""}">
            ${formatTime(sub.remainingSec)}
          </div>
        </div>

        <div class="row-between" style="margin-bottom:12px;">
          <div class="exam-q-strip" style="margin:0;">
            ${sub.questions.map((x, i) => `
              <button class="exam-q-dot ${i === ex.qIdx ? "current" : x.selected ? "answered" : ""}" data-eq="${i}">
                ${i + 1}
              </button>
            `).join("")}
          </div>
          <span class="muted">Zaznaczono: ${answeredCount} / 8 · brak podpowiedzi w trakcie</span>
        </div>

        <div class="card">
          <div class="q-meta">
            <span class="pill mono">Pytanie ${ex.qIdx + 1} / 8 · UKE S${q.subject_id} #${q.number}</span>
            <span class="muted">Próg zdania przedmiotu: 6 / 8</span>
          </div>
          <p class="q-text">${esc(q.question)}</p>
          ${q.images.map((im) => `
            <div class="q-figure">
              <img src="/images/${esc(im.file)}" alt="Rysunek do pytania" data-zoom="/images/${esc(im.file)}" />
            </div>
          `).join("")}
          <div class="options-list">
            ${item.shuffledOpts.map((opt, idx) => `
              <button class="opt-btn ${item.selected === opt.origKey ? "selected" : ""}" data-eopt="${idx}">
                <span class="opt-key">${idx + 1}</span>
                <span>${esc(opt.text)}</span>
              </button>
            `).join("")}
          </div>

          <div class="row-between" style="margin-top:20px;">
            <button class="btn btn-ghost" id="btn-exam-prev" ${ex.qIdx === 0 ? "disabled" : ""}>← Poprzednie</button>
            <div class="row">
              ${ex.qIdx < 7 ? `
                <button class="btn btn-primary" id="btn-exam-next">Następne pytanie →</button>
              ` : `
                <button class="btn btn-primary" id="btn-exam-finish-sub">
                  ${ex.subjectIdx < 3 ? "Zakończ przedmiot i przejdź dalej →" : "Zakończ egzamin i sprawdź wynik"}
                </button>
              `}
            </div>
          </div>
        </div>
      </div>
    `;

    root.querySelectorAll("[data-eq]").forEach((b) => {
      b.onclick = () => {
        ex.qIdx = Number(b.dataset.eq);
        render();
      };
    });
    root.querySelectorAll("[data-eopt]").forEach((b) => {
      b.onclick = () => {
        item.selected = item.shuffledOpts[Number(b.dataset.eopt)].origKey;
        render();
      };
    });
    document.getElementById("btn-exam-prev").onclick = () => {
      if (ex.qIdx > 0) {
        ex.qIdx -= 1;
        render();
      }
    };
    const nextBtn = document.getElementById("btn-exam-next");
    if (nextBtn) {
      nextBtn.onclick = () => {
        ex.qIdx += 1;
        render();
      };
    }
    const finBtn = document.getElementById("btn-exam-finish-sub");
    if (finBtn) {
      finBtn.onclick = () => {
        const unanswered = sub.questions.filter((x) => !x.selected).length;
        if (unanswered > 0 && !confirm(`Masz ${unanswered} pytań bez odpowiedzi w tym przedmiocie. Zakończyć przedmiot?`)) return;
        advanceExamSubject(false);
      };
    }
    bindZoomImages();
    return;
  }

  // Exam results view
  if (state.examResult) {
    const res = state.examResult;
    root.innerHTML = `
      <div class="stack">
        <div class="card" style="border-left:5px solid ${res.passed ? "var(--green)" : "var(--red)"};">
          <div class="row-between">
            <div>
              <span class="pill ${res.passed ? "pill-green" : "pill-red"}" style="margin-bottom:8px;">
                ${res.passed ? "EGZAMIN ZDANY" : "EGZAMIN NIEZDANY"}
              </span>
              <h1>Wynik: ${res.totalCorrect} / ${res.totalQuestions}</h1>
              <p class="subtitle" style="margin:0;">
                ${res.passed
                  ? "Gratulacje! Zdałeś wszystkie 4 przedmioty (min. 6/8 w każdym)."
                  : "Aby zdać egzamin w UKE, trzeba uzyskać co najmniej 6/8 w każdym z 4 przedmiotów."}
              </p>
            </div>
            <div class="row">
              ${res.wrongQuestionIds.length > 0 ? `
                <button class="btn btn-primary" id="btn-practice-exam-mistakes">
                  Poćwicz błędy z egzaminu (${res.wrongQuestionIds.length})
                </button>
              ` : ""}
              <button class="btn btn-ghost" id="btn-new-exam">Nowy egzamin</button>
              <button class="btn btn-ghost" id="btn-exam-history">Historia</button>
            </div>
          </div>
        </div>

        <div class="grid-4">
          ${res.subjectResults.map((sr) => `
            <div class="card">
              <div class="row-between" style="margin-bottom:6px;">
                <span class="pill ${sr.passed ? "pill-green" : "pill-red"}">${sr.passed ? "Zdany" : "Niezdany"}</span>
                <span class="muted mono">${formatTime(sr.durationSec)}</span>
              </div>
              <div class="mono" style="font-size:24px;font-weight:700;">${sr.correct} / ${sr.total}</div>
              <div class="muted" style="font-size:13px;">${esc(sr.subjectName)}</div>
            </div>
          `).join("")}
        </div>

        <div class="card stack">
          <h2 style="margin:0;">Przegląd wszystkich pytań z egzaminu</h2>
          ${res.subjectResults.map((sr) => `
            <details ${!sr.passed ? "open" : ""}>
              <summary style="cursor:pointer;font-weight:600;padding:6px 0;">
                ${esc(sr.subjectName)} — ${sr.correct}/${sr.total} (${sr.passed ? "zdany" : "niezdany"})
              </summary>
              <div class="stack" style="margin-top:10px;">
                ${sr.details.map((d, i) => {
                  const q = state.qMap.get(d.questionId);
                  return `
                    <div class="bank-item" style="border-left:4px solid ${d.isCorrect ? "var(--green)" : "var(--red)"};">
                      <div style="font-weight:600;margin-bottom:6px;">${i + 1}. ${esc(q.question)}</div>
                      ${d.isCorrect
                        ? `<div style="color:#047857;font-size:13.5px;">✓ Twoja odpowiedź (klucz UKE): <strong>${esc(q.options[d.correct])}</strong></div>`
                        : `
                          <div style="color:var(--red);font-size:13.5px;">✕ Twoja odpowiedź: ${d.selected ? esc(q.options[d.selected]) : "<em>brak odpowiedzi</em>"}</div>
                          <div style="color:#047857;font-size:13.5px;">✓ Oficjalny klucz UKE: <strong>${esc(q.options[d.correct])}</strong></div>
                        `}
                      <div class="muted" style="font-size:13px;margin-top:6px;">
                        <strong>Wyjaśnienie (nieoficjalne):</strong> ${esc(q.explanation)}
                      </div>
                    </div>
                  `;
                }).join("")}
              </div>
            </details>
          `).join("")}
        </div>
      </div>
    `;

    const pm = document.getElementById("btn-practice-exam-mistakes");
    if (pm) {
      pm.onclick = () => openStudyQueue(shuffle(res.wrongQuestionIds), `Błędy z próbnego egzaminu (${res.wrongQuestionIds.length})`);
    }
    document.getElementById("btn-new-exam").onclick = () => startMockExam();
    document.getElementById("btn-exam-history").onclick = () => {
      state.examResult = null;
      render();
    };
    return;
  }

  // Exam intro & history
  const exams = state.progress.exams || [];
  root.innerHTML = `
    <div class="stack">
      <div class="card">
        <h1>Próbny egzamin jak w UKE</h1>
        <p class="subtitle">
          Dokładnie jak na egzaminie państwowym na świadectwo klasy A (kategoria 1):
          4 przedmioty po 8 losowych pytań, osobny licznik 8 minut na każdy przedmiot, próg zdania 6/8 z każdego przedmiotu.
          W trakcie egzaminu nie widać poprawności odpowiedzi.
        </p>
        <button class="btn btn-primary" id="btn-launch-exam">Rozpocznij próbny egzamin UKE</button>
      </div>

      <div class="card">
        <h2>Historia próbnych egzaminów (${exams.length})</h2>
        ${exams.length === 0 ? '<p class="muted">Nie masz jeszcze ukończonych próbnych egzaminów.</p>' : `
          <div class="stack" style="gap:10px;">
            ${exams.map((e, idx) => `
              <div class="bank-item row-between">
                <div>
                  <div class="row" style="gap:8px;margin-bottom:4px;">
                    <span class="pill ${e.passed ? "pill-green" : "pill-red"}">${e.passed ? "Zdany" : "Niezdany"}</span>
                    <strong class="mono">${e.totalCorrect} / ${e.totalQuestions}</strong>
                    <span class="muted">${formatDateTimePL(e.finishedAt)}</span>
                  </div>
                  <div class="muted" style="font-size:12.5px;">
                    ${e.subjectResults.map((sr) => `${sr.subjectName}: ${sr.correct}/8`).join(" · ")}
                  </div>
                </div>
                <div class="row">
                  ${e.wrongQuestionIds.length > 0 ? `<button class="btn btn-sm btn-ghost" data-exam-mistakes="${idx}">Poćwicz błędy (${e.wrongQuestionIds.length})</button>` : ""}
                  <button class="btn btn-sm btn-ghost" data-exam-view="${idx}">Szczegóły</button>
                </div>
              </div>
            `).join("")}
          </div>
        `}
      </div>
    </div>
  `;

  document.getElementById("btn-launch-exam").onclick = () => startMockExam();
  root.querySelectorAll("[data-exam-view]").forEach((b) => {
    b.onclick = () => {
      state.examResult = exams[Number(b.dataset.examView)];
      render();
    };
  });
  root.querySelectorAll("[data-exam-mistakes]").forEach((b) => {
    b.onclick = () => {
      const ex = exams[Number(b.dataset.examMistakes)];
      openStudyQueue(shuffle(ex.wrongQuestionIds), `Błędy z egzaminu (${ex.wrongQuestionIds.length})`);
    };
  });
}

// ==================== TOPICS ====================
function renderTopics() {
  const flaggedCount = state.dashboard.flaggedCount;
  const notesCount = state.dashboard.notesCount;
  const topicBadges = new Map(state.dashboard.badges.topics.map((b) => [b.slug, b]));

  root.innerHTML = `
    <div class="stack">
      <div>
        <h1>Nauka tematami</h1>
        <p class="subtitle">Wybierz konkretny dział, aby skupić się na słabszych obszarach lub zdobyć odznakę opanowania tematu (≥ 80%).</p>
      </div>

      <div class="row">
        <button class="btn btn-secondary" id="topic-btn-flagged" ${flaggedCount === 0 ? "disabled" : ""}>
          ★ Ćwicz oznaczone jako trudne (${flaggedCount})
        </button>
        <button class="btn btn-ghost" id="topic-btn-notes" ${notesCount === 0 ? "disabled" : ""}>
          ✎ Ćwicz pytania z notatkami (${notesCount})
        </button>
        <button class="btn btn-ghost" id="topic-btn-figures">
          ◫ Ćwicz pytania z rysunkami (60)
        </button>
      </div>

      ${state.bank.subjects.map((sub) => {
        const topics = state.bank.topics.filter((t) => t.subject_id === sub.id);
        return `
          <div class="card stack" style="gap:12px;">
            <div class="row-between">
              <h2 style="margin:0;">${sub.id}. ${esc(sub.name)}</h2>
              <button class="btn btn-sm btn-ghost" data-subj-all="${sub.id}">Ćwicz cały przedmiot</button>
            </div>
            <div class="grid-2">
              ${topics.map((t) => {
                const tb = topicBadges.get(t.slug);
                return `
                  <div class="bank-item">
                    <div class="row-between" style="margin-bottom:6px;">
                      <strong style="font-size:14px;">${tb.earned ? "★ " : ""}${esc(t.name)}</strong>
                      <span class="pill ${tb.earned ? "pill-green" : ""}">${tb.mastered}/${tb.total}</span>
                    </div>
                    <div class="bar" style="margin-bottom:10px;">
                      <div class="bar-fill ${tb.earned ? "green" : ""}" style="width:${tb.progress}%"></div>
                    </div>
                    <div class="row-between">
                      <span class="muted" style="font-size:12.5px;">Opanowano ${tb.progress}%</span>
                      <button class="btn btn-sm btn-primary" data-topic="${t.slug}">Ćwicz temat</button>
                    </div>
                  </div>
                `;
              }).join("")}
            </div>
          </div>
        `;
      }).join("")}
    </div>
  `;

  document.getElementById("topic-btn-flagged").onclick = () => startFlaggedSession();
  document.getElementById("topic-btn-notes").onclick = () => {
    const ids = Object.keys(state.progress.notes || {}).filter((id) => (state.progress.notes[id] || "").trim());
    openStudyQueue(shuffle(ids), `Pytania z notatkami (${ids.length})`);
  };
  document.getElementById("topic-btn-figures").onclick = () => {
    const ids = state.bank.questions.filter((q) => q.images.length > 0).map((q) => q.id);
    startCustomSession(ids, "Pytania z rysunkami i schematami", 25);
  };
  root.querySelectorAll("[data-topic]").forEach((b) => {
    b.onclick = () => {
      const slug = b.dataset.topic;
      const t = state.topicMap.get(slug);
      const ids = state.bank.questions.filter((q) => q.topic === slug).map((q) => q.id);
      startCustomSession(ids, `Temat: ${t.name}`, ids.length);
    };
  });
  root.querySelectorAll("[data-subj-all]").forEach((b) => {
    b.onclick = () => {
      const sid = Number(b.dataset.subjAll);
      const ids = state.bank.questions.filter((q) => q.subject_id === sid).map((q) => q.id);
      startCustomSession(ids, `Przedmiot: ${state.subjectMap.get(sid).name}`, 25);
    };
  });
}

// ==================== BANK BROWSER ====================
function getCardStatus(qid) {
  const c = state.progress.cards[qid];
  if (!c || c.totalAttempts === 0) return "new";
  if (c.reps >= 2) return "mastered";
  return "learning";
}

function renderBank() {
  const f = state.bankFilter;
  const qLower = f.query.trim().toLowerCase();
  const filtered = state.bank.questions.filter((q) => {
    if (f.subject !== "all" && q.subject_id !== Number(f.subject)) return false;
    if (f.topic !== "all" && q.topic !== f.topic) return false;
    if (f.onlyImages && q.images.length === 0) return false;
    const st = getCardStatus(q.id);
    if (f.status === "new" && st !== "new") return false;
    if (f.status === "learning" && st !== "learning") return false;
    if (f.status === "mastered" && st !== "mastered") return false;
    if (f.status === "flagged" && !state.progress.flags[q.id]) return false;
    if (f.status === "noted" && !(state.progress.notes[q.id] || "").trim()) return false;
    if (qLower) {
      const hay = [
        q.id,
        `#${q.number}`,
        q.question,
        q.options.A,
        q.options.B,
        q.options.C,
        q.explanation,
        state.progress.notes[q.id] || "",
      ].join(" ").toLowerCase();
      if (!hay.includes(qLower)) return false;
    }
    return true;
  });

  const perPage = 25;
  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  if (f.page > totalPages) f.page = totalPages;
  const slice = filtered.slice((f.page - 1) * perPage, f.page * perPage);

  root.innerHTML = `
    <div class="stack">
      <div class="row-between">
        <div>
          <h1>Baza pytań UKE</h1>
          <p class="subtitle" style="margin:0;">Przeglądaj, filtruj, przeszukuj wszystkie 521 pytań wraz z kluczem UKE i wyjaśnieniami.</p>
        </div>
        ${filtered.length > 0 ? `<button class="btn btn-primary" id="btn-practice-filtered">Poćwicz odfiltrowane (${Math.min(30, filtered.length)})</button>` : ""}
      </div>

      <div class="card">
        <div class="filters-bar">
          <input type="search" id="bf-query" class="input" placeholder="Szukaj w treści, odpowiedziach, wyjaśnieniach, notatkach…" value="${esc(f.query)}" />
          <select id="bf-subject" class="select">
            <option value="all">Wszystkie przedmioty</option>
            ${state.bank.subjects.map((s) => `<option value="${s.id}" ${f.subject === String(s.id) ? "selected" : ""}>${s.id}. ${esc(s.name)}</option>`).join("")}
          </select>
          <select id="bf-topic" class="select">
            <option value="all">Wszystkie tematy</option>
            ${state.bank.topics
              .filter((t) => f.subject === "all" || t.subject_id === Number(f.subject))
              .map((t) => `<option value="${t.slug}" ${f.topic === t.slug ? "selected" : ""}>${esc(t.name)}</option>`).join("")}
          </select>
          <select id="bf-status" class="select">
            <option value="all" ${f.status === "all" ? "selected" : ""}>Każdy status</option>
            <option value="new" ${f.status === "new" ? "selected" : ""}>Nowe</option>
            <option value="learning" ${f.status === "learning" ? "selected" : ""}>W nauce</option>
            <option value="mastered" ${f.status === "mastered" ? "selected" : ""}>Opanowane</option>
            <option value="flagged" ${f.status === "flagged" ? "selected" : ""}>Trudne (★)</option>
            <option value="noted" ${f.status === "noted" ? "selected" : ""}>Z notatką</option>
          </select>
          <label class="row" style="gap:6px;font-size:13.5px;white-space:nowrap;cursor:pointer;">
            <input type="checkbox" id="bf-img" ${f.onlyImages ? "checked" : ""} /> Rysunek
          </label>
        </div>
        <div class="muted" style="margin-top:10px;font-size:13px;">
          Znaleziono: <strong>${filtered.length}</strong> z 521 pytań · strona ${f.page} z ${totalPages}
        </div>
      </div>

      <div class="stack" style="gap:10px;">
        ${slice.map((q) => {
          const isOpen = f.expanded === q.id;
          const st = getCardStatus(q.id);
          const isFlagged = Boolean(state.progress.flags[q.id]);
          const note = state.progress.notes[q.id] || "";
          const badge = st === "mastered" ? '<span class="pill pill-green">Opanowane</span>'
            : st === "learning" ? '<span class="pill pill-amber">W nauce</span>'
            : '<span class="pill">Nowe</span>';
          return `
            <div class="bank-item">
              <div class="bank-item-head" data-expand="${q.id}">
                <div>
                  <div class="row" style="gap:6px;margin-bottom:5px;">
                    <span class="pill mono">S${q.subject_id} #${q.number}</span>
                    ${badge}
                    <span class="pill">${esc(state.topicMap.get(q.topic)?.name || q.topic)}</span>
                    ${q.images.length ? '<span class="pill pill-teal">Rysunek</span>' : ""}
                    ${isFlagged ? '<span class="pill pill-amber">★ Trudne</span>' : ""}
                    ${note ? '<span class="pill">✎ Notatka</span>' : ""}
                  </div>
                  <div style="font-weight:600;">${esc(q.question)}</div>
                </div>
                <span class="muted">${isOpen ? "▲" : "▼"}</span>
              </div>
              ${isOpen ? `
                <div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--border);">
                  ${q.images.map((im) => `
                    <div class="q-figure">
                      <img src="/images/${esc(im.file)}" alt="Rysunek" data-zoom="/images/${esc(im.file)}" />
                    </div>
                  `).join("")}
                  <div class="stack" style="gap:6px;margin-bottom:12px;">
                    ${["A", "B", "C"].map((k) => `
                      <div style="padding:8px 12px;border-radius:8px;border:1px solid ${k === q.correct ? "var(--green-border)" : "var(--border)"};background:${k === q.correct ? "var(--green-soft)" : "var(--surface-alt)"};">
                        ${k === q.correct ? "<strong>✓ Klucz UKE:</strong> " : ""}${esc(q.options[k])}
                      </div>
                    `).join("")}
                  </div>
                  <div class="feedback-unofficial" style="border-radius:8px;border:1px solid var(--border);margin-bottom:12px;">
                    <div class="unofficial-tag">Nieoficjalne wyjaśnienie (opracowanie własne)</div>
                    <div>${esc(q.explanation)}</div>
                  </div>
                  <div class="row-between">
                    <button class="btn btn-sm ${isFlagged ? "pill-amber" : "btn-ghost"}" data-bank-flag="${q.id}">
                      ${isFlagged ? "★ Usuń z trudnych" : "☆ Oznacz jako trudne"}
                    </button>
                    <div class="row" style="flex:1;justify-content:flex-end;">
                      <input type="text" class="input" style="max-width:440px;padding:6px 10px;font-size:13px;" id="bnote-${q.id}" placeholder="Własna notatka…" value="${esc(note)}" />
                      <button class="btn btn-sm btn-primary" data-bank-save-note="${q.id}">Zapisz notatkę</button>
                    </div>
                  </div>
                </div>
              ` : ""}
            </div>
          `;
        }).join("")}
      </div>

      ${totalPages > 1 ? `
        <div class="row-between">
          <button class="btn btn-ghost" id="bf-prev" ${f.page <= 1 ? "disabled" : ""}>← Poprzednia</button>
          <span class="muted">Strona ${f.page} / ${totalPages}</span>
          <button class="btn btn-ghost" id="bf-next" ${f.page >= totalPages ? "disabled" : ""}>Następna →</button>
        </div>
      ` : ""}
    </div>
  `;

  const qInput = document.getElementById("bf-query");
  qInput.oninput = (e) => {
    f.query = e.target.value;
    f.page = 1;
    renderBank();
    const el = document.getElementById("bf-query");
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  };
  document.getElementById("bf-subject").onchange = (e) => {
    f.subject = e.target.value;
    f.topic = "all";
    f.page = 1;
    render();
  };
  document.getElementById("bf-topic").onchange = (e) => {
    f.topic = e.target.value;
    f.page = 1;
    render();
  };
  document.getElementById("bf-status").onchange = (e) => {
    f.status = e.target.value;
    f.page = 1;
    render();
  };
  document.getElementById("bf-img").onchange = (e) => {
    f.onlyImages = e.target.checked;
    f.page = 1;
    render();
  };
  const pf = document.getElementById("btn-practice-filtered");
  if (pf) pf.onclick = () => startCustomSession(filtered.map((q) => q.id), "Odfiltrowany zestaw z bazy", 30);
  root.querySelectorAll("[data-expand]").forEach((el) => {
    el.onclick = () => {
      const id = el.dataset.expand;
      f.expanded = f.expanded === id ? null : id;
      render();
    };
  });
  root.querySelectorAll("[data-bank-flag]").forEach((b) => {
    b.onclick = () => toggleFlag(b.dataset.bankFlag);
  });
  root.querySelectorAll("[data-bank-save-note]").forEach((b) => {
    b.onclick = () => {
      const id = b.dataset.bankSaveNote;
      saveNote(id, document.getElementById(`bnote-${id}`).value);
    };
  });
  const prevB = document.getElementById("bf-prev");
  if (prevB) prevB.onclick = () => { f.page -= 1; render(); window.scrollTo(0, 0); };
  const nextB = document.getElementById("bf-next");
  if (nextB) nextB.onclick = () => { f.page += 1; render(); window.scrollTo(0, 0); };
  bindZoomImages();
}

// ==================== BACKUP ====================
function renderBackup() {
  const p = state.progress;
  root.innerHTML = `
    <div class="stack" style="max-width:760px;">
      <div>
        <h1>Kopia zapasowa postępu</h1>
        <p class="subtitle">
          Postęp nauki zapisywany jest na serwerze, który nie wykonuje automatycznych kopii zapasowych.
          Co jakiś czas warto pobrać plik JSON na swój komputer.
        </p>
      </div>

      <div class="card">
        <h3>Eksport postępu do pliku</h3>
        <p class="muted" style="margin-top:0;">
          Aktualny stan: <strong>${Object.keys(p.cards).length}</strong> przerobionych pytań,
          <strong>${p.exams.length}</strong> próbnych egzaminów,
          <strong>${Object.keys(p.flags).length}</strong> trudnych,
          <strong>${Object.keys(p.notes).length}</strong> notatek.
        </p>
        <a class="btn btn-primary" href="/api/export" download>Pobierz kopię zapasową (.json)</a>
      </div>

      <div class="card">
        <h3>Import postępu z pliku</h3>
        <p class="muted" style="margin-top:0;">Wczytanie pliku nadpisze aktualny postęp zapisany na serwerze.</p>
        <div class="row">
          <input type="file" id="import-file" accept=".json,application/json" />
          <button class="btn btn-secondary" id="btn-import">Wczytaj kopię</button>
        </div>
      </div>

      <div class="card" style="border-color:var(--red-border);">
        <h3 style="color:var(--red);">Wyzerowanie całego postępu</h3>
        <p class="muted" style="margin-top:0;">Usuwa wszystkie powtórki, historię egzaminów, serię dni, flagi i notatki.</p>
        <button class="btn btn-danger" id="btn-reset-all">Wyzeruj cały postęp</button>
      </div>
    </div>
  `;

  document.getElementById("btn-import").onclick = async () => {
    const file = document.getElementById("import-file").files[0];
    if (!file) {
      toast("Najpierw wybierz plik JSON.");
      return;
    }
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!confirm("Czy na pewno chcesz zastąpić bieżący postęp danymi z wybranego pliku?")) return;
      const res = await api("/api/import", { method: "POST", body: JSON.stringify(parsed) });
      await refreshState();
      toast(`Zaimportowano postęp (${res.cardsCount} pytań, ${res.examsCount} egzaminów).`);
      render();
    } catch (err) {
      toast(`Błąd importu: ${err.message}`);
    }
  };

  document.getElementById("btn-reset-all").onclick = async () => {
    if (!confirm("Czy na pewno chcesz bezpowrotnie wyzerować cały postęp nauki?")) return;
    await api("/api/reset", { method: "POST" });
    state.study = null;
    state.exam = null;
    state.examResult = null;
    await refreshState();
    toast("Postęp został wyzerowany.");
    render();
  };
}

// ==================== ZOOM & MODALS ====================
function bindZoomImages() {
  root.querySelectorAll("[data-zoom]").forEach((img) => {
    img.onclick = () => {
      document.getElementById("image-modal-src").src = img.dataset.zoom;
      document.getElementById("image-modal").classList.remove("hidden");
    };
  });
}

function render() {
  if (!state.bank || !state.dashboard) return;
  if (state.view === "dashboard") renderDashboard();
  else if (state.view === "daily") renderDaily();
  else if (state.view === "exam") renderExam();
  else if (state.view === "topics") renderTopics();
  else if (state.view === "bank") renderBank();
  else if (state.view === "backup") renderBackup();
  updateShortcutBar();
}

// ==================== KEYBOARD (MAC) ====================
document.addEventListener("keydown", (e) => {
  const tag = (e.target && e.target.tagName) || "";
  const inInput = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";

  if (e.key === "Escape") {
    document.getElementById("shortcuts-modal").classList.add("hidden");
    document.getElementById("image-modal").classList.add("hidden");
    if (state.study && state.study.noteOpen) {
      state.study.noteOpen = false;
      render();
    }
    return;
  }

  if (inInput) return;

  if (e.key === "?") {
    e.preventDefault();
    document.getElementById("shortcuts-modal").classList.toggle("hidden");
    return;
  }

  // G + 1..6 navigation chord
  if (e.key.toLowerCase() === "g" && !e.metaKey && !e.ctrlKey && !e.altKey) {
    state.gChord = true;
    clearTimeout(state.gTimer);
    state.gTimer = setTimeout(() => (state.gChord = false), 1200);
    return;
  }
  if (state.gChord) {
    const map = { "1": "dashboard", "2": "daily", "3": "exam", "4": "topics", "5": "bank", "6": "backup" };
    if (map[e.key]) {
      e.preventDefault();
      state.gChord = false;
      setView(map[e.key]);
      return;
    }
    state.gChord = false;
  }

  // Study session shortcuts
  if (state.view === "daily" && state.study && !state.study.done) {
    if (["1", "2", "3"].includes(e.key) && !state.study.answered) {
      e.preventDefault();
      answerStudyOption(Number(e.key) - 1);
      return;
    }
    if (e.key === "Enter" && state.study.answered) {
      e.preventDefault();
      nextStudyQuestion();
      return;
    }
    if (e.key.toLowerCase() === "f") {
      e.preventDefault();
      toggleFlag(state.study.queue[state.study.index]);
      return;
    }
    if (e.key.toLowerCase() === "n") {
      e.preventDefault();
      state.study.noteOpen = !state.study.noteOpen;
      render();
      if (state.study.noteOpen) document.getElementById("study-note-input")?.focus();
      return;
    }
  }

  // Mock exam shortcuts
  if (state.view === "exam" && state.exam && !state.exam.finished) {
    const ex = state.exam;
    const sub = ex.subjects[ex.subjectIdx];
    const item = sub.questions[ex.qIdx];
    if (["1", "2", "3"].includes(e.key)) {
      e.preventDefault();
      item.selected = item.shuffledOpts[Number(e.key) - 1].origKey;
      render();
      return;
    }
    if (e.key === "ArrowLeft" && ex.qIdx > 0) {
      e.preventDefault();
      ex.qIdx -= 1;
      render();
      return;
    }
    if ((e.key === "ArrowRight" || e.key === "Enter") && ex.qIdx < 7) {
      e.preventDefault();
      ex.qIdx += 1;
      render();
      return;
    }
  }
});

// ==================== INIT ====================
document.querySelectorAll(".nav-item").forEach((btn) => {
  btn.onclick = () => setView(btn.dataset.view);
});
document.getElementById("open-shortcuts-btn").onclick = () => {
  document.getElementById("shortcuts-modal").classList.remove("hidden");
};
document.getElementById("close-shortcuts-btn").onclick = () => {
  document.getElementById("shortcuts-modal").classList.add("hidden");
};
document.getElementById("close-image-btn").onclick = () => {
  document.getElementById("image-modal").classList.add("hidden");
};
document.getElementById("shortcuts-modal").onclick = (e) => {
  if (e.target.id === "shortcuts-modal") e.target.classList.add("hidden");
};
document.getElementById("image-modal").onclick = (e) => {
  if (e.target.id === "image-modal") e.target.classList.add("hidden");
};

(async function init() {
  state.bank = await api("/api/bank");
  for (const q of state.bank.questions) state.qMap.set(q.id, q);
  for (const t of state.bank.topics) state.topicMap.set(t.slug, t);
  for (const s of state.bank.subjects) state.subjectMap.set(s.id, s);
  await refreshState();
  render();
})();
