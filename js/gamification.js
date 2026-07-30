"use strict";

/* ==========================================================
   LifeOS - Gamification Module (Premium: XP, Levels, Achievements)
========================================================== */

const XP_PER_EVENT = {
    task_completed: 10,
    habit_completed: 15,
    pomodoro_completed: 25,
    memory_saved: 5
};

const ACHIEVEMENTS = [
    { id: "first_task", title: "First Steps", desc: "Complete your first task", icon: "fa-flag-checkered",
        check: (s) => s.tasksCompleted >= 1 },
    { id: "tasks_10", title: "Getting Things Done", desc: "Complete 10 tasks", icon: "fa-list-check",
        check: (s) => s.tasksCompleted >= 10 },
    { id: "tasks_50", title: "Task Master", desc: "Complete 50 tasks", icon: "fa-trophy",
        check: (s) => s.tasksCompleted >= 50 },
    { id: "first_habit", title: "Building Habits", desc: "Complete a habit for the first time", icon: "fa-seedling",
        check: (s) => s.habitsCompleted >= 1 },
    { id: "habits_50", title: "Habit Master", desc: "Complete habits 50 times", icon: "fa-fire",
        check: (s) => s.habitsCompleted >= 50 },
    { id: "streak_7", title: "Week Warrior", desc: "Reach a 7-day habit streak", icon: "fa-calendar-week",
        check: (s) => s.bestHabitStreak >= 7 },
    { id: "streak_30", title: "Unstoppable", desc: "Reach a 30-day habit streak", icon: "fa-crown",
        check: (s) => s.bestHabitStreak >= 30 },
    { id: "first_pomodoro", title: "Focused", desc: "Complete your first Pomodoro session", icon: "fa-mug-hot",
        check: (s) => s.pomodoroSessions >= 1 },
    { id: "pomodoro_10", title: "Deep Work", desc: "Complete 10 Pomodoro sessions", icon: "fa-brain",
        check: (s) => s.pomodoroSessions >= 10 },
    { id: "first_memory", title: "Memory Keeper", desc: "Save your first memory", icon: "fa-image",
        check: (s) => s.memoriesSaved >= 1 }
];

const XP_PER_LEVEL = 100;

