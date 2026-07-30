"use strict";

/* ==========================================================
   LifeOS - Analytics Module (Phase 6)
   Weekly/Monthly/Yearly charts, Trends, combined Activity
   Heatmap, and a simple rule-based Prediction.
========================================================== */

const Analytics = {

    range: "week",

    rangeTabs: null,
    heatmap: null,
    trendGrid: null,
    predictionEl: null,

    init(){

        this.cacheDOM();
        this.bindEvents();

        Charts.renderRangeChart("weeklyChart", this.range);

        this.renderTrends();
        this.renderHeatmap();
        this.renderPrediction();

        console.log("✅ Analytics Loaded");

    },

    cacheDOM(){

        this.rangeTabs = document.querySelectorAll(".analytics-range-tab");
        this.heatmap = document.getElementById("analyticsHeatmap");
        this.trendGrid = document.getElementById("analyticsTrendGrid");
        this.predictionEl = document.getElementById("analyticsPrediction");

    },

    bindEvents(){

        this.rangeTabs.forEach(tab => {

            tab.addEventListener("click", () => {

                this.range = tab.dataset.analyticsRange;

                this.rangeTabs.forEach(t => t.classList.toggle("active", t === tab));

                Charts.renderRangeChart("weeklyChart", this.range);

            });

        });

    },

    /* ==============================
       REFRESH (called by Router on
       every visit to the Analytics view)
    ============================== */

    refresh(){

        Charts.renderRangeChart("weeklyChart", this.range);

        this.renderTrends();
        this.renderHeatmap();
        this.renderPrediction();

    },

    /* ==========================================================
       TRENDS
       Compares this week vs last week for tasks, habits, study
    ========================================================== */

    dayKey(date){

        return Utils.formatDateKey(date);

    },

    percentChange(current, previous){

        if (previous === 0) return current === 0 ? 0 : 100;

        return Math.round(((current - previous) / previous) * 100);

    },

    computeTasksCompletedInRange(start, end){

        const tasks = (Storage.get("tasks") || []).filter(t => !t.archived);

        return tasks.filter(t => {

            if (!t.completed) return false;

            const d = new Date(t.createdAt);

            return d >= start && d < end;

        }).length;

    },

    computeHabitsRateInRange(start, end){

        const habits = Storage.get("habits") || [];

        if (habits.length === 0) return 0;

        let possible = 0;
        let done = 0;

        for (let d = new Date(start); d < end; d.setDate(d.getDate() + 1)) {

            const key = this.dayKey(d);

            habits.forEach(h => {

                possible++;

                if (h.history && h.history[key]) done++;

            });

        }

        return possible === 0 ? 0 : Math.round((done / possible) * 100);

    },

    computeStudyMinutesInRange(start, end){

        const study = Storage.get("study") || [];

        return study
            .filter(s => {
                const d = new Date(s.createdAt);
                return d >= start && d < end;
            })
            .reduce((sum, s) => sum + (s.minutes || 0), 0);

    },

    renderTrends(){

        if (!this.trendGrid) return;

        const now = new Date();

        const thisWeekStart = new Date(now);
        thisWeekStart.setDate(now.getDate() - 6);
        thisWeekStart.setHours(0, 0, 0, 0);

        const lastWeekStart = new Date(thisWeekStart);
        lastWeekStart.setDate(lastWeekStart.getDate() - 7);

        const tasksThis = this.computeTasksCompletedInRange(thisWeekStart, new Date(now.getTime() + 86400000));
        const tasksLast = this.computeTasksCompletedInRange(lastWeekStart, thisWeekStart);

        const habitsThis = this.computeHabitsRateInRange(thisWeekStart, new Date(now.getTime() + 86400000));
        const habitsLast = this.computeHabitsRateInRange(lastWeekStart, thisWeekStart);

        const studyThis = this.computeStudyMinutesInRange(thisWeekStart, new Date(now.getTime() + 86400000));
        const studyLast = this.computeStudyMinutesInRange(lastWeekStart, thisWeekStart);

        const metrics = [
            {
                label: "Tasks Completed",
                icon: "fa-list-check",
                current: tasksThis,
                change: this.percentChange(tasksThis, tasksLast),
                suffix: ""
            },
            {
                label: "Habit Completion",
                icon: "fa-fire",
                current: habitsThis,
                change: this.percentChange(habitsThis, habitsLast),
                suffix: "%"
            },
            {
                label: "Study Time",
                icon: "fa-book",
                current: (studyThis / 60).toFixed(1),
                change: this.percentChange(studyThis, studyLast),
                suffix: "h"
            }
        ];

        this.trendGrid.innerHTML = metrics.map(m => {

            const direction = m.change > 0 ? "up" : (m.change < 0 ? "down" : "flat");
            const arrow = direction === "up" ? "▲" : (direction === "down" ? "▼" : "•");

            return `
                <div class="trend-card">
                    <i class="fa-solid ${m.icon}"></i>
                    <h3>${m.current}${m.suffix}</h3>
                    <p>${m.label}</p>
                    <span class="trend-badge ${direction}">${arrow} ${Math.abs(m.change)}%</span>
                </div>
            `;

        }).join("");

    },

    /* ==========================================================
       ACTIVITY HEATMAP (Tasks + Habits + Study combined)
    ========================================================== */

    renderHeatmap(){

        if (!this.heatmap) return;

        const WEEKS = 12;
        const totalDays = WEEKS * 7;

        const tasks = (Storage.get("tasks") || []).filter(t => !t.archived && t.completed);
        const habits = Storage.get("habits") || [];
        const study = Storage.get("study") || [];

        this.heatmap.innerHTML = "";
        this.heatmap.style.gridTemplateColumns = `repeat(${WEEKS}, 1fr)`;
        this.heatmap.style.gridAutoFlow = "column";
        this.heatmap.style.gridTemplateRows = "repeat(7, 1fr)";

        for (let i = totalDays - 1; i >= 0; i--) {

            const day = new Date();
            day.setDate(day.getDate() - i);

            const key = this.dayKey(day);

            let score = 0;

            if (tasks.some(t => new Date(t.createdAt).toDateString() === day.toDateString())) score++;

            const habitsToday = habits.filter(h => h.history && h.history[key]).length;

            if (habits.length > 0 && habitsToday > 0) {

                score += habitsToday / habits.length;

            }

            if (study.some(s => new Date(s.createdAt).toDateString() === day.toDateString())) score++;

            let level = 0;

            if (score > 0) level = 1;
            if (score >= 1) level = 2;
            if (score >= 2) level = 3;
            if (score >= 2.5) level = 4;

            const cell = document.createElement("div");

            cell.className = `heatmap-cell level-${level}`;
            cell.title = day.toDateString();

            this.heatmap.appendChild(cell);

        }

    },

    /* ==========================================================
       PREDICTION (simple rule-based projection - not real ML)
    ========================================================== */

    renderPrediction(){

        if (!this.predictionEl) return;

        const now = new Date();

        const weekStart = new Date(now);
        weekStart.setDate(now.getDate() - now.getDay());
        weekStart.setHours(0, 0, 0, 0);

        const daysElapsed = now.getDay() + 1;
        const daysRemaining = 7 - daysElapsed;

        const completedSoFar = this.computeTasksCompletedInRange(weekStart, new Date(now.getTime() + 86400000));

        const dailyAvg = daysElapsed === 0 ? 0 : completedSoFar / daysElapsed;
        const projectedTotal = Math.round(completedSoFar + (dailyAvg * daysRemaining));

        const habits = Storage.get("habits") || [];
        const habitsDoneToday = habits.filter(h => h.completedToday).length;
        const habitConsistency = habits.length === 0 ? 0 : Math.round((habitsDoneToday / habits.length) * 100);

        let message;

        if (completedSoFar === 0 && habits.length === 0) {

            message = "Start completing tasks and habits to unlock weekly predictions.";

        } else {

            message = `At your current pace (~${dailyAvg.toFixed(1)} tasks/day), you're on track for about `
                + `${projectedTotal} completed tasks this week. `;

            if (habits.length > 0) {

                message += habitConsistency >= 70
                    ? "Your habit consistency is strong — keep it up! 🔥"
                    : "Try to keep your habit streaks going for a stronger week.";

            }

        }

        this.predictionEl.textContent = message;

    }

};
