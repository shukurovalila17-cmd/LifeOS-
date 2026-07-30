"use strict";

/* ==========================================================
   LifeOS - Supabase Realtime Helper
   
   Manages real-time subscriptions for chat, leaderboard, presence, etc.
   Handles connection status and auto-reconnection.
========================================================== */

const SupabaseRealtime = {

    subscriptions: new Map(),
    connectionStatus: 'disconnected',

    /* ==============================
       SUBSCRIBE to table changes
       
       @param tableName - Table to watch
       @param callback - Function to call on changes
       @param filter - Optional filter (e.g., "user_id=eq.123")
       @returns unsubscribe function
    ============================== */

    subscribe(tableName, callback, filter = null) {
        const channelName = `${tableName}_${filter || 'all'}`;

        // If already subscribed, return existing
        if (this.subscriptions.has(channelName)) {
            console.log(`Already subscribed to ${channelName}`);
            return this.subscriptions.get(channelName).unsubscribe;
        }

        const channelConfig = {
            event: '*',
            schema: 'public',
            table: tableName
        };

        if (filter) {
            channelConfig.filter = filter;
        }

        const channel = supabaseClient
            .channel(channelName)
            .on('postgres_changes', channelConfig, (payload) => {
                callback(payload);
            })
            .subscribe((status) => {
                if (status === 'SUBSCRIBED') {
                    console.log(`✅ Subscribed to ${tableName}`);
                    this.connectionStatus = 'connected';
                } else if (status === 'CLOSED') {
                    console.log(`❌ Disconnected from ${tableName}`);
                    this.connectionStatus = 'disconnected';
                }
            });

        // Store subscription
        this.subscriptions.set(channelName, {
            channel: channel,
            unsubscribe: () => this.unsubscribe(channelName)
        });

        return () => this.unsubscribe(channelName);
    },

    /* ==============================
       UNSUBSCRIBE from a channel
    ============================== */

    unsubscribe(channelName) {
        const sub = this.subscriptions.get(channelName);

        if (sub) {
            supabaseClient.removeChannel(sub.channel);
            this.subscriptions.delete(channelName);
            console.log(`Unsubscribed from ${channelName}`);
        }
    },

    /* ==============================
       UNSUBSCRIBE from all channels
    ============================== */

    unsubscribeAll() {
        for (const [channelName, sub] of this.subscriptions.entries()) {
            supabaseClient.removeChannel(sub.channel);
        }

        this.subscriptions.clear();
        console.log('Unsubscribed from all channels');
    },

    /* ==============================
       GET connection status
    ============================== */

    getStatus() {
        return this.connectionStatus;
    }

};

console.log("✅ Supabase Realtime helper loaded");
