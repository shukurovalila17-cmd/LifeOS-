"use strict";

/* ==========================================================
   LifeOS - Supabase Configuration
   
   This connects LifeOS to your Supabase project.
   
   NOTE: The anon/public key is safe to expose in client code.
   Row Level Security (RLS) policies protect your data.
========================================================== */

const SUPABASE_URL = "https://wcecysolhgfllommdkpd.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_4qlNEG6OR-QB1aeiM7DSZw_PXFuz9wi";

const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

console.log("✅ Supabase client initialized");
