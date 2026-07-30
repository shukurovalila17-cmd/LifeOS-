/* ==========================================================
   LifeOS v1.0
   Main Application Controller
========================================================== */

"use strict";

/* ==========================================================
   DOM
========================================================== */

document.addEventListener("DOMContentLoaded", () => {

    LifeOS.init();

});

/* ==========================================================
   MAIN OBJECT
========================================================== */

const LifeOS = {

    init(){

        this.cacheDOM();

        this.bindEvents();

        this.initializeModules();

        this.showWelcomeToast();

        console.log("✅ LifeOS Initialized");

    },

/* ==========================================================
   CACHE DOM
========================================================== */

    cacheDOM(){

        this.sidebarLinks=document.querySelectorAll(".nav-item");

        this.fab=document.querySelector(".floating-btn");

        this.search=document.querySelector("#globalSearch");

        this.modals=document.querySelectorAll(".modal-overlay");

    },

/* ==========================================================
   EVENTS
========================================================== */

    bindEvents(){

        this.sidebarLinks.forEach(link=>{

            link.addEventListener("click",(e)=>{

                e.preventDefault();

                Router.switchView(link.dataset.view);

            });

        });

        if(this.fab){

            this.fab.addEventListener("click",()=>{

                Modal.open("taskModal");

            });

        }

    },

/* ==========================================================
   MODULES
========================================================== */

    initializeModules(){

        Storage.init();
        Theme.init();
        Dashboard.init();
        Tasks.init();
        Habits.init();
        CalendarModule.init();
        Study.init();
        Wellness.init();
        Analytics.init();
        Settings.init();
        Memories.init();
        Gamification.init();
        SupabaseSync.init();
        UI.init();
        Router.init();
        CommandPalette.init();
    },
      
/* ==========================================================
WELCOME
========================================================== */

    showWelcomeToast(){

        Toast.success("Welcome back to LifeOS ❤️");

    }

}
/* ==========================================================
ROUTER (SPA VIEW SWITCHING)
========================================================== */

const Router={

    defaultView:"dashboard",

    init(){

        this.switchView(this.defaultView);

    },

    switchView(view){

        if(!view) return;

        document.querySelectorAll("[data-view]:not(.nav-item)").forEach(el=>{

            el.style.display = el.dataset.view===view ? "" : "none";

        });

        document.querySelectorAll(".nav-item").forEach(item=>{

            item.classList.toggle("active", item.dataset.view===view);

        });

        const filters=document.querySelector(".task-filters");

        if(filters){

            filters.style.display = view==="tasks" ? "" : "none";

        }

        this.onViewChange(view);

    },

    onViewChange(view){

        if(view==="dashboard" && typeof Dashboard!=="undefined"){

            Dashboard.refresh();

        }

        if(view==="calendar" && typeof CalendarModule!=="undefined"){

            CalendarModule.renderActive();

        }

        if(view==="analytics" && typeof Analytics!=="undefined"){

            Analytics.refresh();

        }

        if(view==="study" && typeof Study!=="undefined"){

            Study.renderCountdown();
            Study.renderStats();

        }

    }

}
/* ==========================================================
MODAL
========================================================== */

const Modal={

open(id){

const modal=document.getElementById(id);

if(modal){

modal.classList.add("active");

}

},

close(id){

const modal=document.getElementById(id);

if(modal){

modal.classList.remove("active");

}

},

closeAll(){

document.querySelectorAll(".modal-overlay").forEach(modal=>{

modal.classList.remove("active");

});

}

}

/* ==========================================================
UTILS
========================================================== */

const Utils={

formatDate(date){

return new Date(date).toLocaleDateString();

},

/* ==============================
   ESCAPE HTML (Security: XSS protection)
   Used everywhere user-entered text (task titles, habit names,
   memory captions, chat messages, etc.) gets inserted into
   innerHTML, so someone typing e.g. <img onerror=...> can't run
   script in anyone's browser.
============================== */

escapeHtml(str){

    const div = document.createElement("div");

    div.textContent = str === undefined || str === null ? "" : String(str);

    return div.innerHTML;

},

generateID(){

    /* Real UUID v4, so this ID is valid for Postgres "uuid" primary
       key columns (tasks, habits, calendar_events, etc.) without
       needing a server round-trip to get an ID back first. */

    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {

        return crypto.randomUUID();

    }

    /* Fallback for older browsers / non-secure (http, non-localhost)
       contexts where crypto.randomUUID doesn't exist. */

    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {

        const r = (Math.random() * 16) | 0;
        const v = c === "x" ? r : (r & 0x3) | 0x8;

        return v.toString(16);

    });

},

/* ==============================
   IMAGE COMPRESSION (shared by Memories + Chat)
   Downscales/re-encodes an uploaded image file so it doesn't
   bloat localStorage or hit Firestore's 1MB per-document limit.
============================== */

compressImage(file, maxWidth = 1000, quality = 0.75){

    return new Promise((resolve) => {

        const reader = new FileReader();

        reader.onload = (e) => {

            const img = new Image();

            img.onload = () => {

                const scale = Math.min(1, maxWidth / img.width);
                const canvas = document.createElement("canvas");

                canvas.width = img.width * scale;
                canvas.height = img.height * scale;

                const ctx = canvas.getContext("2d");
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

                resolve(canvas.toDataURL("image/jpeg", quality));

            };

            img.onerror = () => resolve(e.target.result);

            img.src = e.target.result;

        };

        reader.onerror = () => resolve("");
        reader.readAsDataURL(file);

    });

},

today(){

/* NOTE: toISOString() converts to UTC first, which shifts the
   date by a day for part of the night in positive UTC offsets
   (e.g. Uzbekistan, UTC+5) - always build the key from local
   date parts instead. */

return this.formatDateKey(new Date());

},

formatDateKey(date){

const year=date.getFullYear();
const month=String(date.getMonth()+1).padStart(2,"0");
const day=String(date.getDate()).padStart(2,"0");

return `${year}-${month}-${day}`;

}

}
/* ==========================================================
TOAST
========================================================== */

const Toast = {

    container: null,

    getContainer(){

        if (!this.container) {

            this.container = document.getElementById("toastContainer");

        }

        return this.container;

    },

    icons: {
        success: "fa-circle-check",
        warning: "fa-triangle-exclamation",
        error: "fa-circle-xmark"
    },

    show(message, type){

        console.log(message);

        const container = this.getContainer();

        if (!container) return;

        const toast = document.createElement("div");

        toast.className = "toast " + type;

        toast.innerHTML =
            `<i class="fa-solid ${this.icons[type] || "fa-circle-info"}"></i>` +
            `<span>${Utils.escapeHtml(message)}</span>`;

        container.appendChild(toast);

        setTimeout(() => {

            toast.remove();

        }, 3000);

    },

    success(message){

        this.show(message, "success");

    },

    warning(message){

        this.show(message, "warning");

    },

    error(message){

        this.show(message, "error");

    }

};

/* ==========================================================
   PWA - SERVICE WORKER REGISTRATION (Premium: Offline Mode)

   This silently does nothing if service workers aren't
   supported in this context (e.g. when opening index.html
   directly as a file:// path - browsers only allow service
   workers over https:// or http://localhost). To actually
   get offline support, host this folder with a real server.
========================================================== */

if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {

    window.addEventListener("load", () => {

        navigator.serviceWorker.register("sw.js").catch(() => {

            /* Silently ignore - offline mode just won't be available here */

        });

    });

}
