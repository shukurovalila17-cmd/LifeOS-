"use strict";

/* ==========================================================
   LifeOS - Dashboard Module

   Owns the whole "Dashboard" view: greeting, date, quote,
   productivity ring, stats, AI summary card, quick actions
   and the Today's Tasks / Today's Habits mini widgets.
========================================================== */

const QUOTES = [
    "Success doesn't come from what you do occasionally. It comes from what you do consistently.",
    "Small progress every day leads to big results.",
    "Discipline is choosing between what you want now and what you want most.",
    "The secret of getting ahead is getting started.",
    "Well done is better than well said.",
    "Don't watch the clock; do what it does. Keep going.",
    "Focus on being productive instead of busy.",
    "A little progress each day adds up to big results.",
    "You don't have to be great to start, but you have to start to be great.",
    "Motivation gets you going, but discipline keeps you growing."
];

const Dashboard = {

    init(){

        this.syncProfile();
        this.renderDate();
        this.bindQuickActions();
        this.refresh();

        console.log("✅ Dashboard Loaded");

    },

    /* ==============================
       REFRESH
       Called on init and whenever tasks/habits change,
       so every Dashboard widget stays current.
    ============================== */

    refresh(){

        this.renderGreeting();
        this.renderQuote();
        this.renderStats();
        this.renderAISummary();
        this.renderTodayTasks();
        this.renderTodayHabits();

        if (typeof CalendarModule !== "undefined") {

            CalendarModule.renderMiniPreview();

        }

        if (typeof Charts !== "undefined") {

            Charts.renderWeeklyChart("dashboardWeeklyChart");

        }

    },

    /* ==============================
       PROFILE SYNC
    ============================== */

    syncProfile(){

        const profile = Storage.get("profile");

        if (!profile) return;

        const nameEl = document.getElementById("profileName");
        const avatarEl = document.getElementById("profileAvatar");

        if (nameEl && profile.name) {

            nameEl.textContent = profile.name;

        }

        if (avatarEl && profile.avatar) {

            avatarEl.src = profile.avatar;

        }

    },

    /* ==============================
       DATE / GREETING
    ============================== */

    renderDate(){

        const dayEl = document.getElementById("currentDay");
        const dateEl = document.getElementById("currentDate");

        const now = new Date();

        if (dayEl) {

            dayEl.textContent = now.toLocaleDateString(undefined, { weekday: "long" });

        }

        if (dateEl) {

            dateEl.textContent = now.toLocaleDateString(undefined, {
                month: "long",
                day: "numeric",
                year: "numeric"
            });

        }

    },

    getGreetingWord(){

        const hour = new Date().getHours();

        if (hour < 12) return "Good Morning";
        if (hour < 18) return "Good Afternoon";

        return "Good Evening";

    },

    renderGreeting(){

        const profile = Storage.get("profile") || {};
        const name = profile.name || "Guest";
        const word = this.getGreetingWord();

        const greetingText = document.getElementById("greetingText");
        const greetingName = document.getElementById("greetingName");

        if (greetingText) greetingText.textContent = word + ",";
        if (greetingName) greetingName.textContent = name + " 👋";

    },

    /* ==============================
       QUOTE OF THE DAY
       Deterministic - same quote all day, changes daily.
    ============================== */

    renderQuote(){

        const quoteEl = document.getElementById("dailyQuote");

        if (!quoteEl) return;

        const start = new Date(new Date().getFullYear(), 0, 0);
        const diff = new Date() - start;
        const dayOfYear = Math.floor(diff / 86400000);

        const quote = QUOTES[dayOfYear % QUOTES.length];

        quoteEl.textContent = `"${quote}"`;

    },

    /* ==============================
       STATS
    ============================== */

    computeTaskStats(){

        const tasks = (Storage.get("tasks") || []).filter(t => !t.archived);
        const total = tasks.length;
        const completed = tasks.filter(t => t.completed).length;
        const pending = total - completed;
        const progress = total === 0 ? 0 : Math.round((completed / total) * 100);

        return { total, completed, pending, progress };

    },

    computeHabitStats(){

        const habits = Storage.get("habits") || [];
        const total = habits.length;
        const doneToday = habits.filter(h => h.completedToday).length;
        const currentStreak = habits.reduce((max, h) => Math.max(max, h.streak || 0), 0);
        const bestStreak = habits.reduce((max, h) => Math.max(max, h.bestStreak || h.streak || 0), 0);
        const progress = total === 0 ? 0 : Math.round((doneToday / total) * 100);

        return { total, doneToday, currentStreak, bestStreak, progress };

    },

    computeProductivityScore(){

        const taskStats = this.computeTaskStats();
        const habitStats = this.computeHabitStats();

        if (taskStats.total === 0 && habitStats.total === 0) return 0;

        if (taskStats.total === 0) return habitStats.progress;
        if (habitStats.total === 0) return taskStats.progress;

        return Math.round((taskStats.progress + habitStats.progress) / 2);

    },

    renderStats(){

        const taskStats = this.computeTaskStats();
        const habitStats = this.computeHabitStats();
        const score = this.computeProductivityScore();

        this.setText("todayScoreValue", score + "%");
        this.setText("todayScore", score + "%");
        this.setText("currentStreak", habitStats.currentStreak + " Days");
        this.setText("bestStreak", habitStats.bestStreak + " Days");

        /* Progress ring: circumference = 2 * PI * r (r=70) ~= 440 */
        const ring = document.getElementById("ringProgress");

        if (ring) {

            const circumference = 440;
            const offset = circumference - (circumference * score) / 100;

            ring.style.strokeDashoffset = offset;

        }

        /* Study / Water / Sleep - populated once those modules log data.
           Until then we show honest zero-state values instead of fake numbers. */

        const study = Storage.get("study") || [];
        const water = Storage.get("water") || [];
        const sleep = Storage.get("sleep") || [];

        const todayKey = Utils.today();

        const studyMinutesToday = study
            .filter(s => {
                const entryKey = s.date || (s.createdAt ? Utils.formatDateKey(new Date(s.createdAt)) : "");
                return entryKey === todayKey;
            })
            .reduce((sum, s) => sum + (s.minutes || 0), 0);

        const waterTodayMl = water
            .filter(w => (w.date || "") === todayKey)
            .reduce((sum, w) => sum + (w.amount || 0), 0);

        const sleepToday = sleep
            .filter(s => (s.date || "") === todayKey)
            .reduce((sum, s) => sum + (s.hours || 0), 0);

        this.setText("studyHours", (studyMinutesToday / 60).toFixed(1) + " h");
        this.setText("waterValue", (waterTodayMl / 1000).toFixed(1) + "L");
        this.setText("sleepHours", sleepToday.toFixed(1) + " h");

    },

    setText(id, text){

        const el = document.getElementById(id);

        if (el) el.textContent = text;

    },

    /* ==============================
       AI SUMMARY (rule-based for now -
       swap in a real API call later)
    ============================== */

    renderAISummary(){

        const greetingEl = document.getElementById("aiSummaryGreeting");
        const statsEl = document.getElementById("aiSummaryStats");
        const suggestionEl = document.getElementById("aiSummarySuggestion");

        const profile = Storage.get("profile") || {};
        const name = profile.name || "Guest";
        const word = this.getGreetingWord();

        if (greetingEl) {

            greetingEl.textContent = `${word}, ${name} 👋`;

        }

        const taskStats = this.computeTaskStats();
        const habitStats = this.computeHabitStats();
        const score = this.computeProductivityScore();

        if (statsEl) {

            statsEl.innerHTML = `
                <span>✔ ${taskStats.completed} Tasks</span>
                <span>✔ ${habitStats.doneToday} Habits</span>
                <span>Productivity ${score}%</span>
            `;

        }

        if (suggestionEl) {

            const ruleBasedText = this.buildSuggestion(taskStats, habitStats);

            suggestionEl.textContent = ruleBasedText;

            if (typeof AI !== "undefined" && AI.hasKey()) {

                const tasks = (Storage.get("tasks") || []).filter(t => !t.archived);

                const highPriorityPending = tasks.find(t => !t.completed && t.priority === "high");

                suggestionEl.textContent = "🤔 Thinking...";

                AI.generateDashboardSuggestion({

                    tasksCompleted: taskStats.completed,
                    tasksPending: taskStats.pending,
                    habitsDone: habitStats.doneToday,
                    habitsTotal: habitStats.total,
                    productivityScore: score,
                    topPendingTask: highPriorityPending ? highPriorityPending.title : ""

                }).then(aiText => {

                    /* If the element no longer exists or was already
                       updated by a newer refresh, don't overwrite it */

                    const stillPresent = document.getElementById("aiSummarySuggestion");

                    if (stillPresent) {

                        stillPresent.textContent = aiText || ruleBasedText;

                    }

                });

            }

        }

    },

    buildSuggestion(taskStats, habitStats){

        const tasks = (Storage.get("tasks") || []).filter(t => !t.archived);

        const highPriorityPending = tasks.find(
            t => !t.completed && t.priority === "high"
        );

        if (highPriorityPending) {

            return `Focus on "${highPriorityPending.title}" - it's high priority.`;

        }

        if (habitStats.total > 0 && habitStats.doneToday < habitStats.total) {

            return `You still have ${habitStats.total - habitStats.doneToday} habit(s) left today.`;

        }

        if (taskStats.pending > 0) {

            return `${taskStats.pending} task(s) left. You've got this.`;

        }

        return "You're all caught up. Great work!";

    },

    /* ==============================
       TODAY'S TASKS (mini)
    ============================== */

    renderTodayTasks(){

        const container = document.getElementById("dashboardTodayTasks");

        if (!container) return;

        const tasks = (Storage.get("tasks") || []).filter(t => !t.archived);
        const todayStr = Utils.today();

        let todayTasks = tasks.filter(t => t.dueDate === todayStr);

        if (todayTasks.length === 0) {

            todayTasks = tasks.filter(t => !t.completed).slice(0, 5);

        }

        if (todayTasks.length === 0) {

            container.innerHTML = `<p class="mini-list-empty">No tasks for today.</p>`;

            return;

        }

        container.innerHTML = "";

        todayTasks.forEach(task => {

            const item = document.createElement("div");

            item.className = "mini-list-item" + (task.completed ? " completed" : "");

            item.innerHTML = `
                <input type="checkbox" ${task.completed ? "checked" : ""}>
                <span>${Utils.escapeHtml(task.title)}</span>
            `;

            item.querySelector("input").onclick = () => {

                Tasks.toggle(task.id);

            };

            container.appendChild(item);

        });

    },

    /* ==============================
       TODAY'S HABITS (mini)
    ============================== */

    renderTodayHabits(){

        const container = document.getElementById("dashboardTodayHabits");

        if (!container) return;

        const habits = Storage.get("habits") || [];

        if (habits.length === 0) {

            container.innerHTML = `<p class="mini-list-empty">No habits yet.</p>`;

            return;

        }

        container.innerHTML = "";

        habits.forEach(habit => {

            const item = document.createElement("div");

            item.className = "mini-list-item" + (habit.completedToday ? " completed" : "");

            item.innerHTML = `
                <input type="checkbox" ${habit.completedToday ? "checked" : ""}>
                <span>${Utils.escapeHtml(habit.name)} 🔥${habit.streak}</span>
            `;

            item.querySelector("input").onclick = () => {

                Habits.toggleHabit(habit.id);

            };

            container.appendChild(item);

        });

    },

    /* ==============================
       QUICK ACTIONS
    ============================== */

    bindQuickActions(){

        document.querySelectorAll("[data-goto-view]").forEach(btn => {

            btn.addEventListener("click", () => {

                if (typeof Router !== "undefined") {

                    Router.switchView(btn.dataset.gotoView);

                }

            });

        });

        const quickAddMemory = document.getElementById("quickAddMemory");

        if (quickAddMemory) {

            quickAddMemory.addEventListener("click", () => {

                Modal.open("memoryModal");

            });

        }

    }

};
