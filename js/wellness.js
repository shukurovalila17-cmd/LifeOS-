"use strict";

/* ==========================================================
   LifeOS - Wellness Module
   Mood, Water Intake, Sleep Tracker
   (Journal was removed and replaced by Team Chat - see chat.js)
========================================================== */

const Wellness = {

    moods: [],
    water: [],
    sleep: [],

    waterGoal: 2000,

    init(){

        this.cacheDOM();
        this.load();
        this.bindEvents();

        this.renderMood();
        this.renderWater();
        this.renderSleep();

        console.log("✅ Wellness Loaded");

    },

    cacheDOM(){

        this.moodButtons = document.querySelectorAll(".mood-list button");

        this.waterCounter = document.getElementById("waterCounter");
        this.addWaterBtn = document.getElementById("addWater");

        this.sleepBedTime = document.getElementById("sleepBedTime");
        this.sleepWakeTime = document.getElementById("sleepWakeTime");
        this.sleepDuration = document.getElementById("sleepDuration");
        this.logSleepBtn = document.getElementById("logSleepBtn");

    },

    load(){

        this.moods = Storage.get("mood") || [];
        this.water = Storage.get("water") || [];
        this.sleep = Storage.get("sleep") || [];

    },

    saveMoods(){ Storage.set("mood", this.moods); },
    saveWater(){ Storage.set("water", this.water); },
    saveSleep(){ Storage.set("sleep", this.sleep); },

    /* ==============================
       Shared helper: find or create
       today's entry in a date-keyed array
    ============================== */

    findToday(list){

        return list.find(e => e.date === Utils.today());

    },

    bindEvents(){

        this.moodButtons.forEach(btn => {

            btn.addEventListener("click", () => {

                this.setMood(btn.dataset.mood);

            });

        });

        if (this.addWaterBtn) {

            this.addWaterBtn.addEventListener("click", () => {

                this.addWater(250);

            });

        }

        if (this.waterCounter) {

            this.waterCounter.style.cursor = "pointer";
            this.waterCounter.title = "Click to change your daily goal";

            this.waterCounter.addEventListener("click", () => {

                const newGoal = prompt("Daily water goal (ml)", this.waterGoal);

                if (!newGoal || isNaN(newGoal)) return;

                this.waterGoal = parseInt(newGoal, 10);

                Storage.set("waterGoal", this.waterGoal);

                if (typeof SupabaseSync !== "undefined") SupabaseSync.pushSetting("waterGoal", this.waterGoal);

                this.renderWater();

            });

        }

        if (this.logSleepBtn) {

            this.logSleepBtn.addEventListener("click", this.promptSleep.bind(this));

        }

    },

    /* ==========================================================
       MOOD - one selection per day
    ========================================================== */

    setMood(mood){

        const today = Utils.today();
        let entry = this.findToday(this.moods);

        if (!entry) {

            entry = { date: today, mood: "" };

            this.moods.push(entry);

        }

        entry.mood = mood;

        this.saveMoods();
        this.renderMood();

        this.pushMood(entry);

        Toast.success("Mood Logged");

    },

    renderMood(){

        const entry = this.findToday(this.moods);

        this.moodButtons.forEach(btn => {

            btn.classList.toggle("selected", !!entry && entry.mood === btn.dataset.mood);

        });

    },

    /* ==========================================================
       WATER INTAKE - accumulates per day
    ========================================================== */

    addWater(amount){

        const today = Utils.today();
        let entry = this.findToday(this.water);

        if (!entry) {

            entry = { date: today, amount: 0, createdAt: Date.now() };

            this.water.push(entry);

        }

        entry.amount += amount;
        entry.createdAt = Date.now();

        this.saveWater();
        this.renderWater();

        this.pushWater(entry);

        if (typeof Dashboard !== "undefined") Dashboard.refresh();

    },

    renderWater(){

        if (!this.waterCounter) return;

        this.waterGoal = Storage.get("waterGoal") || 2000;

        const entry = this.findToday(this.water);
        const amount = entry ? entry.amount : 0;

        this.waterCounter.textContent = `${amount} ml / ${this.waterGoal} ml`;

    },

    /* ==========================================================
       SLEEP TRACKER
    ========================================================== */

    promptSleep(){

        const bedTime = prompt("What time did you go to bed? (HH:MM, 24h)", "23:00");

        if (!bedTime) return;

        const wakeTime = prompt("What time did you wake up? (HH:MM, 24h)", "07:00");

        if (!wakeTime) return;

        const bedMinutes = this.parseTime(bedTime);
        const wakeMinutes = this.parseTime(wakeTime);

        if (bedMinutes === null || wakeMinutes === null) {

            Toast.warning("Please use HH:MM format");

            return;

        }

        /* Sleep usually crosses midnight - if wake time is
           "earlier" in the day than bed time, add 24h */

        let durationMinutes = wakeMinutes - bedMinutes;

        if (durationMinutes <= 0) durationMinutes += 24 * 60;

        const hours = (durationMinutes / 60).toFixed(1);

        const today = Utils.today();
        let entry = this.findToday(this.sleep);

        if (!entry) {

            entry = { date: today };

            this.sleep.push(entry);

        }

        entry.bedTime = bedTime;
        entry.wakeTime = wakeTime;
        entry.hours = parseFloat(hours);

        this.saveSleep();
        this.renderSleep();

        this.pushSleep(entry);

        if (typeof Dashboard !== "undefined") Dashboard.refresh();

        Toast.success("Sleep Logged");

    },

    parseTime(str){

        const match = /^(\d{1,2}):(\d{2})$/.exec(str.trim());

        if (!match) return null;

        const h = parseInt(match[1], 10);
        const m = parseInt(match[2], 10);

        if (h > 23 || m > 59) return null;

        return h * 60 + m;

    },

    renderSleep(){

        const entry = this.findToday(this.sleep);

        if (!entry) {

            if (this.sleepBedTime) this.sleepBedTime.textContent = "--:--";
            if (this.sleepWakeTime) this.sleepWakeTime.textContent = "--:--";
            if (this.sleepDuration) this.sleepDuration.textContent = "-- h";

            return;

        }

        if (this.sleepBedTime) this.sleepBedTime.textContent = entry.bedTime;
        if (this.sleepWakeTime) this.sleepWakeTime.textContent = entry.wakeTime;
        if (this.sleepDuration) this.sleepDuration.textContent = entry.hours + " h";

    },

    /* ==========================================================
       CLOUD SYNC (mood_logs / water_logs / sleep_logs)
    ========================================================== */

    cloudReady(){

        return typeof SupabaseSync !== "undefined" && !!SupabaseSync.currentUser;

    },

    async pushMood(entry){

        if (!this.cloudReady()) return;

        try {

            const { error } = await supabaseClient
                .from("mood_logs")
                .upsert(
                    {
                        user_id: SupabaseSync.currentUser.id,
                        mood: entry.mood,
                        log_date: entry.date
                    },
                    { onConflict: "user_id,log_date" }
                );

            if (error) throw error;

        } catch (err) {

            console.warn("Wellness: failed to sync mood:", err.message);

        }

    },

    async pushWater(entry){

        if (!this.cloudReady()) return;

        try {

            const { error } = await supabaseClient
                .from("water_logs")
                .upsert(
                    {
                        user_id: SupabaseSync.currentUser.id,
                        amount_ml: entry.amount,
                        log_date: entry.date
                    },
                    { onConflict: "user_id,log_date" }
                );

            if (error) throw error;

        } catch (err) {

            console.warn("Wellness: failed to sync water intake:", err.message);

        }

    },

    async pushSleep(entry){

        if (!this.cloudReady()) return;

        try {

            const { error } = await supabaseClient
                .from("sleep_logs")
                .upsert(
                    {
                        user_id: SupabaseSync.currentUser.id,
                        hours: entry.hours,
                        bed_time: entry.bedTime,
                        wake_time: entry.wakeTime,
                        log_date: entry.date
                    },
                    { onConflict: "user_id,log_date" }
                );

            if (error) throw error;

        } catch (err) {

            console.warn("Wellness: failed to sync sleep log:", err.message);

        }

    },

    /* Pull every log from Supabase, merge into the local
       date-keyed arrays (cloud wins on conflict since it's the
       cross-device source of truth), push up anything that only
       exists locally, then listen for live changes so a log
       made on another device shows up here too. */

    async syncFromCloud(){

        if (!this.cloudReady()) return;

        try {

            const [moodRes, waterRes, sleepRes] = await Promise.all([
                supabaseClient.from("mood_logs").select("*").eq("user_id", SupabaseSync.currentUser.id),
                supabaseClient.from("water_logs").select("*").eq("user_id", SupabaseSync.currentUser.id),
                supabaseClient.from("sleep_logs").select("*").eq("user_id", SupabaseSync.currentUser.id)
            ]);

            this.mergeMood(moodRes.data || []);
            this.mergeWater(waterRes.data || []);
            this.mergeSleep(sleepRes.data || []);

            this.renderMood();
            this.renderWater();
            this.renderSleep();

            this.listenToCloud();

        } catch (err) {

            console.warn("Wellness: failed to sync from cloud:", err.message);

        }

    },

    mergeMood(rows){

        const cloudDates = new Set();

        rows.forEach(row => {

            cloudDates.add(row.log_date);

            let entry = this.moods.find(e => e.date === row.log_date);

            if (!entry) {

                entry = { date: row.log_date, mood: "" };
                this.moods.push(entry);

            }

            entry.mood = row.mood;

        });

        this.saveMoods();

        this.moods
            .filter(e => !cloudDates.has(e.date))
            .forEach(e => this.pushMood(e));

    },

    mergeWater(rows){

        const cloudDates = new Set();

        rows.forEach(row => {

            cloudDates.add(row.log_date);

            let entry = this.water.find(e => e.date === row.log_date);

            if (!entry) {

                entry = { date: row.log_date, amount: 0, createdAt: Date.now() };
                this.water.push(entry);

            }

            entry.amount = row.amount_ml;

        });

        this.saveWater();

        this.water
            .filter(e => !cloudDates.has(e.date))
            .forEach(e => this.pushWater(e));

    },

    mergeSleep(rows){

        const cloudDates = new Set();

        rows.forEach(row => {

            cloudDates.add(row.log_date);

            let entry = this.sleep.find(e => e.date === row.log_date);

            if (!entry) {

                entry = { date: row.log_date };
                this.sleep.push(entry);

            }

            entry.hours = row.hours;
            entry.bedTime = row.bed_time;
            entry.wakeTime = row.wake_time;

        });

        this.saveSleep();

        this.sleep
            .filter(e => !cloudDates.has(e.date))
            .forEach(e => this.pushSleep(e));

    },

    listenToCloud(){

        if (this.cloudChannel) return; // already listening

        this.cloudChannel = supabaseClient
            .channel("wellness_changes")
            .on("postgres_changes",
                { event: "*", schema: "public", table: "mood_logs", filter: `user_id=eq.${SupabaseSync.currentUser.id}` },
                async () => {

                    const { data } = await supabaseClient.from("mood_logs").select("*").eq("user_id", SupabaseSync.currentUser.id);
                    this.mergeMood(data || []);
                    this.renderMood();

                }
            )
            .on("postgres_changes",
                { event: "*", schema: "public", table: "water_logs", filter: `user_id=eq.${SupabaseSync.currentUser.id}` },
                async () => {

                    const { data } = await supabaseClient.from("water_logs").select("*").eq("user_id", SupabaseSync.currentUser.id);
                    this.mergeWater(data || []);
                    this.renderWater();

                }
            )
            .on("postgres_changes",
                { event: "*", schema: "public", table: "sleep_logs", filter: `user_id=eq.${SupabaseSync.currentUser.id}` },
                async () => {

                    const { data } = await supabaseClient.from("sleep_logs").select("*").eq("user_id", SupabaseSync.currentUser.id);
                    this.mergeSleep(data || []);
                    this.renderSleep();

                }
            )
            .subscribe();

    }

};
