"use strict";

/* ==========================================================
   LifeOS - Supabase Cloud Sync Module
   
   - Guards index.html: redirects to login if not signed in
   - Manages auth state and user session
   - Pushes user stats to shared leaderboard
   - Renders live leaderboard with Realtime
   - Syncs settings across devices
   - Coordinates module cloud sync
========================================================== */

const SupabaseSync = {

    currentUser: null,
    currentUserRole: "user",
    leaderboardUnsubscribe: null,

    async init() {
        // Get initial session
        const { data: { session } } = await supabaseClient.auth.getSession();

        if (!session) {
            window.location.href = "login.html";
            return;
        }

        this.currentUser = session.user;

        // Listen to auth state changes
        supabaseClient.auth.onAuthStateChange((event, session) => {
            if (event === 'SIGNED_OUT' || !session) {
                window.location.href = "login.html";
            } else if (event === 'SIGNED_IN') {
                this.currentUser = session.user;
            }
        });

        await this.loadProfile();
        await this.loadRole();
        this.checkEmailVerification();
        this.bindLogout();
        await this.pushStats();
        this.listenToLeaderboard();

        // Sync all modules that have cloud sync
        if (typeof Tasks !== "undefined") Tasks.syncFromCloud();
        if (typeof Habits !== "undefined") Habits.syncFromCloud();
        if (typeof Study !== "undefined") Study.syncNotesFromCloud();
        if (typeof Study !== "undefined") Study.syncStudyFromCloud();
        if (typeof Chat !== "undefined") Chat.init();
        if (typeof Memories !== "undefined") Memories.syncFromCloud();
        if (typeof CalendarModule !== "undefined") CalendarModule.syncFromCloud();
        if (typeof Gamification !== "undefined") Gamification.syncFromCloud();
        if (typeof Wellness !== "undefined") Wellness.syncFromCloud();

        this.syncSettingsFromCloud();

        console.log("✅ Supabase Sync initialized");
    },

    /* ==============================
       LOAD USER PROFILE
    ============================== */

    async loadProfile() {
        if (!this.currentUser) return;

        try {
            const { data, error } = await supabaseClient
                .from('profiles')
                .select('*')
                .eq('id', this.currentUser.id)
                .single();

            if (error) throw error;

            // Sync profile name with localStorage
            if (data && data.name) {
                const profile = Storage.get("profile") || {};
                
                if (profile.name !== data.name) {
                    profile.name = data.name;
                    Storage.set("profile", profile);

                    if (typeof Dashboard !== "undefined") {
                        Dashboard.syncProfile();
                        Dashboard.renderGreeting();
                    }
                }
            }

        } catch (err) {
            console.warn("Could not load profile:", err.message);
        }
    },

    /* ==============================
       LOAD USER ROLE
    ============================== */

    async loadRole() {
        if (!this.currentUser) return;

        try {
            // Subscribe to role changes
            supabaseClient
                .channel('profile_role_changes')
                .on('postgres_changes',
                    {
                        event: 'UPDATE',
                        schema: 'public',
                        table: 'profiles',
                        filter: `id=eq.${this.currentUser.id}`
                    },
                    (payload) => {
                        if (payload.new && payload.new.role) {
                            this.currentUserRole = payload.new.role;
                            console.log("Role updated:", this.currentUserRole);
                        }
                    }
                )
                .subscribe();

            // Load initial role
            const { data, error } = await supabaseClient
                .from('profiles')
                .select('role')
                .eq('id', this.currentUser.id)
                .single();

            if (error) throw error;

            if (data && data.role) {
                this.currentUserRole = data.role;
            }

        } catch (err) {
            console.warn("Could not load role:", err.message);
        }
    },

    /* ==============================
       EMAIL VERIFICATION BANNER
    ============================== */

    checkEmailVerification() {
        const banner = document.getElementById("verifyEmailBanner");

        if (!banner) return;

        // Show/hide banner based on verification status
        const isVerified = this.currentUser.email_confirmed_at !== null;
        banner.style.display = isVerified ? "none" : "flex";

        // Bind resend button
        const resendBtn = document.getElementById("resendVerificationBtn");

        if (resendBtn && !resendBtn.dataset.bound) {
            resendBtn.dataset.bound = "true";

            resendBtn.addEventListener("click", async () => {
                try {
                    const { error } = await supabaseClient.auth.resend({
                        type: 'signup',
                        email: this.currentUser.email
                    });

                    if (error) throw error;

                    if (typeof Toast !== "undefined") {
                        Toast.success("Verification email sent - check your inbox");
                    } else {
                        alert("Verification email sent - check your inbox");
                    }

                } catch (err) {
                    if (typeof Toast !== "undefined") {
                        Toast.error(err.message);
                    } else {
                        alert(err.message);
                    }
                }
            });
        }
    },

    /* ==============================
       BIND LOGOUT BUTTON
    ============================== */

    bindLogout() {
        const btn = document.getElementById("logoutBtn");

        if (btn) {
            btn.addEventListener("click", async () => {
                if (confirm("Log out of LifeOS?")) {
                    if (typeof SupabaseAuth !== "undefined") {
                        await SupabaseAuth.logout();
                    } else {
                        await supabaseClient.auth.signOut();
                        window.location.href = "login.html";
                    }
                }
            });
        }
    },

    /* ==============================
       PUSH USER STATS TO LEADERBOARD
    ============================== */

    async pushStats() {
        if (!this.currentUser) return;

        try {
            const profile = Storage.get("profile") || {};
            const xp = Storage.get("xp") || 0;
            const level = typeof Gamification !== "undefined" 
                ? Gamification.levelFor(xp) 
                : Math.floor(xp / 100) + 1;
            
            const lifetime = Storage.get("lifetimeStats") || {};
            const unlocked = Storage.get("unlockedAchievements") || [];
            const habits = Storage.get("habits") || [];
            const bestHabitStreak = habits.reduce((max, h) => 
                Math.max(max, h.bestStreak || h.streak || 0), 0);

            const { error } = await supabaseClient
                .from('leaderboard')
                .upsert({
                    user_id: this.currentUser.id,
                    name: profile.name || this.currentUser.user_metadata?.name || "Anonymous",
                    xp: xp,
                    level: level,
                    tasks_completed: lifetime.tasksCompleted || 0,
                    habits_completed: lifetime.habitsCompleted || 0,
                    pomodoro_sessions: lifetime.pomodoroSessions || 0,
                    best_habit_streak: bestHabitStreak,
                    achievements_count: unlocked.length
                });

            if (error) throw error;

        } catch (err) {
            console.warn("Failed to push stats to leaderboard:", err.message);
        }
    },

    /* ==============================
       LISTEN TO LEADERBOARD (Real-time)
    ============================== */

    listenToLeaderboard() {
        const listEl = document.getElementById("leaderboardList");
        const statusEl = document.getElementById("leaderboardStatus");

        if (!listEl) return;

        // Unsubscribe from previous
        if (this.leaderboardUnsubscribe) {
            this.leaderboardUnsubscribe();
        }

        // Initial load
        this.loadLeaderboard();

        // Subscribe to changes
        const channel = supabaseClient
            .channel('leaderboard_changes')
            .on('postgres_changes',
                {
                    event: '*',
                    schema: 'public',
                    table: 'leaderboard'
                },
                () => {
                    this.loadLeaderboard();
                }
            )
            .subscribe((status) => {
                if (statusEl) {
                    statusEl.textContent = status === 'SUBSCRIBED' ? 'Live' : 'Offline';
                }
            });

        this.leaderboardUnsubscribe = () => {
            supabaseClient.removeChannel(channel);
        };
    },

    async loadLeaderboard() {
        const listEl = document.getElementById("leaderboardList");

        if (!listEl) return;

        try {
            const { data, error } = await supabaseClient
                .from('leaderboard')
                .select('*')
                .order('xp', { ascending: false })
                .limit(50);

            if (error) throw error;

            this.renderLeaderboard(data);

        } catch (err) {
            console.warn("Failed to load leaderboard:", err.message);

            listEl.innerHTML = `
                <div class="empty-state">
                    <i class="fa-solid fa-wifi"></i>
                    <h3>Can't reach the leaderboard</h3>
                    <p>Check your internet connection.</p>
                </div>
            `;
        }
    },

    renderLeaderboard(data) {
        const listEl = document.getElementById("leaderboardList");

        if (!listEl) return;

        if (!data || data.length === 0) {
            listEl.innerHTML = `
                <div class="empty-state">
                    <i class="fa-solid fa-ranking-star"></i>
                    <h3>No one on the board yet</h3>
                    <p>Complete a task or habit to appear here.</p>
                </div>
            `;
            return;
        }

        const medals = ["🥇", "🥈", "🥉"];

        listEl.innerHTML = data.map((entry, i) => {
            const isMe = this.currentUser && entry.user_id === this.currentUser.id;

            return `
                <div class="leaderboard-row ${isMe ? "me" : ""}">
                    <span class="lb-rank">${medals[i] || "#" + (i + 1)}</span>
                    <span class="lb-name">${Utils.escapeHtml(entry.name || "Anonymous")}${isMe ? " (You)" : ""}</span>
                    <span class="lb-level">Lvl ${entry.level || 1}</span>
                    <span class="lb-stat"><i class="fa-solid fa-list-check"></i> ${entry.tasks_completed || 0}</span>
                    <span class="lb-stat"><i class="fa-solid fa-fire"></i> ${entry.best_habit_streak || 0}</span>
                    <span class="lb-xp">${entry.xp || 0} XP</span>
                </div>
            `;
        }).join("");
    },

    /* ==============================
       CLOUD SYNC - SETTINGS
    ============================== */

    cloudReady() {
        return typeof SupabaseDB !== "undefined" && !!this.currentUser;
    },

    async pushSetting(key, value) {
        if (!this.cloudReady()) return;

        try {
            const { error } = await supabaseClient
                .from('user_settings')
                .upsert({
                    user_id: this.currentUser.id,
                    key: key,
                    value: value
                });

            if (error) throw error;

        } catch (err) {
            console.warn(`Failed to push setting "${key}":`, err.message);
        }
    },

    syncSettingsFromCloud() {
        if (!this.cloudReady()) return;

        let bootstrapped = false;

        // Subscribe to settings changes
        supabaseClient
            .channel('user_settings_changes')
            .on('postgres_changes',
                {
                    event: '*',
                    schema: 'public',
                    table: 'user_settings',
                    filter: `user_id=eq.${this.currentUser.id}`
                },
                async () => {
                    await this.loadAndSyncSettings();
                }
            )
            .subscribe();

        // Initial load
        this.loadAndSyncSettings();
    },

    async loadAndSyncSettings() {
        try {
            const { data, error } = await supabaseClient
                .from('user_settings')
                .select('*')
                .eq('user_id', this.currentUser.id);

            if (error) throw error;

            if (!data || data.length === 0) {
                // First time - push local settings to cloud
                const habitGoals = Storage.get("habitGoals");
                const waterGoal = Storage.get("waterGoal");
                const profile = Storage.get("profile");

                if (habitGoals) await this.pushSetting('habitGoals', habitGoals);
                if (waterGoal) await this.pushSetting('waterGoal', waterGoal);
                if (profile) await this.pushSetting('profile', profile);

                return;
            }

            // Sync cloud settings to local
            data.forEach(setting => {
                const localValue = Storage.get(setting.key);
                const cloudValue = setting.value;

                if (JSON.stringify(localValue) !== JSON.stringify(cloudValue)) {
                    Storage.set(setting.key, cloudValue);

                    // Update UI based on setting type
                    if (setting.key === 'habitGoals' && typeof Habits !== "undefined") {
                        Habits.goals = cloudValue;
                        Habits.renderStats();
                    }

                    if (setting.key === 'waterGoal' && typeof Wellness !== "undefined") {
                        Wellness.renderWater();
                    }

                    if (setting.key === 'profile' && typeof Dashboard !== "undefined") {
                        Dashboard.syncProfile();
                        Dashboard.renderGreeting();
                    }
                }
            });

        } catch (err) {
            console.warn("Failed to sync settings:", err.message);
        }
    }

};

console.log("✅ Supabase Sync module loaded");
