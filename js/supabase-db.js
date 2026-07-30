"use strict";

/* ==========================================================
   LifeOS - Supabase Database Helper (Drop-in replacement for FirestoreDB)
   
   Generic wrapper for Supabase database operations.
   Matches the FirestoreDB interface for easy migration.
   
   All operations automatically filter by user_id for security.
========================================================== */

const SupabaseDB = {

    /* ==============================
       GET ALL documents in a table
       Returns array of {id, ...fields}
    ============================== */

    async getAll(tableName) {
        if (!SupabaseSync.currentUser) {
            console.warn(`SupabaseDB.getAll("${tableName}"): No user logged in`);
            return [];
        }

        try {
            const { data, error } = await supabaseClient
                .from(tableName)
                .select('*')
                .eq('user_id', SupabaseSync.currentUser.id)
                .order('created_at', { ascending: false });

            if (error) throw error;

            return data || [];

        } catch (err) {
            console.warn(`SupabaseDB.getAll("${tableName}") failed:`, err.message);
            return [];
        }
    },

    /* ==============================
       GET ONE document by ID
       Returns {id, ...fields} or null
    ============================== */

    async getDoc(tableName, id) {
        if (!SupabaseSync.currentUser) {
            console.warn(`SupabaseDB.getDoc("${tableName}", "${id}"): No user logged in`);
            return null;
        }

        try {
            const { data, error } = await supabaseClient
                .from(tableName)
                .select('*')
                .eq('id', id)
                .eq('user_id', SupabaseSync.currentUser.id)
                .single();

            if (error) {
                // Not found is not an error, just return null
                if (error.code === 'PGRST116') return null;
                throw error;
            }

            return data;

        } catch (err) {
            console.warn(`SupabaseDB.getDoc("${tableName}", "${id}") failed:`, err.message);
            return null;
        }
    },

    /* ==============================
       CREATE or UPDATE a document
       If id provided: update/upsert
       If no id: create new with auto-generated UUID
       Returns the document ID
    ============================== */

    async setDoc(tableName, id, data) {
        if (!SupabaseSync.currentUser) {
            console.warn(`SupabaseDB.setDoc("${tableName}"): No user logged in`);
            return null;
        }

        try {
            const payload = {
                ...data,
                user_id: SupabaseSync.currentUser.id
            };

            if (id) {
                // Update existing document
                const { data: result, error } = await supabaseClient
                    .from(tableName)
                    .upsert({ ...payload, id })
                    .select()
                    .single();

                if (error) throw error;

                return result.id;

            } else {
                // Create new document
                const { data: result, error } = await supabaseClient
                    .from(tableName)
                    .insert(payload)
                    .select()
                    .single();

                if (error) throw error;

                return result.id;
            }

        } catch (err) {
            console.warn(`SupabaseDB.setDoc("${tableName}") failed:`, err.message);
            return null;
        }
    },

    /* ==============================
       DELETE a document
       Returns true on success, false on failure
    ============================== */

    async deleteDoc(tableName, id) {
        if (!SupabaseSync.currentUser) {
            console.warn(`SupabaseDB.deleteDoc("${tableName}", "${id}"): No user logged in`);
            return false;
        }

        try {
            const { error } = await supabaseClient
                .from(tableName)
                .delete()
                .eq('id', id)
                .eq('user_id', SupabaseSync.currentUser.id);

            if (error) throw error;

            return true;

        } catch (err) {
            console.warn(`SupabaseDB.deleteDoc("${tableName}", "${id}") failed:`, err.message);
            return false;
        }
    },

    /* ==============================
       LISTEN TO A SINGLE DOCUMENT
       For modules that store one doc with a list inside
       Callback receives (data, error)
    ============================== */

    listenToDoc(tableName, id, callback) {
        if (!SupabaseSync.currentUser) {
            console.warn(`SupabaseDB.listenToDoc("${tableName}", "${id}"): No user logged in`);
            return () => {};
        }

        // Initial load
        this.getDoc(tableName, id).then(data => {
            callback(data, null);
        });

        // Subscribe to changes
        const channel = supabaseClient
            .channel(`${tableName}_${id}_changes`)
            .on('postgres_changes',
                {
                    event: '*',
                    schema: 'public',
                    table: tableName,
                    filter: `id=eq.${id}`
                },
                async (payload) => {
                    if (payload.eventType === 'DELETE') {
                        callback(null, null);
                    } else {
                        const data = await this.getDoc(tableName, id);
                        callback(data, null);
                    }
                }
            )
            .subscribe();

        // Return unsubscribe function
        return () => {
            supabaseClient.removeChannel(channel);
        };
    },

    /* ==============================
       LISTEN TO A COLLECTION
       Callback receives array of {id, ...fields} every time collection changes
       Returns unsubscribe function
    ============================== */

    listenToCollection(tableName, callback) {
        if (!SupabaseSync.currentUser) {
            console.warn(`SupabaseDB.listenToCollection("${tableName}"): No user logged in`);
            return () => {};
        }

        // Initial load
        this.getAll(tableName).then(data => {
            callback(data, null);
        });

        // Subscribe to changes
        const channel = supabaseClient
            .channel(`${tableName}_collection_changes`)
            .on('postgres_changes',
                {
                    event: '*',
                    schema: 'public',
                    table: tableName,
                    filter: `user_id=eq.${SupabaseSync.currentUser.id}`
                },
                async () => {
                    // Reload all data when anything changes
                    const data = await this.getAll(tableName);
                    callback(data, null);
                }
            )
            .subscribe();

        // Return unsubscribe function
        return () => {
            supabaseClient.removeChannel(channel);
        };
    },

    /* ==============================
       BLOB STORE (generic "one JSON value under one key")
       -----------------------------------------------------
       Tasks/Habits/Calendar/Study/Memories all cache their data
       as a single array in localStorage and historically synced
       it as ONE Firestore document (e.g. users/{uid}/tasks/data).

       The normalized Postgres tables (tasks, habits, calendar_events...)
       do NOT have a matching "list"/"value" column - they're one
       row per item. Writing {list: [...]} into them fails.

       user_settings(user_id, key, value JSONB) is the real generic
       key-value table for exactly this "single JSON blob" shape,
       so blob-pattern modules should sync through it instead of
       through their normalized table.
    ============================== */

    async getBlob(key) {
        if (!SupabaseSync.currentUser) return null;

        try {
            const { data, error } = await supabaseClient
                .from('user_settings')
                .select('value')
                .eq('user_id', SupabaseSync.currentUser.id)
                .eq('key', key)
                .maybeSingle();

            if (error) throw error;

            return data ? data.value : null;

        } catch (err) {
            console.warn(`SupabaseDB.getBlob("${key}") failed:`, err.message);
            return null;
        }
    },

    async setBlob(key, value) {
        if (!SupabaseSync.currentUser) return false;

        try {
            const { error } = await supabaseClient
                .from('user_settings')
                .upsert(
                    { user_id: SupabaseSync.currentUser.id, key, value, updated_at: new Date().toISOString() },
                    { onConflict: 'user_id,key' }
                );

            if (error) throw error;

            return true;

        } catch (err) {
            console.warn(`SupabaseDB.setBlob("${key}") failed:`, err.message);
            return false;
        }
    },

    /* Same shape as listenToDoc: fires callback(value, null) once on
       initial load, then again whenever the row changes. */

    listenToBlob(key, callback) {
        if (!SupabaseSync.currentUser) {
            console.warn(`SupabaseDB.listenToBlob("${key}"): No user logged in`);
            return () => {};
        }

        this.getBlob(key).then(value => callback(value, null));

        const channel = supabaseClient
            .channel(`blob_${key}_changes`)
            .on('postgres_changes',
                {
                    event: '*',
                    schema: 'public',
                    table: 'user_settings',
                    filter: `user_id=eq.${SupabaseSync.currentUser.id}`
                },
                async (payload) => {
                    const row = payload.new && payload.new.key === key ? payload.new
                        : payload.old && payload.old.key === key ? null
                        : undefined;

                    if (row === undefined) return; // change was for a different key

                    if (payload.eventType === 'DELETE') {
                        callback(null, null);
                    } else {
                        callback(row.value, null);
                    }
                }
            )
            .subscribe();

        return () => {
            supabaseClient.removeChannel(channel);
        };
    }

};

console.log("✅ Supabase DB helper loaded");
