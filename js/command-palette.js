"use strict";

/* ==========================================================
   LifeOS - Command Palette (Premium: Ctrl/Cmd+K)
========================================================== */

const CommandPalette = {

    overlay: null,
    input: null,
    resultsEl: null,
    commands: [],
    filtered: [],
    activeIndex: 0,

    init(){

        this.overlay = document.getElementById("commandPalette");
        this.input = document.getElementById("commandInput");
        this.resultsEl = document.getElementById("commandResults");

        this.buildCommands();
        this.bindEvents();

        console.log("✅ Command Palette Loaded");

    },

    buildCommands(){

        const views = [
            ["dashboard", "fa-house", "Go to Dashboard"],
            ["tasks", "fa-list-check", "Go to Tasks"],
            ["habits", "fa-fire", "Go to Habits"],
            ["calendar", "fa-calendar-days", "Go to Calendar"],
            ["study", "fa-book-open", "Go to Study Hub"],
            ["analytics", "fa-chart-line", "Go to Analytics"],
            ["chat", "fa-comments", "Go to Chat"],
            ["health", "fa-heart", "Go to Health"],
            ["memories", "fa-images", "Go to Memories"],
            ["notes", "fa-note-sticky", "Go to Notes"],
            ["settings", "fa-gear", "Go to Settings"]
        ];

        this.commands = views.map(([view, icon, label]) => ({
            icon, label,
            action: () => Router.switchView(view)
        }));

        this.commands.push(
            {
                icon: "fa-plus", label: "Add New Task",
                action: () => Modal.open("taskModal")
            },
            {
                icon: "fa-fire", label: "Add New Habit",
                action: () => { Router.switchView("habits"); Habits.nameInput?.focus(); }
            },
            {
                icon: "fa-image", label: "Add New Memory",
                action: () => Modal.open("memoryModal")
            },
            {
                icon: "fa-mug-hot", label: "Start Pomodoro",
                action: () => Router.switchView("study")
            },
            {
                icon: "fa-tint", label: "Log Water (+250ml)",
                action: () => Wellness.addWater(250)
            },
            {
                icon: "fa-bed", label: "Log Sleep",
                action: () => Wellness.promptSleep()
            },
            {
                icon: "fa-moon", label: "Toggle Dark Mode",
                action: () => Theme.toggle()
            },
            {
                icon: "fa-download", label: "Export Backup (JSON)",
                action: () => Storage.exportJSON()
            }
        );

    },

    bindEvents(){

        document.addEventListener("keydown", (e) => {

            const isCmdK = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k";

            if (isCmdK) {

                e.preventDefault();
                this.open();

            }

            if (e.key === "Escape" && this.isOpen()) {

                this.close();

            }

        });

        if (this.input) {

            this.input.addEventListener("input", () => {

                this.filter(this.input.value);

            });

            this.input.addEventListener("keydown", (e) => {

                if (e.key === "ArrowDown") {

                    e.preventDefault();
                    this.move(1);

                } else if (e.key === "ArrowUp") {

                    e.preventDefault();
                    this.move(-1);

                } else if (e.key === "Enter") {

                    e.preventDefault();
                    this.runActive();

                }

            });

        }

        if (this.overlay) {

            this.overlay.addEventListener("click", (e) => {

                if (e.target === this.overlay) this.close();

            });

        }

    },

    isOpen(){

        return this.overlay && this.overlay.classList.contains("active");

    },

    open(){

        if (!this.overlay) return;

        this.overlay.classList.add("active");

        this.input.value = "";
        this.filter("");

        setTimeout(() => this.input.focus(), 10);

    },

    close(){

        if (!this.overlay) return;

        this.overlay.classList.remove("active");

    },

    filter(query){

        const q = query.toLowerCase().trim();

        this.filtered = this.commands.filter(c =>
            c.label.toLowerCase().includes(q)
        );

        this.activeIndex = 0;

        this.render();

    },

    move(delta){

        if (this.filtered.length === 0) return;

        this.activeIndex = (this.activeIndex + delta + this.filtered.length) % this.filtered.length;

        this.render();

    },

    runActive(){

        const command = this.filtered[this.activeIndex];

        if (!command) return;

        this.close();

        command.action();

    },

    render(){

        if (!this.resultsEl) return;

        if (this.filtered.length === 0) {

            this.resultsEl.innerHTML = `<p class="mini-list-empty">No matching commands.</p>`;

            return;

        }

        this.resultsEl.innerHTML = this.filtered.map((c, i) => `
            <div class="command-item ${i === this.activeIndex ? "active" : ""}" data-index="${i}">
                <i class="fa-solid ${c.icon}"></i>
                <span>${c.label}</span>
            </div>
        `).join("");

        this.resultsEl.querySelectorAll(".command-item").forEach(item => {

            item.addEventListener("click", () => {

                this.activeIndex = parseInt(item.dataset.index, 10);
                this.runActive();

            });

        });

    }

};
