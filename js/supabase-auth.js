"use strict";

/* ==========================================================
   LifeOS - Supabase Authentication Module
   
   Covers: Register, Login, Logout, Session Persistence,
   Email Verification, Password Reset, Google OAuth,
   Profile Creation, Role Support
========================================================== */

const SupabaseAuth = {

    errorEl: null,

    init() {
        this.errorEl = document.getElementById("authError");

        const loginForm = document.getElementById("loginForm");
        const registerForm = document.getElementById("registerForm");
        const googleBtn = document.getElementById("googleLoginBtn");
        const forgotLink = document.getElementById("forgotPasswordLink");

        if (loginForm) {
            loginForm.addEventListener("submit", this.login.bind(this));
        }

        if (registerForm) {
            registerForm.addEventListener("submit", this.register.bind(this));
        }

        if (googleBtn) {
            googleBtn.addEventListener("click", this.googleLogin.bind(this));
        }

        if (forgotLink) {
            forgotLink.addEventListener("click", this.forgotPassword.bind(this));
        }

        // Check if already logged in and redirect
        this.checkSession();
    },

    async checkSession() {
        const { data: { session } } = await supabaseClient.auth.getSession();
        
        if (session) {
            const loginForm = document.getElementById("loginForm");
            const registerForm = document.getElementById("registerForm");
            
            if (loginForm || registerForm) {
                window.location.href = "index.html";
            }
        }
    },

    showError(message) {
        if (this.errorEl) {
            this.errorEl.textContent = message;
            this.errorEl.className = "auth-error";
        }
    },

    showInfo(message) {
        if (this.errorEl) {
            this.errorEl.textContent = message;
            this.errorEl.className = "auth-error auth-info";
        }
    },

    setLoading(form, isLoading) {
        const btn = form.querySelector("button[type='submit']");
        
        if (!btn) return;
        
        btn.disabled = isLoading;
        btn.dataset.originalText = btn.dataset.originalText || btn.textContent;
        btn.textContent = isLoading ? "Please wait..." : btn.dataset.originalText;
    },

    /* ==========================================================
       CREATE USER PROFILE & LEADERBOARD ENTRY
    ========================================================== */

    async createUserProfile(user, name) {
        try {
            // Create profile
            const { error: profileError } = await supabaseClient
                .from('profiles')
                .upsert({
                    id: user.id,
                    name: name || user.user_metadata?.name || user.email,
                    email: user.email,
                    role: 'user',
                    email_verified: user.email_confirmed_at !== null,
                    display_name: name || user.user_metadata?.name || user.email
                });

            if (profileError) {
                console.warn("Profile creation warning:", profileError.message);
            }

            // Create leaderboard entry
            const { error: leaderboardError } = await supabaseClient
                .from('leaderboard')
                .upsert({
                    user_id: user.id,
                    name: name || user.user_metadata?.name || "Anonymous",
                    xp: 0,
                    level: 1,
                    tasks_completed: 0,
                    habits_completed: 0,
                    pomodoro_sessions: 0,
                    best_habit_streak: 0,
                    achievements_count: 0
                });

            if (leaderboardError) {
                console.warn("Leaderboard creation warning:", leaderboardError.message);
            }

            return true;
        } catch (err) {
            console.error("Error creating user profile:", err);
            return false;
        }
    },

    /* ==========================================================
       REGISTER
    ========================================================== */

    async register(e) {
        e.preventDefault();

        const form = e.target;
        const name = document.getElementById("registerName").value.trim();
        const email = document.getElementById("registerEmail").value.trim();
        const password = document.getElementById("registerPassword").value;

        if (!name || !email || !password) {
            this.showError("Please fill in all fields");
            return;
        }

        if (password.length < 6) {
            this.showError("Password must be at least 6 characters");
            return;
        }

        this.setLoading(form, true);

        try {
            // Sign up with Supabase
            const { data, error } = await supabaseClient.auth.signUp({
                email: email,
                password: password,
                options: {
                    data: {
                        name: name,
                        display_name: name
                    },
                    emailRedirectTo: window.location.origin + '/index.html'
                }
            });

            if (error) throw error;

            if (data.user) {
                // Create profile and leaderboard entry
                await this.createUserProfile(data.user, name);

                // Show success message about email verification
                this.showInfo("Account created! Please check your email to verify your account.");
                
                // Still redirect to app (they can use it but will see verification banner)
                setTimeout(() => {
                    window.location.href = "index.html";
                }, 2000);
            }

        } catch (err) {
            this.setLoading(form, false);
            this.showError(this.friendlyError(err));
        }
    },

    /* ==========================================================
       LOGIN
    ========================================================== */

    async login(e) {
        e.preventDefault();

        const form = e.target;
        const email = document.getElementById("loginEmail").value.trim();
        const password = document.getElementById("loginPassword").value;

        if (!email || !password) {
            this.showError("Please fill in all fields");
            return;
        }

        this.setLoading(form, true);

        try {
            const { data, error } = await supabaseClient.auth.signInWithPassword({
                email: email,
                password: password
            });

            if (error) throw error;

            window.location.href = "index.html";

        } catch (err) {
            this.setLoading(form, false);
            this.showError(this.friendlyError(err));
        }
    },

    /* ==========================================================
       GOOGLE LOGIN (OAuth)
    ========================================================== */

    async googleLogin() {
        try {
            const { data, error } = await supabaseClient.auth.signInWithOAuth({
                provider: 'google',
                options: {
                    redirectTo: window.location.origin + '/index.html'
                }
            });

            if (error) throw error;

            // OAuth redirect happens automatically
            // User will be redirected back to the app after Google auth

        } catch (err) {
            this.showError(this.friendlyError(err));
        }
    },

    /* ==========================================================
       FORGOT PASSWORD
    ========================================================== */

    async forgotPassword(e) {
        if (e) e.preventDefault();

        const email = (document.getElementById("loginEmail")?.value || "").trim();

        if (!email) {
            this.showError("Enter your email above first, then click 'Forgot password?'");
            return;
        }

        try {
            const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
                redirectTo: window.location.origin + '/reset-password.html'
            });

            if (error) throw error;

            this.showInfo(`Password reset email sent to ${email}. Check your inbox.`);

        } catch (err) {
            this.showError(this.friendlyError(err));
        }
    },

    /* ==========================================================
       LOGOUT
    ========================================================== */

    async logout() {
        try {
            const { error } = await supabaseClient.auth.signOut();
            
            if (error) throw error;

            window.location.href = "login.html";

        } catch (err) {
            console.error("Logout error:", err);
            // Force redirect anyway
            window.location.href = "login.html";
        }
    },

    /* ==========================================================
       GET CURRENT USER
    ========================================================== */

    async getCurrentUser() {
        const { data: { session } } = await supabaseClient.auth.getSession();
        return session?.user || null;
    },

    /* ==========================================================
       FRIENDLY ERROR MESSAGES
    ========================================================== */

    friendlyError(err) {
        const message = err.message || err.toString();

        // Supabase error messages
        if (message.includes("Invalid login credentials")) {
            return "Incorrect email or password.";
        }
        if (message.includes("Email not confirmed")) {
            return "Please verify your email before logging in.";
        }
        if (message.includes("User already registered")) {
            return "That email is already registered. Try logging in instead.";
        }
        if (message.includes("invalid email")) {
            return "Please enter a valid email address.";
        }
        if (message.includes("Password should be at least")) {
            return "Password must be at least 6 characters.";
        }
        if (message.includes("Failed to fetch")) {
            return "Network error - check your internet connection.";
        }

        // Default to original message
        return message;
    }

};

// Initialize on page load
document.addEventListener("DOMContentLoaded", () => {
    SupabaseAuth.init();
});

console.log("✅ Supabase Auth module loaded");
