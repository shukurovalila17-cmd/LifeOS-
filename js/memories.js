"use strict";

/* ==========================================================
   LifeOS - Memories Module (Premium: Public Sharing)

   Two galleries:
   - "My Memories": private, synced to users/{uid}/memories/data
     (same pattern as Tasks/Habits/etc.)
   - "Team Gallery": shared publicMemories/{id} collection - any
     memory you mark Public gets copied there for everyone to
     see; un-marking it removes it from the shared gallery again.
     Your private copy always stays yours either way.
========================================================== */

const Memories = {

    memories: [],
    publicMemories: [],

    activeTab: "mine",

    gallery: null,
    addBtn: null,
    closeBtn: null,
    saveBtn: null,
    titleInput: null,
    descInput: null,
    imageInput: null,
    tabButtons: null,

    init(){

        this.cacheDOM();
        this.load();
        this.bindEvents();
        this.render();

        console.log("✅ Memories Loaded");

    },

    cacheDOM(){

        this.gallery = document.getElementById("memoryGallery");
        this.addBtn = document.getElementById("addMemoryBtn");
        this.closeBtn = document.getElementById("closeMemoryModal");
        this.saveBtn = document.getElementById("saveMemory");
        this.titleInput = document.getElementById("memoryTitle");
        this.descInput = document.getElementById("memoryDescription");
        this.imageInput = document.getElementById("memoryImage");
        this.tabButtons = document.querySelectorAll(".memories-tab");

    },

    bindEvents(){

        if (this.addBtn) {

            this.addBtn.addEventListener("click", () => {

                Modal.open("memoryModal");

            });

        }

        if (this.closeBtn) {

            this.closeBtn.addEventListener("click", () => {

                Modal.close("memoryModal");

            });

        }

        if (this.saveBtn) {

            this.saveBtn.addEventListener("click", this.saveMemory.bind(this));

        }

        this.tabButtons.forEach(btn => {

            btn.addEventListener("click", () => {

                this.activeTab = btn.dataset.memoriesTab;

                this.tabButtons.forEach(b => b.classList.toggle("active", b === btn));

                this.render();

            });

        });

    },

    load(){

        this.memories = Storage.get("memories") || [];

        /* One-time local migration: pre-existing memories may have
           non-UUID IDs, which don't fit the "memories" table's uuid
           primary key. Give them a real UUID now. */

        const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        let changed = false;

        this.memories.forEach(m => {

            if (!UUID_RE.test(m.id)) {

                m.id = Utils.generateID();
                changed = true;

            }

        });

        if (changed) Storage.set("memories", this.memories);

    },

    save(){

        Storage.set("memories", this.memories);

    },

    /* ==============================
       SAVE NEW MEMORY
    ============================== */

    async saveMemory(){

        const title = this.titleInput?.value.trim() || "";
        const description = this.descInput?.value.trim() || "";
        const file = this.imageInput?.files?.[0] || null;

        if (!title) {

            Toast.warning("Memory title required");

            return;

        }

        const imageData = file ? await Utils.compressImage(file) : "";

        const memory = {

            id: Utils.generateID(),
            title,
            description,
            image: imageData,
            isPublic: false,
            createdAt: Date.now()

        };

        this.memories.unshift(memory);

        this.save();
        this.pushMemory(memory);
        this.render();
        this.resetForm();

        Modal.close("memoryModal");

        Toast.success("Memory Saved");

        if (typeof Gamification !== "undefined") {

            Gamification.recordEvent("memory_saved");

        }

    },

    resetForm(){

        if (this.titleInput) this.titleInput.value = "";
        if (this.descInput) this.descInput.value = "";
        if (this.imageInput) this.imageInput.value = "";

    },

    /* ==============================
       DELETE
    ============================== */

    deleteMemory(id){

        const memory = this.memories.find(m => m.id === id);

        this.memories = this.memories.filter(m => m.id !== id);

        this.save();
        this.removeMemoryFromCloud(id);

        this.render();

        /* If it was public, remove the shared copy too */

        if (memory && memory.isPublic && this.cloudReady()) {

            supabaseClient.from("public_memories").delete().eq("id", id).then(({ error }) => {

                if (error) console.warn("Failed to remove shared memory:", error.message);

            });

        }

        Toast.success("Memory Deleted");

    },

    /* ==============================
       PUBLIC / PRIVATE TOGGLE (Premium)
    ============================== */

    async togglePublic(id){

        const memory = this.memories.find(m => m.id === id);

        if (!memory) return;

        if (!this.cloudReady()) {

            Toast.warning("Sign in to share memories with the team");
            return;

        }

        memory.isPublic = !memory.isPublic;

        this.save();
        this.pushMemory(memory);
        this.render();

        if (memory.isPublic) {

            try {

                const { error } = await supabaseClient.from("public_memories").upsert({

                    id: memory.id,
                    user_id: SupabaseSync.currentUser.id,
                    user_name: (Storage.get("profile") || {}).name || "Anonymous",
                    title: memory.title,
                    description: memory.description || "",
                    date: new Date(memory.createdAt || Date.now()).toISOString().slice(0, 10),
                    images: memory.image ? [memory.image] : []

                });

                if (error) throw error;

                Toast.success("Shared with the team 🎉");

            } catch (err) {

                memory.isPublic = false;
                this.save();
                this.pushMemory(memory);
                this.render();

                Toast.error("Could not share: " + err.message);

            }

        } else {

            supabaseClient.from("public_memories").delete().eq("id", memory.id).then(({ error }) => {

                if (error) console.warn("Failed to unshare memory:", error.message);

            });

            Toast.success("Made private again");

        }

    },

    /* ==========================================================
       CLOUD SYNC - PRIVATE MEMORIES
       Per-row pattern: one row per memory in the real "memories"
       table (same as Tasks/Habits/Calendar), instead of the whole
       list as a single JSON blob. "images" is stored as a 1-item
       array since the schema's column is TEXT[] but this module
       only ever keeps a single image per memory.
    ========================================================== */

    cloudReady(){

        return typeof SupabaseDB !== "undefined" &&
            typeof SupabaseSync !== "undefined" &&
            !!SupabaseSync.currentUser;

    },

    toDbRow(memory){

        return {
            title: memory.title,
            description: memory.description || "",
            date: memory.createdAt ? new Date(memory.createdAt).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10),
            images: memory.image ? [memory.image] : [],
            is_public: !!memory.isPublic,
            created_at: memory.createdAt ? new Date(memory.createdAt).toISOString() : new Date().toISOString()
        };

    },

    fromDbRow(row){

        return {
            id: row.id,
            title: row.title,
            description: row.description || "",
            image: (row.images && row.images[0]) || "",
            isPublic: !!row.is_public,
            createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now()
        };

    },

    pushMemory(memory){

        if (!this.cloudReady()) return;

        SupabaseDB.setDoc("memories", memory.id, this.toDbRow(memory));

    },

    removeMemoryFromCloud(id){

        if (!this.cloudReady()) return;

        SupabaseDB.deleteDoc("memories", id);

    },

    syncFromCloud(){

        if (!this.cloudReady()) return;

        let bootstrapped = false;

        SupabaseDB.listenToCollection("memories", async (rows) => {

            if (!bootstrapped) {

                bootstrapped = true;

                if (rows.length === 0 && this.memories.length > 0) {

                    for (const m of this.memories) {

                        await SupabaseDB.setDoc("memories", m.id, this.toDbRow(m));

                    }

                    return;

                }

            }

            this.memories = rows.map(r => this.fromDbRow(r));

            Storage.set("memories", this.memories);

            this.render();

        });

        this.listenToPublicGallery();

    },

    /* ==========================================================
       LIVE PUBLIC GALLERY (Premium: Team Gallery)
       Real per-row table shared by everyone - uses Supabase
       Realtime directly since SupabaseDB always scopes to the
       current user_id and this data must be visible to all.
    ========================================================== */

    async listenToPublicGallery(){

        const loadAll = async () => {

            const { data, error } = await supabaseClient
                .from("public_memories")
                .select("*")
                .order("created_at", { ascending: false })
                .limit(100);

            if (error) {

                console.warn("Public gallery load error:", error.message);
                return;

            }

            this.publicMemories = (data || []).map(row => ({

                id: row.id,
                title: row.title,
                description: row.description,
                image: (row.images && row.images[0]) || "",
                authorName: row.user_name,
                createdAt: row.created_at

            }));

            if (this.activeTab === "public") this.render();

        };

        await loadAll();

        supabaseClient
            .channel("public_memories_changes")
            .on("postgres_changes",
                { event: "*", schema: "public", table: "public_memories" },
                () => loadAll()
            )
            .subscribe();

    },

    /* ==============================
       RENDER
    ============================== */

    render(){

        if (!this.gallery) return;

        if (this.activeTab === "public") {

            this.renderPublicGallery();

        } else {

            this.renderMyMemories();

        }

    },

    renderMyMemories(){

        if (this.memories.length === 0) {

            this.gallery.innerHTML = `
                <div class="empty-state">
                    <i class="fa-solid fa-images"></i>
                    <h3>No Memories Yet</h3>
                    <p>Save your first memory.</p>
                </div>
            `;

            return;

        }

        this.gallery.innerHTML = "";

        this.memories.forEach(memory => {

            this.gallery.appendChild(this.createCard(memory, true));

        });

    },

    renderPublicGallery(){

        if (this.publicMemories.length === 0) {

            this.gallery.innerHTML = `
                <div class="empty-state">
                    <i class="fa-solid fa-globe"></i>
                    <h3>Nothing Shared Yet</h3>
                    <p>Mark one of your memories "Public" to show it here for everyone.</p>
                </div>
            `;

            return;

        }

        this.gallery.innerHTML = "";

        this.publicMemories.forEach(memory => {

            this.gallery.appendChild(this.createCard(memory, false));

        });

    },

    createCard(memory, isMine){

        const card = document.createElement("div");

        card.className = "memory-card";

        card.innerHTML = `
            ${memory.image ? `<img src="${memory.image}" alt="${Utils.escapeHtml(memory.title)}">` : `<div class="memory-no-image"><i class="fa-solid fa-image"></i></div>`}
            ${isMine ? `
                <button class="memory-delete-btn">
                    <i class="fa-solid fa-trash"></i>
                </button>
                <button class="memory-public-btn ${memory.isPublic ? "is-public" : ""}" title="${memory.isPublic ? "Shared with team - click to make private" : "Click to share with team"}">
                    <i class="fa-solid ${memory.isPublic ? "fa-globe" : "fa-lock"}"></i>
                </button>
            ` : ""}
            <div class="memory-content">
                <h4>${Utils.escapeHtml(memory.title)}</h4>
                <p>${Utils.escapeHtml(memory.description || "")}</p>
                <span class="memory-date">${Utils.formatDate(memory.createdAt?.toDate ? memory.createdAt.toDate() : memory.createdAt)}</span>
                ${!isMine ? `<span class="memory-author"><i class="fa-solid fa-user"></i> ${Utils.escapeHtml(memory.authorName || "Anonymous")}</span>` : ""}
            </div>
        `;

        if (isMine) {

            card.querySelector(".memory-delete-btn").onclick = () => {

                this.deleteMemory(memory.id);

            };

            card.querySelector(".memory-public-btn").onclick = () => {

                this.togglePublic(memory.id);

            };

        }

        return card;

    }

};
