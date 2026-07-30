"use strict";

/* ==========================================================
   LifeOS - Habits Module (Phase 3: TickTick-level features)
   GitHub Heatmap, Streak, Daily/Weekly Goal, Circular Progress, Stats
========================================================== */

const Habits = {

    habits: [],
    goals: { daily: 3, weekly: 15 },

    list: null,
    form: null,
    nameInput: null,

    init() {

        this.cacheDOM();

        this.load();

        this.bindEvents();

        this.render();

        console.log("✅ Habits Loaded");

    },

    cacheDOM() {

        this.list = document.getElementById("habitList");
        this.form = document.getElementById("habitForm");
        this.nameInput = document.getElementById("habitName");

        this.heatmap = document.getElementById("habitHeatmap");

        this.goalSettingsBtn = document.getElementById("habitGoalSettingsBtn");
        this.goalSettingsPanel = document.getElementById("habitGoalSettings");
        this.dailyGoalInput = document.getElementById("habitDailyGoalInput");
        this.weeklyGoalInput = document.getElementById("habitWeeklyGoalInput");
        this.goalSaveBtn = document.getElementById("habitGoalSave");

    },

    bindEvents() {

        if (this.form) {

            this.form.addEventListener("submit", this.createHabit.bind(this));

        }

        if (this.goalSettingsBtn) {

            this.goalSettingsBtn.addEventListener("click", () => {

                const visible = this.goalSettingsPanel.style.display !== "none";

                this.goalSettingsPanel.style.display = visible ? "none" : "flex";

                if (!visible) {

                    this.dailyGoalInput.value = this.goals.daily;
                    this.weeklyGoalInput.value = this.goals.weekly;

                }

            });

        }

        if (this.goalSaveBtn) {

            this.goalSaveBtn.addEventListener("click", () => {

                const daily = parseInt(this.dailyGoalInput.value, 10) || 1;
                const weekly = parseInt(this.weeklyGoalInput.value, 10) || 1;

                this.goals = { daily, weekly };

                Storage.set("habitGoals", this.goals);

                if (typeof SupabaseSync !== "undefined") SupabaseSync.pushSetting("habitGoals", this.goals);

                this.goalSettingsPanel.style.display = "none";

                this.render();

                Toast.success("Goals Updated");

            });

        }

    },

    load() {

        this.habits = Storage.get("habits") || [];
        this.goals = Storage.get("habitGoals") || { daily: 3, weekly: 15 };

        /* One-time local migration: pre-existing habits may have
           non-UUID IDs, which don't fit the "habits" table's uuid
           primary key. Give them a real UUID now. */

        const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        let changed = false;

        this.habits.forEach(h => {

            if (!UUID_RE.test(h.id)) {

                h.id = Utils.generateID();
                changed = true;

            }

        });

        if (changed) Storage.set("habits", this.habits);

    },

    save() {

        Storage.set("habits", this.habits);

    },

    /* ==============================
       CLOUD SYNC (Supabase)
       Per-row pattern: one row per habit in the real "habits"
       table, mapping the local {history: {date: true}} shape to
       the schema's completed_dates TEXT[] column. completedToday
       is derived from completed_dates rather than stored, so it
       can never drift out of sync with the array it's based on.
    ============================== */

    cloudReady(){

        return typeof SupabaseDB !== "undefined" &&
            typeof SupabaseSync !== "undefined" &&
            !!SupabaseSync.currentUser;

    },

    toDbRow(habit){

        const dates = Object.keys(habit.history || {}).filter(k => habit.history[k]);

        return {
            name: habit.name,
            streak: habit.streak || 0,
            best_streak: habit.bestStreak || 0,
            completed_dates: dates,
            last_completed_date: dates.length > 0 ? dates.sort().slice(-1)[0] : null,
            created_at: habit.createdAt ? new Date(habit.createdAt).toISOString() : new Date().toISOString()
        };

    },

    fromDbRow(row){

        const dates = row.completed_dates || [];
        const history = dates.reduce((acc, d) => { acc[d] = true; return acc; }, {});

        return {
            id: row.id,
            name: row.name,
            streak: row.streak || 0,
            bestStreak: row.best_streak || 0,
            history,
            completedToday: dates.includes(this.todayKey()),
            createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now()
        };

    },

    pushHabit(habit){

        if (!this.cloudReady()) return;

        SupabaseDB.setDoc("habits", habit.id, this.toDbRow(habit));

    },

    removeHabitFromCloud(id){

        if (!this.cloudReady()) return;

        SupabaseDB.deleteDoc("habits", id);

    },

    async syncFromCloud(){

        if (!this.cloudReady()) return;

        let bootstrapped = false;

        SupabaseDB.listenToCollection("habits", async (rows) => {

            if (!bootstrapped) {

                bootstrapped = true;

                if (rows.length === 0 && this.habits.length > 0) {

                    for (const h of this.habits) {

                        await SupabaseDB.setDoc("habits", h.id, this.toDbRow(h));

                    }

                    return;

                }

            }

            this.habits = rows.map(r => this.fromDbRow(r));

            Storage.set("habits", this.habits);

            this.render();

        });

    },

    /* ==============================
       CREATE
    ============================== */

    createHabit(e) {

        e.preventDefault();

        const name = this.nameInput.value.trim();

        if (!name) {

            Toast.warning("Habit name required");

            return;

        }

        const habit = {

            id: Utils.generateID(),
            name,
            streak: 0,
            bestStreak: 0,
            completedToday: false,
            history: {},
            createdAt: Date.now()

        };

        this.habits.unshift(habit);

        this.save();
        this.pushHabit(habit);
        this.render();

        this.form.reset();

        Toast.success("Habit Created");

    },

    deleteHabit(id){

        if (!confirm("Delete this habit? This cannot be undone.")) return;

        this.habits = this.habits.filter(h => h.id !== id);

        this.save();
        this.removeHabitFromCloud(id);
        this.render();

        Toast.success("Habit Deleted");

    },

    /* ==============================
       TOGGLE (+ history + streak)
    ============================== */

    toggleHabit(id) {

        const habit = this.habits.find(h => h.id === id);

        if (!habit) return;

        const todayStr = this.todayKey();

        habit.completedToday = !habit.completedToday;

        if (!habit.history) habit.history = {};

        if (habit.completedToday) {

            habit.history[todayStr] = true;
            habit.streak++;
            habit.bestStreak = Math.max(habit.bestStreak || 0, habit.streak);

            if (typeof Gamification !== "undefined") {

                Gamification.recordEvent("habit_completed");

            }

        } else {

            delete habit.history[todayStr];
            habit.streak = Math.max(0, habit.streak - 1);

        }

        this.save();
        this.pushHabit(habit);
        this.render();

    },

    todayKey(date){

        const d = date || new Date();

        return Utils.formatDateKey(d);

    },

    /* ==============================
       RENDER
    ============================== */

    render() {

        this.renderList();
        this.renderStats();
        this.renderHeatmap();

        if (typeof Dashboard !== "undefined") {

            Dashboard.refresh();

        }

    },

    renderList(){

        if (!this.list) return;

        if (this.habits.length === 0) {

            this.list.innerHTML = `
                <div class="empty-state">
                    <i class="fa-solid fa-fire"></i>
                    <h3>No Habits Yet</h3>
                    <p>Add your first daily habit.</p>
                </div>
            `;

            return;

        }

        this.list.innerHTML = "";

        this.habits.forEach(habit => {

            this.list.appendChild(this.createCard(habit));

        });

    },

    createCard(habit) {

        const card = document.createElement("div");

        card.className = "habit-card";

        card.innerHTML = `

        <div class="habit-info">
            <h3>${Utils.escapeHtml(habit.name)}</h3>
            <p>🔥 ${habit.streak} day streak &nbsp;•&nbsp; 🏆 Best: ${habit.bestStreak || 0}</p>
        </div>

        <button class="habit-check">
            ${habit.completedToday ? "✅" : "⭕"}
        </button>

        <button class="habit-delete">
            <i class="fa-solid fa-trash"></i>
        </button>

        `;

        card.querySelector(".habit-check").onclick = () => {

            this.toggleHabit(habit.id);

        };

        card.querySelector(".habit-delete").onclick = () => {

            this.deleteHabit(habit.id);

        };

        return card;

    },

    /* ==============================
       STATS
    ============================== */

    computeWeeklyCompletions(){

        const days = [];

        for (let i = 6; i >= 0; i--) {

            const d = new Date();

            d.setDate(d.getDate() - i);

            days.push(this.todayKey(d));

        }

        let count = 0;

        this.habits.forEach(habit => {

            const history = habit.history || {};

            days.forEach(day => {

                if (history[day]) count++;

            });

        });

        return count;

    },

    renderStats(){

        const total = this.habits.length;
        const doneToday = this.habits.filter(h => h.completedToday).length;
        const bestStreak = this.habits.reduce((max, h) => Math.max(max, h.bestStreak || 0), 0);

        const weeklyCompletions = this.computeWeeklyCompletions();
        const weeklyPossible = total * 7;
        const weeklyRate = weeklyPossible === 0 ? 0 : Math.round((weeklyCompletions / weeklyPossible) * 100);

        this.setText("habitStatBestStreak", bestStreak);
        this.setText("habitStatTotal", total);
        this.setText("habitStatWeekRate", weeklyRate + "%");

        /* Daily goal ring */

        const dailyGoal = this.goals.daily || 1;
        const dailyProgress = Math.min(100, Math.round((doneToday / dailyGoal) * 100));

        this.setText("habitDailyGoalText", `${doneToday}/${dailyGoal}`);

        const ring = document.getElementById("habitRingProgress");

        if (ring) {

            const circumference = 283; /* 2 * PI * 45 */
            const offset = circumference - (circumference * dailyProgress) / 100;

            ring.style.strokeDashoffset = offset;

        }

        /* Weekly goal bar */

        const weeklyGoal = this.goals.weekly || 1;
        const weeklyProgress = Math.min(100, Math.round((weeklyCompletions / weeklyGoal) * 100));

        this.setText("habitWeeklyGoalText", `${weeklyCompletions}/${weeklyGoal}`);

        const weeklyFill = document.getElementById("habitWeeklyGoalFill");

        if (weeklyFill) weeklyFill.style.width = weeklyProgress + "%";

    },

    setText(id, text){

        const el = document.getElementById(id);

        if (el) el.textContent = text;

    },

    /* ==============================
       GITHUB-STYLE HEATMAP
       Last 12 weeks (84 days), columns = weeks
    ============================== */

    renderHeatmap(){

        if (!this.heatmap) return;

        const totalHabits = this.habits.length;
        const days = [];

        const WEEKS = 12;
        const totalDays = WEEKS * 7;

        for (let i = totalDays - 1; i >= 0; i--) {

            const d = new Date();

            d.setDate(d.getDate() - i);

            days.push(d);

        }

        this.heatmap.innerHTML = "";
        this.heatmap.style.gridTemplateColumns = `repeat(${WEEKS}, 1fr)`;
        this.heatmap.style.gridAutoFlow = "column";
        this.heatmap.style.gridTemplateRows = "repeat(7, 1fr)";

        days.forEach(day => {

            const key = this.todayKey(day);

            const completedCount = totalHabits === 0
                ? 0
                : this.habits.filter(h => h.history && h.history[key]).length;

            const ratio = totalHabits === 0 ? 0 : completedCount / totalHabits;

            let level = 0;

            if (ratio > 0) level = 1;
            if (ratio >= 0.34) level = 2;
            if (ratio >= 0.67) level = 3;
            if (ratio >= 1) level = 4;

            const cell = document.createElement("div");

            cell.className = `heatmap-cell level-${level}`;
            cell.title = `${day.toDateString()}: ${completedCount}/${totalHabits} habits`;

            this.heatmap.appendChild(cell);

        });

    }

};
