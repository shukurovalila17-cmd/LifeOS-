"use strict";

/* ==========================================================
   LifeOS - UI Module
   Generic, reusable UI behaviour shared across the app:
   - closing any .modal-overlay by clicking its background
   - closing any open modal with the Escape key
========================================================== */

const UI = {

    init(){

        this.bindOverlayClicks();
        this.bindEscapeKey();
        this.bindShortcuts();

        console.log("✅ UI Loaded");

    },

    /* ==============================
       KEYBOARD SHORTCUTS (Premium)
       Ctrl/Cmd+K is handled separately by CommandPalette.
    ============================== */

    bindShortcuts(){

        document.addEventListener("keydown", (e) => {

            const tag = (e.target.tagName || "").toLowerCase();
            const isTyping = tag === "input" || tag === "textarea" || e.target.isContentEditable;

            if (isTyping || e.ctrlKey || e.metaKey || e.altKey) return;

            if (e.key.toLowerCase() === "n") {

                e.preventDefault();
                Modal.open("taskModal");

            }

        });

    },

    /* ==============================
       CLICK ON OVERLAY BACKGROUND
    ============================== */

    bindOverlayClicks(){

        document.querySelectorAll(".modal-overlay").forEach(overlay => {

            overlay.addEventListener("click", (e) => {

                if (e.target === overlay) {

                    overlay.classList.remove("active");

                }

            });

        });

    },

    /* ==============================
       ESCAPE KEY
    ============================== */

    bindEscapeKey(){

        document.addEventListener("keydown", (e) => {

            if (e.key === "Escape") {

                Modal.closeAll();

            }

        });

    }

};
