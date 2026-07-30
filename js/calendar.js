"use strict";

/* ==========================================================
   LifeOS - Calendar Module (Phase 5: Google Calendar level)
   Month View, Week View, Agenda/Timeline, Drag & Drop,
   Deadlines (tasks/revisions/exam), Reminders, Day events
========================================================== */

const CalendarModule = {

    current: new Date(),
    viewMode: "month",
    draggedItem: null,

    init(){

        this.cacheDOM();
        this.normalizeLegacyIds();
        this.bindEvents();
        this.renderMonth();
        this.renderMiniPreview();

        console.log("✅ Calendar Loaded");

    },

    normalizeLegacyIds(){

        const events = Storage.get("calendar") || [];
        const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        let changed = false;

        events.forEach(ev => {

            if (!UUID_RE.test(ev.id)) {

                ev.id = Utils.generateID();
                changed = true;

            }

        });

        if (changed) Storage.set("calendar", events);

    },

    cacheDOM(){

        this.grid = document.getElementById("calendarGrid");
        this.weekGrid = document.getElementById("calendarWeekGrid");
        this.agenda = document.getElementById("calendarAgenda");

        this.label = document.getElementById("calendarMonthLabel");
        this.prevBtn = document.getElementById("calendarPrevMonth");
        this.nextBtn = document.getElementById("calendarNextMonth");
        this.todayBtn = document.getElementById("calendarToday");
        this.preview = document.getElementById("dashboardCalendarPreview");

        this.viewTabs = document.querySelectorAll(".calendar-view-tab");
        this.addEventBtn = document.getElementById("calendarAddEventBtn");

        this.dayPanel = document.getElementById("calendarDayPanel");
        this.dayPanelDate = document.getElementById("calendarDayPanelDate");
        this.dayPanelList = document.getElementById("calendarDayPanelList");
        this.dayPanelClose = document.getElementById("calendarDayPanelClose");

        this.eventForm = document.getElementById("calendarEventForm");
        this.eventDateInput = document.getElementById("calendarEventDate");
        this.eventTitleInput = document.getElementById("calendarEventTitle");
        this.eventTimeInput = document.getElementById("calendarEventTime");

    },

    bindEvents(){

        if (this.prevBtn) {

            this.prevBtn.addEventListener("click", () => {

                this.step(-1);

            });

        }

        if (this.nextBtn) {

            this.nextBtn.addEventListener("click", () => {

                this.step(1);

            });

        }

        if (this.todayBtn) {

            this.todayBtn.addEventListener("click", () => {

                this.current = new Date();
                this.renderActive();

            });

        }

        this.viewTabs.forEach(tab => {

            tab.addEventListener("click", () => {

                this.setCalView(tab.dataset.calView);

            });

        });

        if (this.addEventBtn) {

            this.addEventBtn.addEventListener("click", () => {

                this.openDayPanel(Utils.today());

            });

        }

        if (this.dayPanelClose) {

            this.dayPanelClose.addEventListener("click", () => {

                this.dayPanel.style.display = "none";

            });

        }

        if (this.eventForm) {

            this.eventForm.addEventListener("submit", (e) => {

                e.preventDefault();

                const title = this.eventTitleInput.value.trim();

                if (!title) return;

                const events = Storage.get("calendar") || [];

                const newEvent = {
                    id: Utils.generateID(),
                    title,
                    date: this.eventDateInput.value,
                    time: this.eventTimeInput.value || ""
                };

                events.push(newEvent);

                this.saveCalendarEvents(events);
                this.pushCalendarEvent(newEvent);

                this.eventTitleInput.value = "";
                this.eventTimeInput.value = "";

                this.openDayPanel(this.eventDateInput.value);
                this.renderActive();

                Toast.success("Event Added");

            });

        }

    },

    step(direction){

        if (this.viewMode === "week") {

            this.current.setDate(this.current.getDate() + (7 * direction));

        } else {

            this.current.setMonth(this.current.getMonth() + direction);

        }

        this.renderActive();

    },

    setCalView(view){

        this.viewMode = view;

        this.viewTabs.forEach(tab => {

            tab.classList.toggle("active", tab.dataset.calView === view);

        });

        if (this.grid) this.grid.style.display = view === "month" ? "grid" : "none";
        if (this.weekGrid) this.weekGrid.style.display = view === "week" ? "grid" : "none";
        if (this.agenda) this.agenda.style.display = view === "agenda" ? "block" : "none";

        this.renderActive();

    },

    renderActive(){

        if (this.viewMode === "month") this.renderMonth();
        else if (this.viewMode === "week") this.renderWeek();
        else this.renderAgenda();

    },

    todayKey(date){

        const d = date || new Date();

        return Utils.formatDateKey(d);

    },

    /* ==============================
       CLOUD SYNC - CALENDAR EVENTS (Phase 3)
       Single chokepoint for saving custom calendar events, so
       every write (create, reschedule) automatically syncs.
    ============================== */

    saveCalendarEvents(events){

        Storage.set("calendar", events);

    },

    cloudReady(){

        return typeof SupabaseDB !== "undefined" &&
            typeof SupabaseSync !== "undefined" &&
            !!SupabaseSync.currentUser;

    },

    /* --- local <-> db row field mapping ---
       Local shape is {id, title, date: "YYYY-MM-DD", time: "HH:mm"|""}.
       The schema stores a single start_time TIMESTAMPTZ + all_day flag,
       so date/time are combined on the way in and split back out on
       the way back, always in the browser's local time (so a round
       trip through the cloud doesn't shift what the user typed). */

    toDbRow(ev){

        const dt = ev.time ? `${ev.date}T${ev.time}:00` : `${ev.date}T00:00:00`;

        return {
            title: ev.title,
            start_time: new Date(dt).toISOString(),
            all_day: !ev.time
        };

    },

    splitLocalDateTime(iso){

        const d = new Date(iso);
        const pad = (n) => String(n).padStart(2, "0");

        return {
            date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
            time: `${pad(d.getHours())}:${pad(d.getMinutes())}`
        };

    },

    fromDbRow(row){

        const { date, time } = this.splitLocalDateTime(row.start_time);

        return {
            id: row.id,
            title: row.title,
            date,
            time: row.all_day ? "" : time
        };

    },

    pushCalendarEvent(ev){

        if (!this.cloudReady()) return;

        SupabaseDB.setDoc("calendar_events", ev.id, this.toDbRow(ev));

    },

    removeCalendarEventFromCloud(id){

        if (!this.cloudReady()) return;

        SupabaseDB.deleteDoc("calendar_events", id);

    },

    async syncFromCloud(){

        if (!this.cloudReady()) return;

        let bootstrapped = false;

        SupabaseDB.listenToCollection("calendar_events", async (rows) => {

            if (!bootstrapped) {

                bootstrapped = true;

                const localEvents = Storage.get("calendar") || [];

                if (rows.length === 0 && localEvents.length > 0) {

                    for (const ev of localEvents) {

                        await SupabaseDB.setDoc("calendar_events", ev.id, this.toDbRow(ev));

                    }

                    return;

                }

            }

            Storage.set("calendar", rows.map(r => this.fromDbRow(r)));

            this.renderActive();
            this.renderMiniPreview();

        });

    },

    /* ==========================================================
       EVENT AGGREGATION (deadlines from across the app)
    ========================================================== */

    getEventsForDate(dateStr){

        const events = [];

        (Storage.get("calendar") || []).forEach(ev => {

            if (ev.date === dateStr) {

                events.push({ type: "event", title: ev.title, time: ev.time, id: ev.id });

            }

        });

        (Storage.get("tasks") || []).forEach(task => {

            if (!task.archived && task.dueDate === dateStr) {

                events.push({ type: "task", title: task.title, time: "", id: task.id, completed: task.completed });

            }

        });

        (Storage.get("revisions") || []).forEach(rev => {

            if (rev.date === dateStr) {

                events.push({ type: "revision", title: rev.subject, time: "", id: rev.id, done: rev.done });

            }

        });

        const exam = Storage.get("examCountdown");

        if (exam && exam.date === dateStr) {

            events.push({ type: "exam", title: exam.name || "Exam Day", time: "", id: "exam" });

        }

        events.sort((a, b) => (a.time || "99:99").localeCompare(b.time || "99:99"));

        return events;

    },

    /* ==========================================================
       MONTH VIEW
    ========================================================== */

    renderMonth(){

        if (!this.grid) return;

        const year = this.current.getFullYear();
        const month = this.current.getMonth();
        const today = new Date();

        if (this.label) {

            this.label.textContent = this.current.toLocaleDateString(undefined, {
                month: "long",
                year: "numeric"
            });

        }

        const firstDay = new Date(year, month, 1).getDay();
        const daysInMonth = new Date(year, month + 1, 0).getDate();

        this.grid.innerHTML = "";

        ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].forEach(d => {

            const head = document.createElement("div");
            head.className = "calendar-cell head";
            head.textContent = d;
            this.grid.appendChild(head);

        });

        for (let i = 0; i < firstDay; i++) {

            const empty = document.createElement("div");
            empty.className = "calendar-cell empty";
            this.grid.appendChild(empty);

        }

        for (let day = 1; day <= daysInMonth; day++) {

            const dateObj = new Date(year, month, day);
            const dateStr = this.todayKey(dateObj);

            const isToday =
                day === today.getDate() &&
                month === today.getMonth() &&
                year === today.getFullYear();

            const cell = document.createElement("div");

            cell.className = "calendar-cell" + (isToday ? " today" : "");
            cell.dataset.date = dateStr;

            const events = this.getEventsForDate(dateStr);

            cell.innerHTML = `
                <span class="cal-day-num">${day}</span>
                <div class="cal-event-chips">
                    ${events.slice(0, 3).map(ev => this.chipHTML(ev)).join("")}
                    ${events.length > 3 ? `<span class="cal-more">+${events.length - 3} more</span>` : ""}
                </div>
            `;

            cell.addEventListener("click", (e) => {

                if (e.target.closest(".cal-event-chip")) return;

                this.openDayPanel(dateStr);

            });

            this.bindDropTarget(cell, dateStr);

            this.grid.appendChild(cell);

        }

        this.bindChipDragHandlers(this.grid);

    },

    chipHTML(ev){

        const icon = { event: "📌", task: "✅", revision: "📖", exam: "🎓" }[ev.type] || "•";

        return `<span class="cal-event-chip cal-${ev.type}" draggable="${ev.type === "event" || ev.type === "task"}" data-ev-type="${ev.type}" data-ev-id="${ev.id}">${icon} ${Utils.escapeHtml(ev.title)}</span>`;

    },

    /* ==========================================================
       WEEK VIEW
    ========================================================== */

    renderWeek(){

        if (!this.weekGrid) return;

        const start = new Date(this.current);
        start.setDate(start.getDate() - start.getDay());

        const today = new Date();

        if (this.label) {

            const end = new Date(start);
            end.setDate(end.getDate() + 6);

            this.label.textContent =
                `${start.toLocaleDateString(undefined, { month: "short", day: "numeric" })} - ${end.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`;

        }

        this.weekGrid.innerHTML = "";

        for (let i = 0; i < 7; i++) {

            const day = new Date(start);
            day.setDate(day.getDate() + i);

            const dateStr = this.todayKey(day);
            const isToday = this.todayKey(today) === dateStr;

            const events = this.getEventsForDate(dateStr);

            const col = document.createElement("div");

            col.className = "calendar-week-col" + (isToday ? " today" : "");
            col.dataset.date = dateStr;

            col.innerHTML = `
                <div class="week-col-head">
                    <span>${day.toLocaleDateString(undefined, { weekday: "short" })}</span>
                    <strong>${day.getDate()}</strong>
                </div>
                <div class="cal-event-chips vertical">
                    ${events.map(ev => this.chipHTML(ev)).join("") || `<span class="mini-list-empty">No events</span>`}
                </div>
            `;

            col.addEventListener("click", (e) => {

                if (e.target.closest(".cal-event-chip")) return;

                this.openDayPanel(dateStr);

            });

            this.bindDropTarget(col, dateStr);

            this.weekGrid.appendChild(col);

        }

        this.bindChipDragHandlers(this.weekGrid);

    },

    /* ==========================================================
       AGENDA / TIMELINE VIEW
    ========================================================== */

    renderAgenda(){

        if (!this.agenda) return;

        if (this.label) this.label.textContent = "Agenda";

        const days = [];

        for (let i = 0; i < 30; i++) {

            const d = new Date();
            d.setDate(d.getDate() + i);

            days.push(d);

        }

        this.agenda.innerHTML = "";

        let hasAny = false;

        days.forEach(day => {

            const dateStr = this.todayKey(day);
            const events = this.getEventsForDate(dateStr);

            if (events.length === 0) return;

            hasAny = true;

            const group = document.createElement("div");

            group.className = "agenda-group";

            group.innerHTML = `
                <div class="agenda-date">
                    ${day.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
                </div>
                <div class="agenda-items">
                    ${events.map(ev => `
                        <div class="agenda-item cal-${ev.type}">
                            ${this.chipHTML(ev)}
                            ${ev.time ? `<span class="agenda-time">${ev.time}</span>` : ""}
                        </div>
                    `).join("")}
                </div>
            `;

            this.agenda.appendChild(group);

        });

        if (!hasAny) {

            this.agenda.innerHTML = `
                <div class="empty-state">
                    <i class="fa-solid fa-calendar-check"></i>
                    <h3>Nothing Coming Up</h3>
                    <p>No events in the next 30 days.</p>
                </div>
            `;

        }

        this.bindChipDragHandlers(this.agenda);

    },

    /* ==========================================================
       DAY DETAIL PANEL
    ========================================================== */

    openDayPanel(dateStr){

        if (!this.dayPanel) return;

        const dateObj = new Date(dateStr);

        if (this.dayPanelDate) {

            this.dayPanelDate.textContent = dateObj.toLocaleDateString(undefined, {
                weekday: "long",
                month: "long",
                day: "numeric"
            });

        }

        const events = this.getEventsForDate(dateStr);

        if (this.dayPanelList) {

            this.dayPanelList.innerHTML = events.length === 0
                ? `<p class="mini-list-empty">No events yet.</p>`
                : events.map(ev => `
                    <div class="day-panel-item cal-${ev.type}">
                        ${this.chipHTML(ev)}
                        ${ev.time ? `<span class="agenda-time">${ev.time}</span>` : ""}
                    </div>
                `).join("");

        }

        if (this.eventDateInput) this.eventDateInput.value = dateStr;

        this.dayPanel.style.display = "block";

        if (this.eventTitleInput) this.eventTitleInput.focus();

    },

    /* ==========================================================
       DRAG & DROP RESCHEDULING
    ========================================================== */

    bindChipDragHandlers(container){

        container.querySelectorAll(".cal-event-chip[draggable='true']").forEach(chip => {

            chip.addEventListener("dragstart", (e) => {

                e.stopPropagation();

                this.draggedItem = {
                    type: chip.dataset.evType,
                    id: chip.dataset.evId
                };

                chip.classList.add("dragging");

            });

            chip.addEventListener("dragend", () => {

                chip.classList.remove("dragging");

            });

        });

    },

    bindDropTarget(cell, dateStr){

        cell.addEventListener("dragover", (e) => {

            e.preventDefault();

            cell.classList.add("drop-hover");

        });

        cell.addEventListener("dragleave", () => {

            cell.classList.remove("drop-hover");

        });

        cell.addEventListener("drop", (e) => {

            e.preventDefault();

            cell.classList.remove("drop-hover");

            if (!this.draggedItem) return;

            this.rescheduleItem(this.draggedItem, dateStr);

            this.draggedItem = null;

        });

    },

    rescheduleItem(item, newDate){

        if (item.type === "task") {

            const tasks = Storage.get("tasks") || [];
            const task = tasks.find(t => t.id === item.id);

            if (task) {

                task.dueDate = newDate;

                if (typeof Tasks !== "undefined") {

                    Tasks.tasks = tasks;
                    Tasks.save();
                    Tasks.pushTask(task);
                    Tasks.render();

                } else {

                    Storage.set("tasks", tasks);

                }

            }

        } else if (item.type === "event") {

            const events = Storage.get("calendar") || [];
            const ev = events.find(e => e.id === item.id);

            if (ev) {

                ev.date = newDate;

                this.saveCalendarEvents(events);
                this.pushCalendarEvent(ev);

            }

        }

        this.renderActive();

        Toast.success("Rescheduled");

    },

    /* ==============================
       MINI PREVIEW (Dashboard)
    ============================== */

    renderMiniPreview(){

        if (!this.preview) return;

        const now = new Date();
        const year = now.getFullYear();
        const month = now.getMonth();

        const firstDay = new Date(year, month, 1).getDay();
        const daysInMonth = new Date(year, month + 1, 0).getDate();

        this.preview.innerHTML = "";

        ["S", "M", "T", "W", "T", "F", "S"].forEach(d => {

            const head = document.createElement("div");
            head.className = "mc-day mc-head";
            head.textContent = d;
            this.preview.appendChild(head);

        });

        for (let i = 0; i < firstDay; i++) {

            const empty = document.createElement("div");
            empty.className = "mc-day";
            this.preview.appendChild(empty);

        }

        for (let day = 1; day <= daysInMonth; day++) {

            const cell = document.createElement("div");

            const isToday = day === now.getDate();

            const dateStr = this.todayKey(new Date(year, month, day));
            const hasEvents = this.getEventsForDate(dateStr).length > 0;

            cell.className = "mc-day" + (isToday ? " today" : "") + (hasEvents ? " has-events" : "");
            cell.textContent = day;

            this.preview.appendChild(cell);

        }

    }

};
