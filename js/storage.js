/* ==========================================================
   LifeOS v1.0
   Storage Manager
========================================================== */

"use strict";

const STORAGE_KEY = "lifeos-data";
const STORAGE_VERSION = "1.0.0";

/* ==========================================================
DEFAULT DATA
========================================================== */

const DEFAULT_DATA = {

    version: STORAGE_VERSION,

    profile: {
        name: "Guest",
        avatar: "",
        theme: "light",
        language: "en"
    },

    dashboard: {},

    tasks: [],

    trash: [],

    habits: [],

    habitGoals: {
        daily: 3,
        weekly: 15
    },

    calendar: [],

    study: [],

    subjects: [],

    flashcards: [],

    imatProgress: {},

    examCountdown: {
        name: "Exam Day",
        date: ""
    },

    revisions: [],

    notes: "",

    journal: [],

    water: [],

    waterGoal: 2000,

    sleep: [],

    mood: [],

    memories: [],

    settings: {},

    xp: 0,

    lifetimeStats: {
        tasksCompleted: 0,
        habitsCompleted: 0,
        pomodoroSessions: 0,
        memoriesSaved: 0
    },

    unlockedAchievements: []

};
const Storage = {

    data:null,

    init(){

        this.load();

    },

    load(){

        const saved=localStorage.getItem(STORAGE_KEY);

        if(saved){

            this.data=JSON.parse(saved);

            /* Fill in any keys added in later versions
               (e.g. "trash") that older saved data won't have */

            Object.keys(DEFAULT_DATA).forEach(key=>{

                if(this.data[key]===undefined){

                    this.data[key]=JSON.parse(JSON.stringify(DEFAULT_DATA[key]));

                }

            });

            this.save();

        }else{

            this.data=JSON.parse(JSON.stringify(DEFAULT_DATA));

            this.save();

        }

    },

    save(){

        localStorage.setItem(

            STORAGE_KEY,

            JSON.stringify(this.data)

        );

    },

    reset(){

        this.data=JSON.parse(JSON.stringify(DEFAULT_DATA));

        this.save();

    }

};
/* ==========================================================
CRUD
========================================================== */

Storage.get=function(key){

    return this.data[key];

}

Storage.set=function(key,value){

    this.data[key]=value;

    this.save();

}

Storage.push=function(key,item){

    this.data[key].push(item);

    this.save();

}

Storage.remove=function(key,id){

    this.data[key]=

    this.data[key].filter(

        item=>item.id!==id

    );

    this.save();

}
/* ==========================================================
EXPORT JSON
========================================================== */

Storage.exportJSON=function(){

    const blob=new Blob(

        [

            JSON.stringify(this.data,null,2)

        ],

        {

            type:"application/json"

        }

    );

    const url=URL.createObjectURL(blob);

    const a=document.createElement("a");

    a.href=url;

    a.download="LifeOS_Backup.json";

    a.click();

}/* ==========================================================
IMPORT JSON
========================================================== */

Storage.importJSON=function(file){

    const reader=new FileReader();

    reader.onload=(e)=>{

        this.data=

        JSON.parse(e.target.result);

        this.save();

        location.reload();

    }

    reader.readAsText(file);

}