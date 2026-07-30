"use strict";

/* ==========================================================
   LifeOS - Theme Module (Premium: Dark Mode)
========================================================== */

const Theme = {

    toggleBtn: null,

    init(){

        this.toggleBtn = document.getElementById("darkModeToggle");

        this.apply(Storage.get("profile")?.theme || "light");

        if (this.toggleBtn) {

            this.toggleBtn.addEventListener("click", this.toggle.bind(this));

        }

        console.log("✅ Theme Loaded");

    },

    apply(theme){

        document.body.classList.toggle("dark-theme", theme === "dark");

        if (this.toggleBtn) {

            const icon = this.toggleBtn.querySelector("i");

            if (icon) {

                icon.className = theme === "dark" ? "fa-solid fa-sun" : "fa-solid fa-moon";

            }

        }

    },

    toggle(){

        const profile = Storage.get("profile") || {};
        const newTheme = profile.theme === "dark" ? "light" : "dark";

        profile.theme = newTheme;

        Storage.set("profile", profile);

        if (typeof SupabaseSync !== "undefined") SupabaseSync.pushSetting("profile", profile);

        this.apply(newTheme);

        Toast.success(newTheme === "dark" ? "Dark Mode On" : "Light Mode On");

    }

};
