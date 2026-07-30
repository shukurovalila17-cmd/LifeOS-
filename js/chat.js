"use strict";

/* ==========================================================
   LifeOS - Team Chat Module (Premium)

   Shared across everyone (unlike per-user tables):
     chat_messages   - the conversation
     typing_status   - who's currently typing (one row per user)
     presence        - who's online (heartbeat-based)

   Premium features: image attachments, typing indicator,
   online presence, delete-your-own-message.
========================================================== */

const TYPING_TIMEOUT_MS = 3000;
const PRESENCE_HEARTBEAT_MS = 25000;
const PRESENCE_ONLINE_WINDOW_MS = 60000;
const CHAT_HISTORY_LIMIT = 200;

const Chat = {

    messagesEl: null,
    form: null,
    input: null,
    statusEl: null,
    onlineDot: null,
    typingEl: null,
    imageInput: null,
    imagePreview: null,
    imagePreviewImg: null,
    imageRemoveBtn: null,

    pendingImage: null,
    typingTimeout: null,
    isTyping: false,
    presenceInterval: null,
    initialized: false,

    messages: [],
    channels: [],

    init(){

        /* Guard against being called more than once (SupabaseSync
           calls this every time auth state settles). */

        if (this.initialized) return;

        if (typeof SupabaseSync === "undefined" || !SupabaseSync.currentUser) return;

        this.initialized = true;

        this.cacheDOM();
        this.bindEvents();

        this.listen();
        this.listenToTyping();
        this.listenToPresence();
        this.startPresenceHeartbeat();

        console.log("✅ Chat Loaded");

    },

    cacheDOM(){

        this.messagesEl = document.getElementById("chatMessages");
        this.form = document.getElementById("chatForm");
        this.input = document.getElementById("chatInput");
        this.statusEl = document.getElementById("chatStatus");
        this.onlineDot = document.getElementById("chatOnlineDot");
        this.typingEl = document.getElementById("chatTypingIndicator");

        this.imageInput = document.getElementById("chatImageInput");
        this.imagePreview = document.getElementById("chatImagePreview");
        this.imagePreviewImg = document.getElementById("chatImagePreviewImg");
        this.imageRemoveBtn = document.getElementById("chatImageRemoveBtn");

    },

    bindEvents(){

        if (this.form) {

            this.form.addEventListener("submit", this.sendMessage.bind(this));

        }

        if (this.input) {

            this.input.addEventListener("input", this.handleTypingInput.bind(this));

        }

        if (this.imageInput) {

            this.imageInput.addEventListener("change", this.handleImageSelect.bind(this));

        }

        if (this.imageRemoveBtn) {

            this.imageRemoveBtn.addEventListener("click", () => {

                this.pendingImage = null;

                if (this.imagePreview) this.imagePreview.style.display = "none";
                if (this.imageInput) this.imageInput.value = "";

            });

        }

    },

    myName(){

        return (Storage.get("profile") || {}).name
            || SupabaseSync.currentUser.user_metadata?.name
            || "Anonymous";

    },

    /* ==========================================================
       SEND (text + optional image)
    ========================================================== */

    async handleImageSelect(){

        const file = this.imageInput.files?.[0];

        if (!file) return;

        this.pendingImage = await Utils.compressImage(file, 700, 0.7);

        if (this.imagePreviewImg) this.imagePreviewImg.src = this.pendingImage;
        if (this.imagePreview) this.imagePreview.style.display = "flex";

    },

    async sendMessage(e){

        e.preventDefault();

        const text = this.input.value.trim();
        const image = this.pendingImage;

        if ((!text && !image) || !SupabaseSync.currentUser) return;

        this.input.value = "";
        this.pendingImage = null;

        if (this.imagePreview) this.imagePreview.style.display = "none";
        if (this.imageInput) this.imageInput.value = "";

        this.input.disabled = true;

        this.setTyping(false);

        try {

            const { error } = await supabaseClient
                .from("chat_messages")
                .insert({

                    user_id: SupabaseSync.currentUser.id,
                    user_name: this.myName(),
                    message: text,
                    image: image || null

                });

            if (error) throw error;

        } catch (err) {

            Toast.error("Message failed to send: " + err.message);

        } finally {

            this.input.disabled = false;
            this.input.focus();

        }

    },

    /* ==============================
       DELETE OWN MESSAGE
    ============================== */

    deleteMessage(id){

        if (!confirm("Delete this message?")) return;

        supabaseClient
            .from("chat_messages")
            .delete()
            .eq("id", id)
            .then(({ error }) => {

                if (error) Toast.error("Could not delete: " + error.message);

            });

    },

    /* ==========================================================
       TYPING INDICATOR
    ========================================================== */

    handleTypingInput(){

        this.setTyping(true);

        clearTimeout(this.typingTimeout);

        this.typingTimeout = setTimeout(() => {

            this.setTyping(false);

        }, TYPING_TIMEOUT_MS);

    },

    setTyping(isTyping){

        if (!SupabaseSync.currentUser || this.isTyping === isTyping) return;

        this.isTyping = isTyping;

        supabaseClient
            .from("typing_status")
            .upsert({

                user_id: SupabaseSync.currentUser.id,
                user_name: this.myName(),
                is_typing: isTyping,
                updated_at: new Date().toISOString()

            }, { onConflict: "user_id" })
            .then(() => {});

    },

    listenToTyping(){

        if (!this.typingEl) return;

        this.renderTyping([]);

        supabaseClient
            .from("typing_status")
            .select("*")
            .then(({ data }) => this.renderTyping(data || []));

        const channel = supabaseClient
            .channel("typing_status_changes")
            .on("postgres_changes",
                { event: "*", schema: "public", table: "typing_status" },
                () => {

                    supabaseClient
                        .from("typing_status")
                        .select("*")
                        .then(({ data }) => this.renderTyping(data || []));

                }
            )
            .subscribe();

        this.channels.push(channel);

    },

    renderTyping(rows){

        if (!this.typingEl) return;

        const myId = SupabaseSync.currentUser ? SupabaseSync.currentUser.id : null;

        const typingNames = rows
            .filter(row => row.user_id !== myId && row.is_typing)
            .map(row => row.user_name);

        if (typingNames.length === 0) {

            this.typingEl.textContent = "";

        } else if (typingNames.length === 1) {

            this.typingEl.textContent = `${typingNames[0]} is typing...`;

        } else {

            this.typingEl.textContent = `${typingNames.join(", ")} are typing...`;

        }

    },

    /* ==========================================================
       ONLINE PRESENCE (heartbeat-based)
    ========================================================== */

    startPresenceHeartbeat(){

        if (!SupabaseSync.currentUser) return;

        const beat = () => {

            supabaseClient
                .from("presence")
                .upsert({

                    user_id: SupabaseSync.currentUser.id,
                    user_name: this.myName(),
                    status: "online",
                    last_seen: new Date().toISOString()

                }, { onConflict: "user_id" })
                .then(() => {});

        };

        beat();

        this.presenceInterval = setInterval(beat, PRESENCE_HEARTBEAT_MS);

        window.addEventListener("beforeunload", () => {

            /* Best-effort - the browser may not wait for this to finish,
               but stale presence rows still age out of the online window. */

            if (!SupabaseSync.currentUser) return;

            supabaseClient
                .from("presence")
                .update({ status: "offline" })
                .eq("user_id", SupabaseSync.currentUser.id);

        });

    },

    listenToPresence(){

        this.loadPresence();

        const channel = supabaseClient
            .channel("presence_changes")
            .on("postgres_changes",
                { event: "*", schema: "public", table: "presence" },
                () => this.loadPresence()
            )
            .subscribe();

        this.channels.push(channel);

    },

    loadPresence(){

        supabaseClient
            .from("presence")
            .select("*")
            .then(({ data, error }) => {

                if (error) return;

                const now = Date.now();

                const onlineCount = (data || []).filter(row => {

                    const lastSeenMs = row.last_seen ? new Date(row.last_seen).getTime() : 0;

                    return row.status === "online" && (now - lastSeenMs) < PRESENCE_ONLINE_WINDOW_MS;

                }).length;

                if (this.onlineDot) {

                    this.onlineDot.title = `${onlineCount} online`;
                    this.onlineDot.classList.toggle("has-online", onlineCount > 0);

                }

            });

    },

    /* ==============================
       LIVE LISTEN (messages)
    ============================== */

    listen(){

        if (!this.messagesEl) return;

        this.loadMessages();

        const channel = supabaseClient
            .channel("chat_messages_changes")
            .on("postgres_changes",
                { event: "INSERT", schema: "public", table: "chat_messages" },
                (payload) => {

                    this.messages.push(payload.new);

                    if (this.messages.length > CHAT_HISTORY_LIMIT) {

                        this.messages = this.messages.slice(-CHAT_HISTORY_LIMIT);

                    }

                    if (this.statusEl) this.statusEl.textContent = "Live";

                    this.render(this.messages);

                }
            )
            .on("postgres_changes",
                { event: "DELETE", schema: "public", table: "chat_messages" },
                (payload) => {

                    this.messages = this.messages.filter(m => m.id !== payload.old.id);
                    this.render(this.messages);

                }
            )
            .subscribe((status) => {

                if (status === "SUBSCRIBED") {

                    if (this.statusEl) this.statusEl.textContent = "Live";

                } else if (status === "CLOSED" || status === "CHANNEL_ERROR") {

                    if (this.statusEl) this.statusEl.textContent = "Offline";

                }

            });

        this.channels.push(channel);

    },

    async loadMessages(){

        try {

            const { data, error } = await supabaseClient
                .from("chat_messages")
                .select("*")
                .order("created_at", { ascending: true })
                .limit(CHAT_HISTORY_LIMIT);

            if (error) throw error;

            this.messages = data || [];

            if (this.statusEl) this.statusEl.textContent = "Live";

            this.render(this.messages);

        } catch (err) {

            if (this.statusEl) this.statusEl.textContent = "Offline";

            console.warn("Chat load error:", err.message);

        }

    },

    /* ==============================
       RENDER
    ============================== */

    render(messages){

        if (!this.messagesEl) return;

        if (messages.length === 0) {

            this.messagesEl.innerHTML = `
                <div class="empty-state">
                    <i class="fa-solid fa-comments"></i>
                    <h3>No Messages Yet</h3>
                    <p>Say hello to the team!</p>
                </div>
            `;

            return;

        }

        const myId = SupabaseSync.currentUser ? SupabaseSync.currentUser.id : null;

        this.messagesEl.innerHTML = messages.map(msg => {

            const isMe = msg.user_id === myId;

            const time = msg.created_at
                ? new Date(msg.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                : "";

            return `
                <div class="chat-bubble-row ${isMe ? "me" : ""}">
                    <div class="chat-bubble">
                        ${!isMe ? `<span class="chat-sender">${Utils.escapeHtml(msg.user_name || "Anonymous")}</span>` : ""}
                        ${msg.image ? `<img class="chat-image" src="${msg.image}" alt="attachment">` : ""}
                        ${msg.message ? `<span class="chat-text">${Utils.escapeHtml(msg.message)}</span>` : ""}
                        <span class="chat-time">${time}</span>
                        ${isMe ? `<button class="chat-delete-btn" data-id="${msg.id}"><i class="fa-solid fa-trash"></i></button>` : ""}
                    </div>
                </div>
            `;

        }).join("");

        this.messagesEl.querySelectorAll(".chat-delete-btn").forEach(btn => {

            btn.addEventListener("click", () => {

                this.deleteMessage(btn.dataset.id);

            });

        });

        this.messagesEl.scrollTop = this.messagesEl.scrollHeight;

    }

};
