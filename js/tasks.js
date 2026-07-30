"use strict";

/* ==========================================================
   LifeOS - Tasks Module (Phase 2: Todoist-level features)
   Subtasks, Drag & Drop, Tags, Reminder, Repeat, Archive, Trash + Undo
========================================================== */

const Tasks = {

    tasks: [],
    trash: [],

    editingID: null,
    deleteID: null,
    lastDeletedTask: null,
    draggedId: null,

    viewTab: "active",

    list: null,
    form: null,
    titleInput: null,

    /* ==============================
       INIT
    ============================== */

    init() {

        this.cacheDOM();

        this.load();

        this.bindEvents();

        this.render();

        this.startReminderChecker();

        this.requestNotificationPermission();

    },

    /* ==============================
       CACHE DOM
    ============================== */

    cacheDOM() {

        this.list = document.getElementById("taskList");

        this.form = document.getElementById("taskForm");
        this.titleInput = document.getElementById("taskTitle");
        this.tagsInput = document.getElementById("taskTags");
        this.reminderInput = document.getElementById("taskReminder");
        this.repeatInput = document.getElementById("taskRepeat");

        this.search = document.getElementById("globalSearch");

        this.editForm = document.getElementById("editTaskForm");
        this.editTitle = document.getElementById("editTaskTitle");
        this.editPriority = document.getElementById("editTaskPriority");
        this.editCategory = document.getElementById("editTaskCategory");
        this.editDate = document.getElementById("editTaskDate");
        this.editTags = document.getElementById("editTaskTags");
        this.editReminder = document.getElementById("editTaskReminder");
        this.editRepeat = document.getElementById("editTaskRepeat");

        this.confirmDeleteBtn = document.getElementById("confirmDelete");

        this.priorityFilter = document.getElementById("priorityFilter");
        this.categoryFilter = document.getElementById("categoryFilter");
        this.statusFilter = document.getElementById("statusFilter");

        this.tabButtons = document.querySelectorAll(".task-tab");

    },

    /* ==============================
       EVENTS
    ============================== */

    bindEvents() {

        if (this.form) {

            this.form.addEventListener("submit", this.createTask.bind(this));

        }

        if (this.search) {

            this.search.addEventListener("input", this.searchTasks.bind(this));

        }

        if (this.editForm) {

            this.editForm.addEventListener("submit", this.saveEdit.bind(this));

        }

        if (this.confirmDeleteBtn) {

            this.confirmDeleteBtn.addEventListener("click", this.confirmDelete.bind(this));

        }

        if (this.priorityFilter) {

            this.priorityFilter.addEventListener("change", this.render.bind(this));

        }

        if (this.categoryFilter) {

            this.categoryFilter.addEventListener("change", this.render.bind(this));

        }

        if (this.statusFilter) {

            this.statusFilter.addEventListener("change", this.render.bind(this));

        }

        this.tabButtons.forEach(btn => {

            btn.addEventListener("click", () => {

                this.setViewTab(btn.dataset.taskTab);

            });

        });

    },

    setViewTab(tab){

        this.viewTab = tab;

        this.tabButtons.forEach(btn => {

            btn.classList.toggle("active", btn.dataset.taskTab === tab);

        });

        this.render();

    },

    /* ==============================
       LOAD / SAVE
    ============================== */

    load() {

        this.tasks = Storage.get("tasks") || [];
        this.trash = Storage.get("trash") || [];

        /* One-time local migration: tasks created before this version
           have IDs like "m5x2k3a1bq2fz" (Utils.generateID's old format),
           which are not valid values for a Postgres "uuid" column. Give
           them a real UUID now so cloud sync doesn't silently fail on
           every push for pre-existing tasks. This only changes the
           internal ID, nothing user-visible. */

        const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        let changed = false;

        this.tasks.forEach(t => {

            if (!UUID_RE.test(t.id)) {

                t.id = Utils.generateID();
                changed = true;

            }

        });

        this.trash.forEach(t => {

            if (!UUID_RE.test(t.id)) {

                t.id = Utils.generateID();
                changed = true;

            }

        });

        if (changed) {

            Storage.set("tasks", this.tasks);
            Storage.set("trash", this.trash);

        }

    },

    save() {

        Storage.set("tasks", this.tasks);

    },

    saveTrash(){

        Storage.set("trash", this.trash);

    },

    /* ==============================
       CLOUD SYNC (Supabase)
       Per-row pattern: one row per task in the real "tasks" /
       "tasks_trash" tables (SupabaseDB.setDoc/deleteDoc), instead
       of one JSON blob for the whole list. This makes the data
       actually queryable/filterable server-side and matches the
       schema the tables were designed for (see migration 006 for
       the columns added to support this - category/reminder/
       repeat/position weren't on the original tasks table).
       Guarded so the app still works exactly as before when
       signed out or offline (localStorage keeps working either
       way - the cloud calls are additive, never blocking).
    ============================== */

    cloudReady(){

        return typeof SupabaseDB !== "undefined" &&
            typeof SupabaseSync !== "undefined" &&
            !!SupabaseSync.currentUser;

    },

    /* --- local <-> db row field mapping --- */

    toDbRow(task){

        return {
            title: task.title,
            completed: !!task.completed,
            priority: task.priority,
            category: task.category || "General",
            due_date: task.dueDate || null,
            tags: task.tags || [],
            subtasks: task.subtasks || [],
            reminder: task.reminder || null,
            reminder_fired: !!task.reminderFired,
            repeat: task.repeat || "none",
            archived: !!task.archived,
            position: typeof task.position === "number" ? task.position : 0,
            created_at: task.createdAt ? new Date(task.createdAt).toISOString() : new Date().toISOString()
        };

    },

    fromDbRow(row){

        return {
            id: row.id,
            title: row.title,
            completed: row.completed,
            priority: row.priority,
            category: row.category || "General",
            dueDate: row.due_date ? String(row.due_date).substring(0, 10) : "",
            tags: row.tags || [],
            subtasks: row.subtasks || [],
            reminder: row.reminder ? this.toDatetimeLocalValue(row.reminder) : "",
            reminderFired: !!row.reminder_fired,
            repeat: row.repeat || "none",
            archived: !!row.archived,
            position: typeof row.position === "number" ? row.position : 0,
            createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now()
        };

    },

    toDatetimeLocalValue(iso){

        const d = new Date(iso);

        if (isNaN(d.getTime())) return "";

        const pad = (n) => String(n).padStart(2, "0");

        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

    },

    /* --- per-item pushes (called from every mutation site) --- */

    pushTask(task){

        if (!this.cloudReady()) return;

        SupabaseDB.setDoc("tasks", task.id, this.toDbRow(task));

    },

    removeTaskFromCloud(id){

        if (!this.cloudReady()) return;

        SupabaseDB.deleteDoc("tasks", id);

    },

    pushTrashItem(task){

        if (!this.cloudReady()) return;

        SupabaseDB.setDoc("tasks_trash", task.id, this.toDbRow(task));

    },

    removeTrashItemFromCloud(id){

        if (!this.cloudReady()) return;

        SupabaseDB.deleteDoc("tasks_trash", id);

    },

    /* Bootstraps from the cloud copy if one exists, otherwise
       pushes the local copy up row-by-row - then keeps listening
       for changes made from other devices/tabs afterwards. */

    async syncFromCloud(){

        if (!this.cloudReady()) return;

        let dataBootstrapped = false;
        let trashBootstrapped = false;

        SupabaseDB.listenToCollection("tasks", async (rows) => {

            if (!dataBootstrapped) {

                dataBootstrapped = true;

                if (rows.length === 0 && this.tasks.length > 0) {

                    for (const t of this.tasks) {

                        await SupabaseDB.setDoc("tasks", t.id, this.toDbRow(t));

                    }

                    return; /* the inserts above will re-trigger this listener with real data */

                }

            }

            this.tasks = rows
                .map(r => this.fromDbRow(r))
                .sort((a, b) => a.position - b.position);

            Storage.set("tasks", this.tasks);

            if (this.viewTab !== "trash") this.render();

        });

        SupabaseDB.listenToCollection("tasks_trash", async (rows) => {

            if (!trashBootstrapped) {

                trashBootstrapped = true;

                if (rows.length === 0 && this.trash.length > 0) {

                    for (const t of this.trash) {

                        await SupabaseDB.setDoc("tasks_trash", t.id, this.toDbRow(t));

                    }

                    return;

                }

            }

            this.trash = rows.map(r => this.fromDbRow(r));

            Storage.set("trash", this.trash);

            if (this.viewTab === "trash") this.render();

        });

    },

    /* ==============================
       CREATE TASK
    ============================== */

    createTask(e) {

        e.preventDefault();

        const title = this.titleInput.value.trim();

        if (!title) {

            Toast.warning("Task title required");

            return;

        }

        const task = {

            id: Utils.generateID(),
            title,
            completed: false,
            priority: document.getElementById("taskPriority")?.value || "medium",
            category: document.getElementById("taskCategory")?.value || "General",
            dueDate: document.getElementById("taskDate")?.value || "",
            tags: this.parseTags(this.tagsInput?.value),
            subtasks: [],
            reminder: this.reminderInput?.value || "",
            reminderFired: false,
            repeat: this.repeatInput?.value || "none",
            archived: false,
            createdAt: Date.now()

        };

        task.position = this.tasks.length > 0 ? this.tasks[0].position - 1 : 0;

        this.tasks.unshift(task);

        this.save();

        this.pushTask(task);

        this.render();

        this.form.reset();

        Modal.close("taskModal");

        Toast.success("Task Created");

    },

    parseTags(raw){

        if (!raw) return [];

        return raw.split(",")
            .map(t => t.trim())
            .filter(Boolean);

    },

    /* ==============================
       DELETE -> TRASH
    ============================== */

    deleteTask(id){

        this.deleteID = id;

        Modal.open("deleteModal");

    },

    confirmDelete(){

        if (this.deleteID === null) return;

        const task = this.tasks.find(t => t.id === this.deleteID);

        if (!task) return;

        this.lastDeletedTask = task;

        this.tasks = this.tasks.filter(t => t.id !== this.deleteID);

        this.trash.unshift(task);

        this.save();
        this.saveTrash();

        this.removeTaskFromCloud(task.id);
        this.pushTrashItem(task);

        this.render();

        this.deleteID = null;

        Modal.close("deleteModal");

        Toast.success("Task Moved to Trash");

        this.showUndo();

    },

    showUndo(){

        const undo = document.createElement("div");

        undo.className = "undo-toast";

        undo.innerHTML = `
            Task deleted.
            <button id="undoBtn">Undo</button>
        `;

        document.body.appendChild(undo);

        document.getElementById("undoBtn").onclick = () => {

            this.undoDelete();
            undo.remove();

        };

        setTimeout(() => {

            if (document.body.contains(undo)) {

                undo.remove();
                this.lastDeletedTask = null;

            }

        }, 5000);

    },

    undoDelete(){

        if (!this.lastDeletedTask) return;

        this.restoreFromTrash(this.lastDeletedTask.id);

        this.lastDeletedTask = null;

        Toast.success("Task Restored");

    },

    /* ==============================
       TRASH ACTIONS
    ============================== */

    restoreFromTrash(id){

        const task = this.trash.find(t => t.id === id);

        if (!task) return;

        this.trash = this.trash.filter(t => t.id !== id);

        this.tasks.unshift(task);

        this.save();
        this.saveTrash();

        this.removeTrashItemFromCloud(task.id);
        this.pushTask(task);

        this.render();

    },

    deleteForever(id){

        if (!confirm("Permanently delete this task? This cannot be undone.")) return;

        this.trash = this.trash.filter(t => t.id !== id);

        this.saveTrash();

        this.removeTrashItemFromCloud(id);

        this.render();

        Toast.success("Task Permanently Deleted");

    },

    /* ==============================
       ARCHIVE
    ============================== */

    archiveTask(id){

        const task = this.tasks.find(t => t.id === id);

        if (!task) return;

        task.archived = true;

        this.save();
        this.pushTask(task);
        this.render();

        Toast.success("Task Archived");

    },

    unarchiveTask(id){

        const task = this.tasks.find(t => t.id === id);

        if (!task) return;

        task.archived = false;

        this.save();
        this.pushTask(task);
        this.render();

        Toast.success("Task Restored from Archive");

    },

    /* ==============================
       COMPLETE + REPEAT
    ============================== */

    toggle(id){

        const task = this.tasks.find(t => t.id === id);

        if (!task) return;

        task.completed = !task.completed;

        if (task.completed) {

            Toast.success("Task Completed 🎉");

            if (typeof Gamification !== "undefined") {

                Gamification.recordEvent("task_completed");

            }

            if (task.repeat && task.repeat !== "none") {

                this.createRepeatOccurrence(task);

            }

        }

        this.save();
        this.pushTask(task);
        this.render();

    },

    createRepeatOccurrence(task){

        const nextDate = this.computeNextDate(task.dueDate, task.repeat);

        const clone = {

            ...task,
            id: Utils.generateID(),
            completed: false,
            dueDate: nextDate,
            reminderFired: false,
            subtasks: (task.subtasks || []).map(s => ({ ...s, done: false })),
            createdAt: Date.now()

        };

        this.tasks.unshift(clone);

        this.pushTask(clone);

        Toast.success(`Repeated: next "${task.title}" scheduled`);

    },

    computeNextDate(dateStr, repeat){

        const base = dateStr ? new Date(dateStr) : new Date();

        if (repeat === "daily") base.setDate(base.getDate() + 1);
        if (repeat === "weekly") base.setDate(base.getDate() + 7);
        if (repeat === "monthly") base.setMonth(base.getMonth() + 1);

        return Utils.formatDateKey(base);

    },

    /* ==============================
       SUBTASKS
    ============================== */

    addSubtask(taskId, title){

        const trimmed = (title || "").trim();

        if (!trimmed) return;

        const task = this.tasks.find(t => t.id === taskId);

        if (!task) return;

        if (!task.subtasks) task.subtasks = [];

        task.subtasks.push({

            id: Utils.generateID(),
            title: trimmed,
            done: false

        });

        this.save();
        this.pushTask(task);
        this.render();

    },

    toggleSubtask(taskId, subId){

        const task = this.tasks.find(t => t.id === taskId);

        if (!task) return;

        const sub = (task.subtasks || []).find(s => s.id === subId);

        if (!sub) return;

        sub.done = !sub.done;

        this.save();
        this.pushTask(task);
        this.render();

    },

    deleteSubtask(taskId, subId){

        const task = this.tasks.find(t => t.id === taskId);

        if (!task) return;

        task.subtasks = (task.subtasks || []).filter(s => s.id !== subId);

        this.save();
        this.pushTask(task);
        this.render();

    },

    /* ==============================
       SEARCH
    ============================== */

    searchTasks(e) {

        const keyword = e.target.value.toLowerCase().trim();

        document.querySelectorAll(".task-card").forEach(card => {

            const text = card.textContent.toLowerCase();

            card.style.display = text.includes(keyword) ? "" : "none";

        });

    },

    /* ==============================
       EDIT
    ============================== */

    openEdit(id){

        const task = this.tasks.find(t => t.id === id);

        if (!task) return;

        this.editingID = id;

        this.editTitle.value = task.title;
        this.editPriority.value = task.priority;
        this.editCategory.value = task.category;
        this.editDate.value = task.dueDate;

        if (this.editTags) this.editTags.value = (task.tags || []).join(", ");
        if (this.editReminder) this.editReminder.value = task.reminder || "";
        if (this.editRepeat) this.editRepeat.value = task.repeat || "none";

        Modal.open("editTaskModal");

    },

    saveEdit(e){

        e.preventDefault();

        const task = this.tasks.find(t => t.id === this.editingID);

        if (!task) return;

        task.title = this.editTitle.value;
        task.priority = this.editPriority.value;
        task.category = this.editCategory.value;
        task.dueDate = this.editDate.value;
        task.tags = this.parseTags(this.editTags?.value);
        task.reminder = this.editReminder?.value || "";
        task.reminderFired = false;
        task.repeat = this.editRepeat?.value || "none";

        this.save();
        this.pushTask(task);
        this.render();

        Modal.close("editTaskModal");

        Toast.success("Task Updated");

    },

    /* ==============================
       REMINDERS
    ============================== */

    requestNotificationPermission(){

        if (typeof Notification !== "undefined" && Notification.permission === "default") {

            Notification.requestPermission();

        }

    },

    startReminderChecker(){

        setInterval(() => {

            const now = Date.now();
            let changed = false;
            const firedTasks = [];

            this.tasks.forEach(task => {

                if (task.completed || task.archived || !task.reminder || task.reminderFired) return;

                const reminderTime = new Date(task.reminder).getTime();

                if (reminderTime <= now) {

                    Toast.warning(`⏰ Reminder: ${task.title}`);

                    if (typeof Notification !== "undefined" && Notification.permission === "granted") {

                        new Notification("LifeOS Reminder", { body: task.title });

                    }

                    task.reminderFired = true;
                    changed = true;
                    firedTasks.push(task);

                }

            });

            if (changed) {

                this.save();
                firedTasks.forEach(t => this.pushTask(t));

            }

        }, 30000);

    },

    /* ==============================
       RENDER
    ============================== */

    render() {

        if (!this.list) return;

        if (this.viewTab === "trash") {

            this.renderTrash();
            return;

        }

        let filtered = this.viewTab === "archived"
            ? this.tasks.filter(t => t.archived)
            : this.tasks.filter(t => !t.archived);

        if (filtered.length === 0) {

            this.list.innerHTML = `
                <div class="empty-state">
                    <i class="fa-solid fa-list-check"></i>
                    <h3>${this.viewTab === "archived" ? "No Archived Tasks" : "No Tasks Yet"}</h3>
                    <p>${this.viewTab === "archived" ? "Archived tasks show up here." : "Create your first task."}</p>
                </div>
            `;

            this.updateStats();

            return;

        }

        this.list.innerHTML = "";

        const priority = this.priorityFilter?.value || "all";
        const category = this.categoryFilter?.value || "all";
        const status = this.statusFilter?.value || "all";

        if (priority !== "all") filtered = filtered.filter(t => t.priority === priority);
        if (category !== "all") filtered = filtered.filter(t => t.category === category);
        if (status === "completed") filtered = filtered.filter(t => t.completed);
        if (status === "pending") filtered = filtered.filter(t => !t.completed);

        filtered.forEach(task => {

            this.list.appendChild(this.createCard(task));

        });

        this.updateStats();

        if (typeof Dashboard !== "undefined") {

            Dashboard.refresh();

        }

    },

    renderTrash(){

        if (this.trash.length === 0) {

            this.list.innerHTML = `
                <div class="empty-state">
                    <i class="fa-solid fa-trash"></i>
                    <h3>Trash is Empty</h3>
                    <p>Deleted tasks will appear here.</p>
                </div>
            `;

            return;

        }

        this.list.innerHTML = "";

        this.trash.forEach(task => {

            this.list.appendChild(this.createTrashCard(task));

        });

    },

    /* ==============================
       TASK CARD
    ============================== */

    createCard(task) {

        const card = document.createElement("div");

        card.className = "task-card" + (task.completed ? " completed" : "");
        card.draggable = true;
        card.dataset.id = task.id;

        const subtasks = task.subtasks || [];
        const doneCount = subtasks.filter(s => s.done).length;

        const tagsHTML = (task.tags || [])
            .map(tag => `<span class="tag-badge">#${Utils.escapeHtml(tag)}</span>`)
            .join("");

        card.innerHTML = `

<div class="task-left">
    <i class="fa-solid fa-grip-vertical drag-handle"></i>
    <input type="checkbox" ${task.completed ? "checked" : ""} class="task-check">
</div>

<div class="task-center">

    <h3>${Utils.escapeHtml(task.title)}</h3>

    <div class="task-meta">
        <span class="category">${Utils.escapeHtml(task.category)}</span>
        <span class="priority ${task.priority}">${task.priority}</span>
        <span class="date"><i class="fa-regular fa-calendar"></i> ${task.dueDate || "No Date"}</span>
        ${task.reminder ? `<span class="reminder-badge"><i class="fa-regular fa-bell"></i></span>` : ""}
        ${task.repeat && task.repeat !== "none" ? `<span class="repeat-badge"><i class="fa-solid fa-repeat"></i> ${task.repeat}</span>` : ""}
    </div>

    ${tagsHTML ? `<div class="task-tags">${tagsHTML}</div>` : ""}

    <div class="subtasks">

        ${subtasks.length > 0 ? `
        <button class="subtask-toggle">
            <i class="fa-solid fa-chevron-down"></i>
            ${doneCount}/${subtasks.length} Subtasks
        </button>
        <div class="subtask-list" style="display:none;">
            ${subtasks.map(s => `
                <div class="subtask-item" data-sub-id="${s.id}">
                    <input type="checkbox" ${s.done ? "checked" : ""} class="subtask-check">
                    <span class="${s.done ? "done" : ""}">${Utils.escapeHtml(s.title)}</span>
                    <button class="subtask-delete"><i class="fa-solid fa-xmark"></i></button>
                </div>
            `).join("")}
        </div>
        ` : ""}

        <form class="add-subtask-form">
            <input type="text" placeholder="Add subtask..." class="add-subtask-input">
        </form>

    </div>

</div>

<div class="task-right">
    <button class="edit-btn"><i class="fa-solid fa-pen"></i></button>
    <button class="archive-btn"><i class="fa-solid fa-${task.archived ? "box-open" : "box-archive"}"></i></button>
    <button class="delete-btn"><i class="fa-solid fa-trash"></i></button>
</div>

`;

        /* --- core actions --- */

        card.querySelector(".task-check").onclick = () => this.toggle(task.id);
        card.querySelector(".delete-btn").onclick = () => this.deleteTask(task.id);
        card.querySelector(".edit-btn").onclick = () => this.openEdit(task.id);

        card.querySelector(".archive-btn").onclick = () => {

            task.archived ? this.unarchiveTask(task.id) : this.archiveTask(task.id);

        };

        /* --- subtasks --- */

        const subtaskToggle = card.querySelector(".subtask-toggle");
        const subtaskList = card.querySelector(".subtask-list");

        if (subtaskToggle && subtaskList) {

            subtaskToggle.onclick = () => {

                const visible = subtaskList.style.display !== "none";
                subtaskList.style.display = visible ? "none" : "flex";

            };

        }

        card.querySelectorAll(".subtask-item").forEach(item => {

            const subId = item.dataset.subId;

            item.querySelector(".subtask-check").onclick = () => this.toggleSubtask(task.id, subId);
            item.querySelector(".subtask-delete").onclick = () => this.deleteSubtask(task.id, subId);

        });

        const addSubtaskForm = card.querySelector(".add-subtask-form");

        if (addSubtaskForm) {

            addSubtaskForm.addEventListener("submit", (e) => {

                e.preventDefault();

                const input = addSubtaskForm.querySelector(".add-subtask-input");

                this.addSubtask(task.id, input.value);

                input.value = "";

            });

        }

        /* --- drag & drop --- */

        card.addEventListener("dragstart", () => {

            this.draggedId = task.id;
            card.classList.add("dragging");

        });

        card.addEventListener("dragend", () => {

            card.classList.remove("dragging");

        });

        card.addEventListener("dragover", (e) => {

            e.preventDefault();

        });

        card.addEventListener("drop", (e) => {

            e.preventDefault();

            if (this.draggedId === null || this.draggedId === task.id) return;

            this.reorder(this.draggedId, task.id);

        });

        return card;

    },

    reorder(draggedId, targetId){

        const draggedIndex = this.tasks.findIndex(t => t.id === draggedId);
        const targetIndex = this.tasks.findIndex(t => t.id === targetId);

        if (draggedIndex === -1 || targetIndex === -1) return;

        const [draggedTask] = this.tasks.splice(draggedIndex, 1);

        this.tasks.splice(targetIndex, 0, draggedTask);

        /* Re-stamp position for every task so the new order survives
           being loaded from the "tasks" table (which has no inherent
           array order - unlike the old single-blob storage). */

        this.tasks.forEach((t, i) => { t.position = i; });

        this.save();

        this.tasks.forEach(t => this.pushTask(t));

        this.render();

    },

    /* ==============================
       TRASH CARD
    ============================== */

    createTrashCard(task){

        const card = document.createElement("div");

        card.className = "task-card trashed";

        card.innerHTML = `

<div class="task-center">
    <h3>${Utils.escapeHtml(task.title)}</h3>
    <div class="task-meta">
        <span class="category">${Utils.escapeHtml(task.category)}</span>
        <span class="priority ${task.priority}">${task.priority}</span>
    </div>
</div>

<div class="task-right">
    <button class="restore-btn"><i class="fa-solid fa-rotate-left"></i> Restore</button>
    <button class="delete-forever-btn"><i class="fa-solid fa-trash"></i></button>
</div>

`;

        card.querySelector(".restore-btn").onclick = () => this.restoreFromTrash(task.id);
        card.querySelector(".delete-forever-btn").onclick = () => this.deleteForever(task.id);

        return card;

    },

    /* ==============================
       STATS
    ============================== */

    updateStats(){

        const activeTasks = this.tasks.filter(t => !t.archived);

        const total = activeTasks.length;
        const completed = activeTasks.filter(t => t.completed).length;
        const pending = total - completed;
        const progress = total === 0 ? 0 : Math.round((completed / total) * 100);

        this.updateDashboard({ total, completed, pending, progress });

    },

    updateDashboard(stats){

        const completedCard = document.getElementById("completedTasks");
        const pendingCard = document.getElementById("pendingTasks");
        const progressCard = document.getElementById("weeklyProgress");
        const fill = document.getElementById("taskProgressFill");

        if (completedCard) completedCard.textContent = stats.completed;
        if (pendingCard) pendingCard.textContent = stats.pending;
        if (progressCard) progressCard.textContent = stats.progress + "%";
        if (fill) fill.style.width = stats.progress + "%";

    }

};