const Gamification = {

    listEl: null,

    init(){

        this.listEl = document.getElementById("achievementsList");

        this.renderLevel();
        this.renderAchievements();

        console.log("✅ Gamification Loaded");

    },

    /* ==============================
       RECORD EVENT
       Called by Tasks/Habits/Study/Memories when something
       XP-worthy happens.
    ============================== */

    recordEvent(type){

        const xpGain = XP_PER_EVENT[type];

        if (!xpGain) return;

        const stats = Storage.get("lifetimeStats") || {
            tasksCompleted: 0, habitsCompleted: 0, pomodoroSessions: 0, memoriesSaved: 0
        };

        const statKey = {
            task_completed: "tasksCompleted",
            habit_completed: "habitsCompleted",
            pomodoro_completed: "pomodoroSessions",
            memory_saved: "memoriesSaved"
        }[type];

        stats[statKey] = (stats[statKey] || 0) + 1;

        Storage.set("lifetimeStats", stats);

        this.addXP(xpGain);
        this.checkAchievements();

        if (typeof SupabaseSync !== "undefined") {

            SupabaseSync.pushStats();

        }

    },

    addXP(amount){

        const currentXP = Storage.get("xp") || 0;
        const previousLevel = this.levelFor(currentXP);

        const newXP = currentXP + amount;

        Storage.set("xp", newXP);

        const newLevel = this.levelFor(newXP);

        Toast.success(`+${amount} XP`);

        if (newLevel > previousLevel) {

            Toast.success(`🎉 Level Up! You're now Level ${newLevel}`);

        }

        this.renderLevel();

    },

    levelFor(xp){

        return Math.floor(xp / XP_PER_LEVEL) + 1;

    },

    renderLevel(){

        const xp = Storage.get("xp") || 0;
        const level = this.levelFor(xp);
        const xpIntoLevel = xp % XP_PER_LEVEL;

        const levelText = document.getElementById("levelText");
        const xpText = document.getElementById("xpText");
        const xpBarFill = document.getElementById("xpBarFill");

        if (levelText) levelText.textContent = "Level " + level;
        if (xpText) xpText.textContent = `${xpIntoLevel} / ${XP_PER_LEVEL} XP`;
        if (xpBarFill) xpBarFill.style.width = xpIntoLevel + "%";

    },

    /* ==============================
       ACHIEVEMENTS
    ============================== */

    getLiveStats(){

        const lifetime = Storage.get("lifetimeStats") || {
            tasksCompleted: 0, habitsCompleted: 0, pomodoroSessions: 0, memoriesSaved: 0
        };

        const habits = Storage.get("habits") || [];
        const bestHabitStreak = habits.reduce((max, h) => Math.max(max, h.bestStreak || h.streak || 0), 0);

        return { ...lifetime, bestHabitStreak };

    },

    checkAchievements(){

        const stats = this.getLiveStats();
        const unlocked = Storage.get("unlockedAchievements") || [];

        let changed = false;

        ACHIEVEMENTS.forEach(a => {

            if (!unlocked.includes(a.id) && a.check(stats)) {

                unlocked.push(a.id);
                changed = true;

                Toast.success(`🏆 Achievement Unlocked: ${a.title}`);
                this.pushAchievement(a.id);

            }

        });

        if (changed) {

            Storage.set("unlockedAchievements", unlocked);
            this.renderAchievements();

        }

    },

    /* ==============================
       CLOUD SYNC (unlocked_achievements table)
    ============================== */

    async syncFromCloud(){

        if (typeof SupabaseSync === "undefined" || !SupabaseSync.currentUser) return;

        try {

            const { data, error } = await supabaseClient
                .from("unlocked_achievements")
                .select("achievement_id")
                .eq("user_id", SupabaseSync.currentUser.id);

            if (error) throw error;

            const cloudIds = (data || []).map(row => row.achievement_id);
            const localIds = Storage.get("unlockedAchievements") || [];

            const merged = Array.from(new Set([...localIds, ...cloudIds]));

            if (merged.length !== localIds.length) {

                Storage.set("unlockedAchievements", merged);
                this.renderAchievements();

            }

            // Push any achievement unlocked locally but not yet in the cloud
            localIds
                .filter(id => !cloudIds.includes(id))
                .forEach(id => this.pushAchievement(id));

        } catch (err) {

            console.warn("Gamification: failed to sync achievements from cloud:", err.message);

        }

    },

    async pushAchievement(achievementId){

        if (typeof SupabaseSync === "undefined" || !SupabaseSync.currentUser) return;

        try {

            const { error } = await supabaseClient
                .from("unlocked_achievements")
                .upsert(
                    { user_id: SupabaseSync.currentUser.id, achievement_id: achievementId },
                    { onConflict: "user_id,achievement_id" }
                );

            if (error) throw error;

        } catch (err) {

            console.warn(`Gamification: failed to sync achievement "${achievementId}":`, err.message);

        }

    },

    renderAchievements(){

        if (!this.listEl) return;

        const unlocked = Storage.get("unlockedAchievements") || [];

        this.listEl.innerHTML = ACHIEVEMENTS.map(a => {

            const isUnlocked = unlocked.includes(a.id);

            return `
                <div class="achievement-badge ${isUnlocked ? "unlocked" : "locked"}" title="${a.desc}">
                    <i class="fa-solid ${a.icon}"></i>
                    <span>${a.title}</span>
                </div>
            `;

        }).join("");

    },

    /* ==============================
       REFRESH (called after data changes)
    ============================== */

    refresh(){

        this.checkAchievements();
        this.renderLevel();

    }

};
