"use strict";

/* ==========================================================
   LifeOS - AI Module (Phase 7)

   Optional real AI suggestions via the user's own free Google Gemini API
   key. LifeOS has no backend, so this calls Gemini directly
   from the browser using the key the user enters in Settings.

   IMPORTANT: the key lives ONLY in this browser's
   localStorage (a separate key from the main app data, so it
   is never included in Export Backup / Import Backup). It is
   sent only to Google's Gemini API, straight from the browser. This
   is fine for a personal, single-user local tool - it is NOT
   safe to deploy a build with a key baked in for other people
   to use, since anyone with dev tools could read it.

   If no key is set (or a call fails), every caller falls back
   to the existing rule-based logic - the app works fully
   without this.
========================================================== */

const AI_KEY_STORAGE = "lifeos_gemini_key";

const AI = {

    getKey(){

        return localStorage.getItem(AI_KEY_STORAGE) || "";

    },

    setKey(key){

        localStorage.setItem(AI_KEY_STORAGE, key.trim());

    },

    clearKey(){

        localStorage.removeItem(AI_KEY_STORAGE);

    },

    hasKey(){

        return this.getKey().length > 0;

    },

    /* ==============================
       RAW API CALL (Google Gemini - free tier)
    ============================== */

    async chat(prompt, maxTokens){

        const key = this.getKey();

        if (!key) return { ok: false, error: "No API key set" };

        try {

            const response = await fetch(

                `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${key}`,

                {

                    method: "POST",

                    headers: {
                        "Content-Type": "application/json"
                    },

                    body: JSON.stringify({

                        contents: [{
                            parts: [{
                                text: "You are a concise, encouraging productivity coach inside a personal " +
                                    "dashboard app called LifeOS. Reply in 1-2 short sentences, no markdown, " +
                                    "no preamble.\n\n" + prompt
                            }]
                        }],

                        generationConfig: {
                            maxOutputTokens: maxTokens || 80
                        }

                    })

                }

            );

            if (!response.ok) {

                const errBody = await response.json().catch(() => ({}));

                return { ok: false, error: errBody?.error?.message || `HTTP ${response.status}` };

            }

            const data = await response.json();
            const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();

            if (!text) return { ok: false, error: "Empty response" };

            return { ok: true, text };

        } catch (err) {

            return { ok: false, error: err.message || "Network error" };

        }

    },

    /* ==============================
       TEST CONNECTION
    ============================== */

    async testConnection(){

        return this.chat("Reply with just the word: Connected.", 10);

    },

    /* ==============================
       DASHBOARD SUGGESTION
       Falls back to null on any failure - caller decides
       what to show instead (the existing rule-based text).
    ============================== */

    async generateDashboardSuggestion(context){

        if (!this.hasKey()) return null;

        const prompt = `
Here is today's data from my LifeOS dashboard:
- Tasks completed today: ${context.tasksCompleted}
- Tasks still pending: ${context.tasksPending}
- Habits completed today: ${context.habitsDone} / ${context.habitsTotal}
- Productivity score: ${context.productivityScore}%
${context.topPendingTask ? `- A high priority pending task: "${context.topPendingTask}"` : ""}

Give me one short, specific, encouraging suggestion for what to focus on next.
`.trim();

        const result = await this.chat(prompt, 60);

        return result.ok ? result.text : null;

    }

};
