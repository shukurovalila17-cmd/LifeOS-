"use strict";

/* ==========================================================
   LifeOS - Study Hub Module (Phase 4)
   Subjects, IMAT Planner, Flashcards, Pomodoro,
   Revision Planner, Exam Countdown, Notes, Progress
========================================================== */

const IMAT_SECTIONS = [
    { key: "logic", label: "Logical Reasoning" },
    { key: "biology", label: "Biology" },
    { key: "chemistry", label: "Chemistry" },
    { key: "physicsMath", label: "Physics & Maths" },
    { key: "general", label: "General Knowledge" }
];

const REVIEW_INTERVALS = [1, 3, 7, 14, 30]; /* days, indexed by box (0-based) */

const Study = {

    subjects: [],
    flashcards: [],
    revisions: [],
    imatProgress: {},
    examCountdown: { name: "Exam Day", date: "" },

    flashcardTab: "review",

    pomodoro: {
        durationFocus: 25 * 60,
        durationBreak: 5 * 60,
        timeLeft: 25 * 60,
        mode: "focus",
        running: false,
        interval: null
    },

    init(){

        this.cacheDOM();
        this.load();
        this.bindEvents();

        this.renderSubjects();
        this.renderIMAT();
        this.renderFlashcards();
        this.renderCountdown();
        this.renderRevisions();
        this.renderStats();
        this.renderNotes();
        this.updatePomodoroDisplay();

        console.log("✅ Study Hub Loaded");

    },

    cacheDOM(){

        this.subjectList = document.getElementById("subjectList");
        this.addSubjectBtn = document.getElementById("addSubjectBtn");

        this.imatSections = document.getElementById("imatSections");
        this.imatOverall = document.getElementById("imatOverallProgress");

        this.addFlashcardBtn = document.getElementById("addFlashcardBtn");
        this.flashcardArea = document.getElementById("flashcardArea");
        this.flashcardTabs = document.querySelectorAll(".flashcard-tab");

        this.pomodoroSubjectSelect = document.getElementById("pomodoroSubject");
        this.pomodoroTimeEl = document.getElementById("pomodoroTime");
        this.pomodoroModeEl = document.getElementById("pomodoroMode");
        this.startBtn = document.getElementById("startPomodoro");
        this.pauseBtn = document.getElementById("pausePomodoro");
        this.resetBtn = document.getElementById("resetPomodoro");

        this.countdownName = document.getElementById("countdownName");
        this.countdownDays = document.getElementById("countdownDays");
        this.examNameInput = document.getElementById("examName");
        this.examDateInput = document.getElementById("examDateInput");
        this.saveExamDateBtn = document.getElementById("saveExamDate");

        this.revisionForm = document.getElementById("revisionForm");
        this.revisionSubject = document.getElementById("revisionSubject");
        this.revisionDate = document.getElementById("revisionDate");
        this.revisionList = document.getElementById("revisionList");

        this.quickNotes = document.getElementById("quickNotes");

    },

    load(){

        this.subjects = Storage.get("subjects") || [];
        this.flashcards = Storage.get("flashcards") || [];
        this.revisions = Storage.get("revisions") || [];
        this.imatProgress = Storage.get("imatProgress") || {};
        this.examCountdown = Storage.get("examCountdown") || { name: "Exam Day", date: "" };

        /* One-time local migration: pre-existing subjects/flashcards/
           revisions may have non-UUID IDs, which don't fit their
           tables' uuid primary keys. Give them real UUIDs now. */

        const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        let changed = false;

        [this.subjects, this.flashcards, this.revisions].forEach(list => {

            list.forEach(item => {

                if (!UUID_RE.test(item.id)) {

                    item.id = Utils.generateID();
                    changed = true;

                }

            });

        });

        if (changed) {

            Storage.set("subjects", this.subjects);
            Storage.set("flashcards", this.flashcards);
            Storage.set("revisions", this.revisions);

        }

    },

    saveSubjects(){ Storage.set("subjects", this.subjects); },
    saveFlashcards(){ Storage.set("flashcards", this.flashcards); },
    saveRevisions(){ Storage.set("revisions", this.revisions); },
    saveImatProgress(){ Storage.set("imatProgress", this.imatProgress); this.pushStudyToCloud("imatProgress", this.imatProgress); },
    saveExamCountdown(){ Storage.set("examCountdown", this.examCountdown); this.pushStudyToCloud("examCountdown", this.examCountdown); },

    /* ==============================
       CLOUD SYNC - IMAT PROGRESS & EXAM COUNTDOWN
       These two are single config objects per user (not a list of
       items), so a blob in user_settings is the right shape for
       them - unlike subjects/flashcards/revisions below.
    ============================== */

    pushStudyToCloud(docId, value){

        if (!this.cloudReady()) return;

        SupabaseDB.setBlob(`study_${docId}`, { value });

    },

    syncStudyFromCloud(){

        if (!this.cloudReady()) return;

        const map = {
            imatProgress: { get: () => this.imatProgress, set: (v) => { this.imatProgress = v; Storage.set("imatProgress", v); this.renderIMAT(); } },
            examCountdown: { get: () => this.examCountdown, set: (v) => { this.examCountdown = v; Storage.set("examCountdown", v); this.renderCountdown(); } }
        };

        Object.entries(map).forEach(([docId, handlers]) => {

            let bootstrapped = false;

            SupabaseDB.listenToBlob(`study_${docId}`, (data) => {

                if (!bootstrapped) {

                    bootstrapped = true;

                    const localValue = handlers.get();
                    const localHasData = Array.isArray(localValue) ? localValue.length > 0 : !!localValue;

                    if (!data && localHasData) {

                        this.pushStudyToCloud(docId, localValue);
                        return;

                    }

                }

                if (!data || data.value === undefined) return;

                if (JSON.stringify(data.value) === JSON.stringify(handlers.get())) return;

                handlers.set(data.value);
                this.renderStats();

            });

        });

        this.syncSubjectsFromCloud();
        this.syncFlashcardsFromCloud();
        this.syncRevisionsFromCloud();

    },

    /* ==============================
       CLOUD SYNC - SUBJECTS / FLASHCARDS / REVISIONS
       Per-row pattern: one row per item in the real
       study_subjects/flashcards/revisions tables, instead of
       each list as a single JSON blob.
    ============================== */

    toSubjectDbRow(subject){

        return {
            name: subject.name,
            color: subject.color || "",
            total_minutes: subject.totalMinutes || 0
        };

    },

    fromSubjectDbRow(row){

        return {
            id: row.id,
            name: row.name,
            color: row.color || "",
            totalMinutes: row.total_minutes || 0
        };

    },

    pushSubject(subject){

        if (!this.cloudReady()) return;

        SupabaseDB.setDoc("study_subjects", subject.id, this.toSubjectDbRow(subject));

    },

    removeSubjectFromCloud(id){

        if (!this.cloudReady()) return;

        SupabaseDB.deleteDoc("study_subjects", id);

    },

    syncSubjectsFromCloud(){

        let bootstrapped = false;

        SupabaseDB.listenToCollection("study_subjects", async (rows) => {

            if (!bootstrapped) {

                bootstrapped = true;

                if (rows.length === 0 && this.subjects.length > 0) {

                    for (const s of this.subjects) {

                        await SupabaseDB.setDoc("study_subjects", s.id, this.toSubjectDbRow(s));

                    }

                    return;

                }

            }

            this.subjects = rows.map(r => this.fromSubjectDbRow(r));

            Storage.set("subjects", this.subjects);

            this.renderSubjects();
            this.renderStats();

        });

    },

    toFlashcardDbRow(card){

        return {
            subject_id: card.subjectId || null,
            question: card.front,
            answer: card.back,
            difficulty: card.box || 0,
            next_review: card.nextReview || Utils.today()
        };

    },

    fromFlashcardDbRow(row){

        return {
            id: row.id,
            subjectId: row.subject_id || "",
            front: row.question,
            back: row.answer,
            box: row.difficulty || 0,
            nextReview: row.next_review || Utils.today()
        };

    },

    pushFlashcard(card){

        if (!this.cloudReady()) return;

        SupabaseDB.setDoc("flashcards", card.id, this.toFlashcardDbRow(card));

    },

    removeFlashcardFromCloud(id){

        if (!this.cloudReady()) return;

        SupabaseDB.deleteDoc("flashcards", id);

    },

    syncFlashcardsFromCloud(){

        let bootstrapped = false;

        SupabaseDB.listenToCollection("flashcards", async (rows) => {

            if (!bootstrapped) {

                bootstrapped = true;

                if (rows.length === 0 && this.flashcards.length > 0) {

                    for (const c of this.flashcards) {

                        await SupabaseDB.setDoc("flashcards", c.id, this.toFlashcardDbRow(c));

                    }

                    return;

                }

            }

            this.flashcards = rows.map(r => this.fromFlashcardDbRow(r));

            Storage.set("flashcards", this.flashcards);

            this.renderFlashcards();
            this.renderStats();

        });

    },

    /* Local revisions have no subject_id link (the input is free
       text), so "subject" maps into the table's "topic" column and
       subject_id is left null - that's a real gap in the original
       UI, not something this migration can fix without also adding
       a subject picker to the revision form. */

    toRevisionDbRow(item){

        return {
            topic: item.subject,
            scheduled_date: item.date,
            completed: !!item.done
        };

    },

    fromRevisionDbRow(row){

        return {
            id: row.id,
            subject: row.topic,
            date: row.scheduled_date,
            done: !!row.completed
        };

    },

    pushRevision(item){

        if (!this.cloudReady()) return;

        SupabaseDB.setDoc("revisions", item.id, this.toRevisionDbRow(item));

    },

    removeRevisionFromCloud(id){

        if (!this.cloudReady()) return;

        SupabaseDB.deleteDoc("revisions", id);

    },

    syncRevisionsFromCloud(){

        let bootstrapped = false;

        SupabaseDB.listenToCollection("revisions", async (rows) => {

            if (!bootstrapped) {

                bootstrapped = true;

                if (rows.length === 0 && this.revisions.length > 0) {

                    for (const r of this.revisions) {

                        await SupabaseDB.setDoc("revisions", r.id, this.toRevisionDbRow(r));

                    }

                    return;

                }

            }

            this.revisions = rows.map(r => this.fromRevisionDbRow(r));

            Storage.set("revisions", this.revisions);

            this.renderRevisions();

        });

    },

    bindEvents(){

        if (this.addSubjectBtn) {

            this.addSubjectBtn.addEventListener("click", this.promptNewSubject.bind(this));

        }

        if (this.addFlashcardBtn) {

            this.addFlashcardBtn.addEventListener("click", this.promptNewFlashcard.bind(this));

        }

        this.flashcardTabs.forEach(btn => {

            btn.addEventListener("click", () => {

                this.flashcardTab = btn.dataset.fcTab;

                this.flashcardTabs.forEach(b => b.classList.toggle("active", b === btn));

                this.renderFlashcards();

            });

        });

        if (this.startBtn) this.startBtn.addEventListener("click", this.startPomodoro.bind(this));
        if (this.pauseBtn) this.pauseBtn.addEventListener("click", this.pausePomodoro.bind(this));
        if (this.resetBtn) this.resetBtn.addEventListener("click", this.resetPomodoro.bind(this));

        if (this.saveExamDateBtn) {

            this.saveExamDateBtn.addEventListener("click", () => {

                this.examCountdown = {
                    name: this.examNameInput.value.trim() || "Exam Day",
                    date: this.examDateInput.value || ""
                };

                this.saveExamCountdown();
                this.renderCountdown();

                Toast.success("Exam Date Saved");

            });

        }

        if (this.revisionForm) {

            this.revisionForm.addEventListener("submit", (e) => {

                e.preventDefault();

                const subject = this.revisionSubject.value.trim();
                const date = this.revisionDate.value;

                if (!subject || !date) return;

                const revision = {
                    id: Utils.generateID(),
                    subject,
                    date,
                    done: false
                };

                this.revisions.push(revision);

                this.saveRevisions();
                this.pushRevision(revision);
                this.renderRevisions();

                this.revisionForm.reset();

            });

        }

        if (this.quickNotes) {

            this.quickNotes.value = Storage.get("notes") || "";

            let notesTimeout = null;

            this.quickNotes.addEventListener("input", () => {

                clearTimeout(notesTimeout);

                notesTimeout = setTimeout(() => {

                    Storage.set("notes", this.quickNotes.value);

                    this.pushNotesToCloud();

                }, 500);

            });

        }

    },

    /* ==============================
       CLOUD SYNC - NOTES
    ============================== */

    cloudReady(){

        return typeof SupabaseDB !== "undefined" &&
            typeof SupabaseSync !== "undefined" &&
            !!SupabaseSync.currentUser;

    },

    pushNotesToCloud(){

        if (!this.cloudReady()) return;

        SupabaseDB.setBlob("notes_data", { text: Storage.get("notes") || "" });

    },

    syncNotesFromCloud(){

        if (!this.cloudReady()) return;

        let bootstrapped = false;

        SupabaseDB.listenToBlob("notes_data", (data) => {

            if (!bootstrapped) {

                bootstrapped = true;

                const localText = Storage.get("notes") || "";

                if (!data && localText) {

                    this.pushNotesToCloud();
                    return;

                }

            }

            if (!data || typeof data.text !== "string") return;

            if (data.text === Storage.get("notes")) return;

            Storage.set("notes", data.text);

            if (this.quickNotes && document.activeElement !== this.quickNotes) {

                this.quickNotes.value = data.text;

            }

        });

    },

    renderNotes(){

        if (this.quickNotes && !this.quickNotes.value) {

            this.quickNotes.value = Storage.get("notes") || "";

        }

    },

    /* ==========================================================
       SUBJECTS
    ========================================================== */

    promptNewSubject(){

        const name = prompt("Subject name (e.g. Biology)");

        if (!name || !name.trim()) return;

        const colors = ["#FF6FA5", "#71D875", "#4EA1FF", "#F4C542", "#B478FF", "#FF8A5C"];

        const subject = {
            id: Utils.generateID(),
            name: name.trim(),
            color: colors[this.subjects.length % colors.length],
            totalMinutes: 0
        };

        this.subjects.push(subject);

        this.saveSubjects();
        this.pushSubject(subject);
        this.renderSubjects();
        this.renderStats();

        Toast.success("Subject Added");

    },

    deleteSubject(id){

        if (!confirm("Delete this subject?")) return;

        this.subjects = this.subjects.filter(s => s.id !== id);

        this.saveSubjects();
        this.removeSubjectFromCloud(id);
        this.renderSubjects();
        this.renderStats();

    },

    renderSubjects(){

        if (this.subjectList) {

            if (this.subjects.length === 0) {

                this.subjectList.innerHTML = `
                    <div class="empty-state">
                        <i class="fa-solid fa-book"></i>
                        <h3>No Subjects Yet</h3>
                        <p>Add a subject to start tracking study time.</p>
                    </div>
                `;

            } else {

                this.subjectList.innerHTML = "";

                this.subjects.forEach(subject => {

                    const card = document.createElement("div");

                    card.className = "subject-card";

                    card.innerHTML = `
                        <span class="subject-dot" style="background:${subject.color}"></span>
                        <span class="subject-name">${Utils.escapeHtml(subject.name)}</span>
                        <span class="subject-time">${(subject.totalMinutes / 60).toFixed(1)}h</span>
                        <button class="subject-delete"><i class="fa-solid fa-xmark"></i></button>
                    `;

                    card.querySelector(".subject-delete").onclick = () => this.deleteSubject(subject.id);

                    this.subjectList.appendChild(card);

                });

            }

        }

        /* Keep the pomodoro subject <select> in sync */

        if (this.pomodoroSubjectSelect) {

            const current = this.pomodoroSubjectSelect.value;

            this.pomodoroSubjectSelect.innerHTML = `<option value="">No Subject</option>` +
                this.subjects.map(s => `<option value="${s.id}">${Utils.escapeHtml(s.name)}</option>`).join("");

            this.pomodoroSubjectSelect.value = current;

        }

    },

    /* ==========================================================
       IMAT PLANNER
    ========================================================== */

    renderIMAT(){

        if (!this.imatSections) return;

        this.imatSections.innerHTML = "";

        IMAT_SECTIONS.forEach(section => {

            const value = this.imatProgress[section.key] || 0;

            const row = document.createElement("div");

            row.className = "imat-row";

            row.innerHTML = `
                <div class="imat-row-top">
                    <span>${section.label}</span>
                    <span class="imat-percent">${value}%</span>
                </div>
                <input type="range" min="0" max="100" value="${value}" class="imat-slider">
            `;

            row.querySelector(".imat-slider").addEventListener("input", (e) => {

                this.imatProgress[section.key] = parseInt(e.target.value, 10);

                row.querySelector(".imat-percent").textContent = e.target.value + "%";

                this.saveImatProgress();
                this.updateImatOverall();
                this.renderStats();

            });

            this.imatSections.appendChild(row);

        });

        this.updateImatOverall();

    },

    updateImatOverall(){

        const values = IMAT_SECTIONS.map(s => this.imatProgress[s.key] || 0);
        const avg = Math.round(values.reduce((a, b) => a + b, 0) / values.length);

        if (this.imatOverall) this.imatOverall.textContent = avg + "%";

        return avg;

    },

    /* ==========================================================
       FLASHCARDS
    ========================================================== */

    promptNewFlashcard(){

        const front = prompt("Front of card (question)");

        if (!front || !front.trim()) return;

        const back = prompt("Back of card (answer)");

        if (!back || !back.trim()) return;

        const card = {
            id: Utils.generateID(),
            subjectId: this.pomodoroSubjectSelect?.value || "",
            front: front.trim(),
            back: back.trim(),
            box: 0,
            nextReview: Utils.today()
        };

        this.flashcards.push(card);

        this.saveFlashcards();
        this.pushFlashcard(card);
        this.renderFlashcards();
        this.renderStats();

        Toast.success("Flashcard Added");

    },

    deleteFlashcard(id){

        this.flashcards = this.flashcards.filter(c => c.id !== id);

        this.saveFlashcards();
        this.removeFlashcardFromCloud(id);
        this.renderFlashcards();
        this.renderStats();

    },

    gradeFlashcard(id, correct){

        const card = this.flashcards.find(c => c.id === id);

        if (!card) return;

        if (correct) {

            card.box = Math.min(card.box + 1, REVIEW_INTERVALS.length - 1);

        } else {

            card.box = 0;

        }

        const days = REVIEW_INTERVALS[card.box];
        const next = new Date();

        next.setDate(next.getDate() + days);

        card.nextReview = Utils.formatDateKey(next);

        this.saveFlashcards();
        this.pushFlashcard(card);
        this.renderFlashcards();
        this.renderStats();

    },

    renderFlashcards(){

        if (!this.flashcardArea) return;

        const todayStr = Utils.today();

        let cards = this.flashcardTab === "review"
            ? this.flashcards.filter(c => c.nextReview <= todayStr)
            : this.flashcards;

        if (cards.length === 0) {

            this.flashcardArea.innerHTML = `
                <div class="empty-state">
                    <i class="fa-solid fa-layer-group"></i>
                    <h3>${this.flashcardTab === "review" ? "No Cards Due" : "No Flashcards Yet"}</h3>
                    <p>${this.flashcardTab === "review" ? "You're all caught up!" : "Add your first flashcard."}</p>
                </div>
            `;

            return;

        }

        this.flashcardArea.innerHTML = "";

        if (this.flashcardTab === "review") {

            /* Review one card at a time */

            const card = cards[0];

            const el = document.createElement("div");

            el.className = "flashcard";

            el.innerHTML = `
                <div class="flashcard-front">${Utils.escapeHtml(card.front)}</div>
                <div class="flashcard-back" style="display:none;">${Utils.escapeHtml(card.back)}</div>
                <button class="widget-btn flashcard-flip">Show Answer</button>
                <div class="flashcard-grade" style="display:none;">
                    <button class="secondary-btn grade-wrong">Again</button>
                    <button class="primary-btn grade-right">Got It</button>
                </div>
                <p class="flashcard-queue-count">${cards.length} card(s) due</p>
            `;

            el.querySelector(".flashcard-flip").onclick = () => {

                el.querySelector(".flashcard-back").style.display = "block";
                el.querySelector(".flashcard-grade").style.display = "flex";
                el.querySelector(".flashcard-flip").style.display = "none";

            };

            el.querySelector(".grade-wrong").onclick = () => this.gradeFlashcard(card.id, false);
            el.querySelector(".grade-right").onclick = () => this.gradeFlashcard(card.id, true);

            this.flashcardArea.appendChild(el);

        } else {

            cards.forEach(card => {

                const el = document.createElement("div");

                el.className = "flashcard-row";

                el.innerHTML = `
                    <div class="flashcard-row-content">
                        <strong>${Utils.escapeHtml(card.front)}</strong>
                        <span>${Utils.escapeHtml(card.back)}</span>
                    </div>
                    <button class="flashcard-delete"><i class="fa-solid fa-trash"></i></button>
                `;

                el.querySelector(".flashcard-delete").onclick = () => this.deleteFlashcard(card.id);

                this.flashcardArea.appendChild(el);

            });

        }

    },

    /* ==========================================================
       POMODORO
    ========================================================== */

    updatePomodoroDisplay(){

        const minutes = Math.floor(this.pomodoro.timeLeft / 60).toString().padStart(2, "0");
        const seconds = (this.pomodoro.timeLeft % 60).toString().padStart(2, "0");

        if (this.pomodoroTimeEl) this.pomodoroTimeEl.textContent = `${minutes}:${seconds}`;

        if (this.pomodoroModeEl) {

            this.pomodoroModeEl.textContent = this.pomodoro.mode === "focus"
                ? "Focus Session"
                : "Break Time";

        }

    },

    startPomodoro(){

        if (this.pomodoro.running) return;

        this.pomodoro.running = true;

        this.pomodoro.interval = setInterval(() => {

            this.pomodoro.timeLeft--;

            this.updatePomodoroDisplay();

            if (this.pomodoro.timeLeft <= 0) {

                this.completePomodoroSession();

            }

        }, 1000);

    },

    pausePomodoro(){

        this.pomodoro.running = false;

        clearInterval(this.pomodoro.interval);

    },

    resetPomodoro(){

        this.pausePomodoro();

        this.pomodoro.mode = "focus";
        this.pomodoro.timeLeft = this.pomodoro.durationFocus;

        this.updatePomodoroDisplay();

    },

    completePomodoroSession(){

        this.pausePomodoro();

        if (this.pomodoro.mode === "focus") {

            /* Log a completed study session */

            const subjectId = this.pomodoroSubjectSelect?.value || "";
            const minutes = Math.round(this.pomodoro.durationFocus / 60);

            const study = Storage.get("study") || [];

            study.push({
                id: Utils.generateID(),
                subjectId,
                minutes,
                createdAt: Date.now()
            });

            Storage.set("study", study);

            const subject = this.subjects.find(s => s.id === subjectId);

            if (subject) {

                subject.totalMinutes = (subject.totalMinutes || 0) + minutes;

                this.saveSubjects();
                this.pushSubject(subject);
                this.renderSubjects();

            }

            this.renderStats();

            if (typeof Dashboard !== "undefined") Dashboard.refresh();

            Toast.success("Focus session complete! Take a break 🎉");

            if (typeof Gamification !== "undefined") {

                Gamification.recordEvent("pomodoro_completed");

            }

            this.pomodoro.mode = "break";
            this.pomodoro.timeLeft = this.pomodoro.durationBreak;

        } else {

            Toast.success("Break's over! Ready for another session?");

            this.pomodoro.mode = "focus";
            this.pomodoro.timeLeft = this.pomodoro.durationFocus;

        }

        this.updatePomodoroDisplay();

    },

    /* ==========================================================
       EXAM COUNTDOWN
    ========================================================== */

    renderCountdown(){

        if (this.countdownName) this.countdownName.textContent = this.examCountdown.name || "Exam Day";

        if (this.examNameInput) this.examNameInput.value = this.examCountdown.name || "";
        if (this.examDateInput) this.examDateInput.value = this.examCountdown.date || "";

        if (!this.countdownDays) return;

        if (!this.examCountdown.date) {

            this.countdownDays.textContent = "--";

            return;

        }

        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const examDate = new Date(this.examCountdown.date);
        examDate.setHours(0, 0, 0, 0);

        const diffDays = Math.ceil((examDate - today) / 86400000);

        this.countdownDays.textContent = diffDays >= 0 ? diffDays : 0;

    },

    /* ==========================================================
       REVISION PLANNER
    ========================================================== */

    toggleRevision(id){

        const item = this.revisions.find(r => r.id === id);

        if (!item) return;

        item.done = !item.done;

        this.saveRevisions();
        this.pushRevision(item);
        this.renderRevisions();

    },

    deleteRevision(id){

        this.revisions = this.revisions.filter(r => r.id !== id);

        this.saveRevisions();
        this.removeRevisionFromCloud(id);
        this.renderRevisions();

    },

    renderRevisions(){

        if (!this.revisionList) return;

        if (this.revisions.length === 0) {

            this.revisionList.innerHTML = `
                <p class="mini-list-empty">No revisions planned.</p>
            `;

            return;

        }

        const sorted = [...this.revisions].sort((a, b) => a.date.localeCompare(b.date));

        this.revisionList.innerHTML = "";

        sorted.forEach(item => {

            const row = document.createElement("div");

            row.className = "revision-item" + (item.done ? " done" : "");

            row.innerHTML = `
                <input type="checkbox" ${item.done ? "checked" : ""}>
                <span class="revision-subject">${Utils.escapeHtml(item.subject)}</span>
                <span class="revision-date">${item.date}</span>
                <button class="revision-delete"><i class="fa-solid fa-xmark"></i></button>
            `;

            row.querySelector("input").onclick = () => this.toggleRevision(item.id);
            row.querySelector(".revision-delete").onclick = () => this.deleteRevision(item.id);

            this.revisionList.appendChild(row);

        });

    },

    /* ==========================================================
       STATS
    ========================================================== */

    renderStats(){

        const totalMinutes = (Storage.get("study") || [])
            .reduce((sum, s) => sum + (s.minutes || 0), 0);

        const dueCards = this.flashcards.filter(c => c.nextReview <= Utils.today()).length;

        this.setText("studyStatSubjects", this.subjects.length);
        this.setText("studyStatAvgProgress", this.updateImatOverall() + "%");
        this.setText("studyStatHours", (totalMinutes / 60).toFixed(1) + "h");
        this.setText("studyStatDueCards", dueCards);

    },

    setText(id, text){

        const el = document.getElementById(id);

        if (el) el.textContent = text;

    }

};
