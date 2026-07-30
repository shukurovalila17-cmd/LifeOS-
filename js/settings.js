"use strict";

/* ==========================================================
   LifeOS - Settings Module

   Handles the Settings view (profile rename, export/import/
   reset backups) plus the quick sidebar rename shortcut.
========================================================== */

const Settings = {

    nameEl: null,

    init(){

        this.cacheDOM();
        this.bindSidebarRename();
        this.bindSettingsView();

        console.log("✅ Settings Loaded");

    },

    cacheDOM(){

        this.nameEl = document.getElementById("profileName");

    },

    /* ==============================
       SIDEBAR QUICK RENAME
    ============================== */

    bindSidebarRename(){

        if (!this.nameEl) return;

        this.nameEl.title = "Click to rename";
        this.nameEl.style.cursor = "pointer";

        this.nameEl.addEventListener("click", () => {

            const current = Storage.get("profile")?.name || "Guest";
            const newName = prompt("Your name", current);

            if (newName === null) return;

            this.saveName(newName);

        });

    },

    /* ==============================
       SETTINGS VIEW
    ============================== */

    bindSettingsView(){

        const nameInput = document.getElementById("settingsName");
        const saveBtn = document.getElementById("settingsSaveProfile");
        const exportBtn = document.getElementById("settingsExport");
        const importInput = document.getElementById("settingsImport");
        const resetBtn = document.getElementById("settingsReset");

        if (nameInput) {

            nameInput.value = Storage.get("profile")?.name || "";

        }

        if (saveBtn) {

            saveBtn.addEventListener("click", () => {

                this.saveName(nameInput?.value || "");

            });

        }

        if (exportBtn) {

            exportBtn.addEventListener("click", () => {

                Storage.exportJSON();
                Toast.success("Backup Exported");

            });

        }

        if (importInput) {

            importInput.addEventListener("change", (e) => {

                const file = e.target.files?.[0];

                if (!file) return;

                if (!confirm("Importing will replace all current data. Continue?")) return;

                Storage.importJSON(file);

            });

        }

        if (resetBtn) {

            resetBtn.addEventListener("click", () => {

                if (!confirm("This will permanently delete all your data. Are you sure?")) return;

                Storage.reset();
                location.reload();

            });

        }

        const exportPdfBtn = document.getElementById("settingsExportPdf");

        if (exportPdfBtn) {

            exportPdfBtn.addEventListener("click", () => {

                if (typeof Router !== "undefined") {

                    Router.switchView("dashboard");

                }

                setTimeout(() => window.print(), 200);

            });

        }

        this.bindAiSettings();

    },

    /* ==============================
       AI SETTINGS (Phase 7)
    ============================== */

    bindAiSettings(){

        const keyInput = document.getElementById("settingsAiKey");
        const saveBtn = document.getElementById("settingsAiSave");
        const testBtn = document.getElementById("settingsAiTest");
        const clearBtn = document.getElementById("settingsAiClear");
        const statusEl = document.getElementById("settingsAiStatus");

        if (!keyInput) return;

        if (typeof AI !== "undefined" && AI.hasKey()) {

            keyInput.value = AI.getKey();
            this.setAiStatus(statusEl, "A key is currently saved.", "neutral");

        }

        if (saveBtn) {

            saveBtn.addEventListener("click", () => {

                const key = keyInput.value.trim();

                if (!key) {

                    Toast.warning("Enter an API key first");
                    return;

                }

                AI.setKey(key);

                this.setAiStatus(statusEl, "Key saved to this browser.", "ok");

                Toast.success("API Key Saved");

            });

        }

        if (testBtn) {

            testBtn.addEventListener("click", async () => {

                this.setAiStatus(statusEl, "Testing connection...", "neutral");

                const result = await AI.testConnection();

                if (result.ok) {

                    this.setAiStatus(statusEl, "✅ Connected successfully.", "ok");

                } else {

                    this.setAiStatus(statusEl, `❌ ${result.error}`, "error");

                }

            });

        }

        if (clearBtn) {

            clearBtn.addEventListener("click", () => {

                AI.clearKey();
                keyInput.value = "";

                this.setAiStatus(statusEl, "Key removed. Dashboard will use rule-based suggestions.", "neutral");

                Toast.success("API Key Removed");

            });

        }

    },

    setAiStatus(el, text, type){

        if (!el) return;

        el.textContent = text;
        el.className = "ai-settings-status " + type;

    },

    saveName(newName){

        const trimmed = (newName || "").trim();

        if (!trimmed) return;

        const profile = Storage.get("profile") || {};

        profile.name = trimmed;

        Storage.set("profile", profile);

        if (this.nameEl) this.nameEl.textContent = trimmed;

        const settingsNameInput = document.getElementById("settingsName");

        if (settingsNameInput) settingsNameInput.value = trimmed;

        if (typeof Dashboard !== "undefined") {

            Dashboard.refresh();
            Dashboard.renderGreeting();

        }

        if (typeof SupabaseSync !== "undefined") {

            SupabaseSync.pushStats();
            SupabaseSync.pushSetting("profile", profile);

        }

        Toast.success("Profile Updated");

    }

};
