"use strict";

/* ==========================================================
   LifeOS - Charts Module (Phase 6: Weekly/Monthly/Yearly)
   Renders task charts. Supports multiple canvases and
   multiple time ranges by keeping one Chart.js instance
   per canvas id.
========================================================== */

const Charts = {

    instances: {},

    init(){

        this.renderRangeChart("weeklyChart", "week");

        console.log("✅ Charts Loaded");

    },

    /* ==============================
       RANGE DATA BUILDERS
    ============================== */

    buildWeekData(){

        const days = [];

        for (let i = 6; i >= 0; i--) {

            const d = new Date();
            d.setDate(d.getDate() - i);
            days.push(d);

        }

        const tasks = (Storage.get("tasks") || []).filter(t => !t.archived);

        const labels = days.map(d => d.toLocaleDateString(undefined, { weekday: "short" }));

        const created = days.map(day =>
            tasks.filter(t => new Date(t.createdAt).toDateString() === day.toDateString()).length
        );

        const completed = days.map(day =>
            tasks.filter(t => new Date(t.createdAt).toDateString() === day.toDateString() && t.completed).length
        );

        return { labels, created, completed };

    },

    buildMonthData(){

        /* Last ~5 weeks, bucketed */

        const tasks = (Storage.get("tasks") || []).filter(t => !t.archived);

        const buckets = [];

        for (let i = 4; i >= 0; i--) {

            const end = new Date();
            end.setDate(end.getDate() - (i * 7));

            const start = new Date(end);
            start.setDate(start.getDate() - 6);

            buckets.push({ start, end, label: `${start.getMonth() + 1}/${start.getDate()}` });

        }

        const labels = buckets.map(b => b.label);

        const created = buckets.map(b =>
            tasks.filter(t => {
                const d = new Date(t.createdAt);
                return d >= b.start && d <= b.end;
            }).length
        );

        const completed = buckets.map(b =>
            tasks.filter(t => {
                const d = new Date(t.createdAt);
                return d >= b.start && d <= b.end && t.completed;
            }).length
        );

        return { labels, created, completed };

    },

    buildYearData(){

        /* Last 12 months */

        const tasks = (Storage.get("tasks") || []).filter(t => !t.archived);

        const months = [];

        for (let i = 11; i >= 0; i--) {

            const d = new Date();
            d.setMonth(d.getMonth() - i);
            months.push(d);

        }

        const labels = months.map(d => d.toLocaleDateString(undefined, { month: "short" }));

        const created = months.map(m =>
            tasks.filter(t => {
                const d = new Date(t.createdAt);
                return d.getMonth() === m.getMonth() && d.getFullYear() === m.getFullYear();
            }).length
        );

        const completed = months.map(m =>
            tasks.filter(t => {
                const d = new Date(t.createdAt);
                return d.getMonth() === m.getMonth() && d.getFullYear() === m.getFullYear() && t.completed;
            }).length
        );

        return { labels, created, completed };

    },

    buildRangeData(range){

        if (range === "month") return this.buildMonthData();
        if (range === "year") return this.buildYearData();

        return this.buildWeekData();

    },

    /* Kept for backward compatibility with older calls */
    buildWeeklyData(){

        return this.buildWeekData();

    },

    /* ==============================
       RENDER
    ============================== */

    renderWeeklyChart(canvasId){

        this.renderRangeChart(canvasId || "weeklyChart", "week");

    },

    renderRangeChart(canvasId, range){

        canvasId = canvasId || "weeklyChart";
        range = range || "week";

        const canvas = document.getElementById(canvasId);

        if (!canvas || typeof Chart === "undefined") return;

        const { labels, created, completed } = this.buildRangeData(range);

        if (this.instances[canvasId]) {

            this.instances[canvasId].destroy();

        }

        this.instances[canvasId] = new Chart(canvas, {

            type: "bar",

            data: {

                labels,

                datasets: [
                    {
                        label: "Created",
                        data: created,
                        backgroundColor: "rgba(255, 111, 165, 0.5)"
                    },
                    {
                        label: "Completed",
                        data: completed,
                        backgroundColor: "rgba(113, 216, 117, 0.8)"
                    }
                ]

            },

            options: {

                responsive: true,
                maintainAspectRatio: false,

                scales: {
                    y: {
                        beginAtZero: true,
                        ticks: { stepSize: 1 }
                    }
                }

            }

        });

    }

};
