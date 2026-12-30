import fs from "node:fs";
import path from "node:path";

export function createEmptyProgress() {
  return {
    schemaVersion: 1,
    settings: {
      examDate: null,
    },
    cards: {},
    flags: {},
    notes: {},
    studyDays: {},
    exams: [],
  };
}

export function validateProgressPayload(data) {
  if (!data || typeof data !== "object") {
    throw new Error("Nieprawidłowy format pliku kopii zapasowej (oczekiwano obiektu JSON).");
  }
  if (data.schemaVersion !== 1) {
    throw new Error("Nieobsługiwana wersja schematu kopii zapasowej.");
  }
  const clean = createEmptyProgress();
  if (data.settings && typeof data.settings === "object") {
    if (data.settings.examDate === null || (typeof data.settings.examDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(data.settings.examDate))) {
      clean.settings.examDate = data.settings.examDate;
    }
  }
  if (data.cards && typeof data.cards === "object") clean.cards = data.cards;
  if (data.flags && typeof data.flags === "object") clean.flags = data.flags;
  if (data.notes && typeof data.notes === "object") clean.notes = data.notes;
  if (data.studyDays && typeof data.studyDays === "object") clean.studyDays = data.studyDays;
  if (Array.isArray(data.exams)) clean.exams = data.exams;
  return clean;
}

export class ProgressStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.dir = path.dirname(filePath);
    fs.mkdirSync(this.dir, { recursive: true });
    this.state = this._load();
  }

  _load() {
    if (!fs.existsSync(this.filePath)) {
      const empty = createEmptyProgress();
      this._writeAtomic(empty);
      return empty;
    }
    try {
      const raw = fs.readFileSync(this.filePath, "utf8");
      return validateProgressPayload(JSON.parse(raw));
    } catch (err) {
      console.error("Failed to read progress file, starting fresh:", err);
      const empty = createEmptyProgress();
      this._writeAtomic(empty);
      return empty;
    }
  }

  _writeAtomic(data) {
    const tmp = `${this.filePath}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
    fs.renameSync(tmp, this.filePath);
  }

  get() {
    return this.state;
  }

  save(nextState) {
    this.state = nextState;
    this._writeAtomic(this.state);
    return this.state;
  }

  reset() {
    return this.save(createEmptyProgress());
  }
}
