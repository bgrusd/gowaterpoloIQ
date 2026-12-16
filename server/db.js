/**
 * Persistent Full-Stack Database Layer (JSON disk-backed store with seed templates).
 * Stores users, role-based sessions, reaction-time attempts, watched clips,
 * published/draft IQ drills, and automated YouTube -> Gemini ingestion jobs.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { capDrillWhyOptions, generate250TacticalDrills } from "./playbooks/tacticalLibrary250.js";
export { capDrillWhyOptions };
import { INITIAL_PLAYBOOK_PLAYS, WATER_POLO_TECHNIQUES } from "./playbooks/teamPlaybookData.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, "data");
const DB_FILE = path.join(DATA_DIR, "store.json");

export const TACTICAL_2D_TEMPLATES = {
  "6on5-weak-post": {
    ballCarrierAtFreeze: "O5",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:14,y:15},{id:"O2",num:"2",x:38,y:15},{id:"O3",num:"3",x:61,y:15},{id:"O4",num:"4",x:32,y:36},{id:"O5",num:"5",x:66,y:37},{id:"O6",num:"6",x:86,y:16}],
      offenseFreeze: [{id:"O1",num:"1",x:14,y:15},{id:"O2",num:"2",x:37,y:14},{id:"O3",num:"3",x:62,y:15},{id:"O4",num:"4",x:33,y:35},{id:"O5",num:"5",x:65,y:34},{id:"O6",num:"6",x:86,y:15}],
      defenseStart: [{id:"X1",num:"X1",x:22,y:19},{id:"X2",num:"X2",x:37,y:28},{id:"X3",num:"X3",x:60,y:27},{id:"X4",num:"X4",x:78,y:18},{id:"X5",num:"X5",x:46,y:16}],
      defenseFreeze: [{id:"X1",num:"X1",x:22,y:18},{id:"X2",num:"X2",x:43,y:29},{id:"X3",num:"X3",x:64,y:28},{id:"X4",num:"X4",x:80,y:17},{id:"X5",num:"X5",x:59,y:15}],
      ballEvents: [{t:0,holder:"O4"},{t:0.45,from:"O4",to:"O5",duration:0.35},{t:0.85,holder:"O5"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:14,y:15},{id:"O2",num:"2",x:39,y:13},{id:"O3",num:"3",x:63,y:15},{id:"O4",num:"4",x:34,y:34},{id:"O5",num:"5",x:64,y:33},{id:"O6",num:"6",x:86,y:15}],
      defenseEnd: [{id:"X1",num:"X1",x:33,y:18},{id:"X2",num:"X2",x:46,y:22},{id:"X3",num:"X3",x:64,y:30},{id:"X4",num:"X4",x:75,y:18},{id:"X5",num:"X5",x:48,y:15}],
      ballEvents: [{t:0,holder:"O5",pump:true},{t:0.28,from:"O5",to:"O2",duration:0.28},{t:0.68,from:"O2",toPoint:{x:46,y:6.5},duration:0.22,isShot:true}],
      highlightZone: {x:38,y:14,r:9,label:"Open Weak Post"}
    }
  },
  "6on5-skip-wing": {
    ballCarrierAtFreeze: "O1",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:15,y:18},{id:"O2",num:"2",x:28,y:37},{id:"O3",num:"3",x:50,y:44},{id:"O4",num:"4",x:72,y:37},{id:"O5",num:"5",x:85,y:18},{id:"O6",num:"6",x:50,y:16}],
      offenseFreeze: [{id:"O1",num:"1",x:15,y:17},{id:"O2",num:"2",x:29,y:35},{id:"O3",num:"3",x:49,y:42},{id:"O4",num:"4",x:71,y:35},{id:"O5",num:"5",x:84,y:16},{id:"O6",num:"6",x:48,y:16}],
      defenseStart: [{id:"X1",num:"X1",x:24,y:20},{id:"X2",num:"X2",x:35,y:30},{id:"X3",num:"X3",x:50,y:23},{id:"X4",num:"X4",x:64,y:28},{id:"X5",num:"X5",x:68,y:18}],
      defenseFreeze: [{id:"X1",num:"X1",x:21,y:18},{id:"X2",num:"X2",x:31,y:29},{id:"X3",num:"X3",x:44,y:20},{id:"X4",num:"X4",x:64,y:30},{id:"X5",num:"X5",x:54,y:16}],
      ballEvents: [{t:0,holder:"O3"},{t:0.22,from:"O3",to:"O2",duration:0.25},{t:0.55,from:"O2",to:"O1",duration:0.28},{t:0.85,holder:"O1"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:15,y:17},{id:"O2",num:"2",x:29,y:35},{id:"O3",num:"3",x:50,y:41},{id:"O4",num:"4",x:71,y:34},{id:"O5",num:"5",x:82,y:15},{id:"O6",num:"6",x:48,y:16}],
      defenseEnd: [{id:"X1",num:"X1",x:21,y:18},{id:"X2",num:"X2",x:34,y:28},{id:"X3",num:"X3",x:47,y:18},{id:"X4",num:"X4",x:65,y:26},{id:"X5",num:"X5",x:70,y:16}],
      ballEvents: [{t:0,holder:"O1",pump:true},{t:0.25,from:"O1",to:"O5",duration:0.34},{t:0.70,from:"O5",toPoint:{x:55,y:6.5},duration:0.22,isShot:true}],
      highlightZone: {x:83,y:16,r:9,label:"Open Skip Lane"}
    }
  },
  "hc-mdrop": {
    ballCarrierAtFreeze: "O3",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:27,y:39},{id:"O3",num:"3",x:50,y:49},{id:"O4",num:"4",x:73,y:39},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:18}],
      offenseFreeze: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:26,y:38},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:74,y:38},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseStart: [{id:"X1",num:"X1",x:20,y:22},{id:"X2",num:"X2",x:30,y:36},{id:"X3",num:"X3",x:50,y:40},{id:"X4",num:"X4",x:70,y:36},{id:"X5",num:"X5",x:80,y:22},{id:"X6",num:"X6",x:50,y:13}],
      defenseFreeze: [{id:"X1",num:"X1",x:20,y:22},{id:"X2",num:"X2",x:28,y:36},{id:"X3",num:"X3",x:50,y:25},{id:"X4",num:"X4",x:72,y:36},{id:"X5",num:"X5",x:80,y:22},{id:"X6",num:"X6",x:50,y:13}],
      ballEvents: [{t:0,holder:"O4"},{t:0.45,from:"O4",to:"O3",duration:0.32},{t:0.80,holder:"O3"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:26,y:38},{id:"O3",num:"3",x:50,y:36},{id:"O4",num:"4",x:74,y:38},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseEnd: [{id:"X1",num:"X1",x:20,y:22},{id:"X2",num:"X2",x:30,y:35},{id:"X3",num:"X3",x:50,y:29},{id:"X4",num:"X4",x:70,y:35},{id:"X5",num:"X5",x:80,y:22},{id:"X6",num:"X6",x:50,y:13}],
      ballEvents: [{t:0,holder:"O3"},{t:0.55,holder:"O3",pump:true},{t:0.72,from:"O3",toPoint:{x:44.5,y:6.5},duration:0.22,isShot:true}],
      highlightZone: {x:50,y:36,r:10,label:"Open 6m Lane"}
    }
  },
  "hc-wing-crash": {
    ballCarrierAtFreeze: "O4",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:16,y:21},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:84,y:21},{id:"O6",num:"6",x:50,y:18}],
      offenseFreeze: [{id:"O1",num:"1",x:17,y:20},{id:"O2",num:"2",x:29,y:38},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:72,y:38},{id:"O5",num:"5",x:84,y:21},{id:"O6",num:"6",x:49,y:17}],
      defenseStart: [{id:"X1",num:"X1",x:22,y:22},{id:"X2",num:"X2",x:31,y:36},{id:"X3",num:"X3",x:50,y:43},{id:"X4",num:"X4",x:70,y:35},{id:"X5",num:"X5",x:80,y:22},{id:"X6",num:"X6",x:50,y:13}],
      defenseFreeze: [{id:"X1",num:"X1",x:43,y:18},{id:"X2",num:"X2",x:30,y:36},{id:"X3",num:"X3",x:50,y:43},{id:"X4",num:"X4",x:71,y:35},{id:"X5",num:"X5",x:81,y:22},{id:"X6",num:"X6",x:50,y:13}],
      ballEvents: [{t:0,holder:"O5"},{t:0.45,from:"O5",to:"O4",duration:0.30},{t:0.80,holder:"O4"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:24,y:20},{id:"O2",num:"2",x:29,y:38},{id:"O3",num:"3",x:50,y:45},{id:"O4",num:"4",x:72,y:38},{id:"O5",num:"5",x:84,y:21},{id:"O6",num:"6",x:49,y:17}],
      defenseEnd: [{id:"X1",num:"X1",x:31,y:20},{id:"X2",num:"X2",x:30,y:32},{id:"X3",num:"X3",x:50,y:40},{id:"X4",num:"X4",x:69,y:34},{id:"X5",num:"X5",x:80,y:22},{id:"X6",num:"X6",x:50,y:13}],
      ballEvents: [{t:0,holder:"O4"},{t:0.12,from:"O4",to:"O3",duration:0.22},{t:0.38,from:"O3",to:"O1",duration:0.26},{t:0.68,from:"O1",toPoint:{x:46,y:6.5},duration:0.24,isShot:true}],
      highlightZone: {x:21,y:20,r:9.5,label:"Abandoned 1-Spot"}
    }
  },
  "hc-center-seal": {
    ballCarrierAtFreeze: "O2",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:15,y:20},{id:"O2",num:"2",x:29,y:39},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:85,y:20},{id:"O6",num:"6",x:52,y:19}],
      offenseFreeze: [{id:"O1",num:"1",x:15,y:19},{id:"O2",num:"2",x:29,y:36},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:85,y:20},{id:"O6",num:"6",x:47,y:17}],
      defenseStart: [{id:"X1",num:"X1",x:18,y:22},{id:"X2",num:"X2",x:31,y:37},{id:"X3",num:"X3",x:50,y:44},{id:"X4",num:"X4",x:70,y:37},{id:"X5",num:"X5",x:82,y:22},{id:"X6",num:"X6",x:52,y:15}],
      defenseFreeze: [{id:"X1",num:"X1",x:18,y:21},{id:"X2",num:"X2",x:31,y:34},{id:"X3",num:"X3",x:50,y:44},{id:"X4",num:"X4",x:70,y:37},{id:"X5",num:"X5",x:82,y:22},{id:"X6",num:"X6",x:51,y:14}],
      ballEvents: [{t:0,holder:"O3"},{t:0.42,from:"O3",to:"O2",duration:0.30},{t:0.78,holder:"O2"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:15,y:19},{id:"O2",num:"2",x:30,y:35},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:72,y:38},{id:"O5",num:"5",x:85,y:20},{id:"O6",num:"6",x:45,y:15}],
      defenseEnd: [{id:"X1",num:"X1",x:20,y:20},{id:"X2",num:"X2",x:32,y:34},{id:"X3",num:"X3",x:49,y:42},{id:"X4",num:"X4",x:69,y:36},{id:"X5",num:"X5",x:81,y:21},{id:"X6",num:"X6",x:48,y:14}],
      ballEvents: [{t:0,holder:"O2"},{t:0.18,from:"O2",to:"O6",duration:0.30},{t:0.70,from:"O6",toPoint:{x:47,y:6.5},duration:0.22,isShot:true}],
      highlightZone: {x:44,y:18,r:8,label:"Wet Entry Window"}
    }
  },
  "hc-backdoor-drive": {
    ballCarrierAtFreeze: "O2",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:14,y:20},{id:"O2",num:"2",x:29,y:39},{id:"O3",num:"3",x:50,y:48},{id:"O4",num:"4",x:72,y:38},{id:"O5",num:"5",x:85,y:20},{id:"O6",num:"6",x:46,y:18}],
      offenseFreeze: [{id:"O1",num:"1",x:14,y:20},{id:"O2",num:"2",x:29,y:38},{id:"O3",num:"3",x:50,y:48},{id:"O4",num:"4",x:61,y:29},{id:"O5",num:"5",x:85,y:20},{id:"O6",num:"6",x:37,y:17}],
      defenseStart: [{id:"X1",num:"X1",x:18,y:22},{id:"X2",num:"X2",x:31,y:36},{id:"X3",num:"X3",x:50,y:45},{id:"X4",num:"X4",x:68,y:40},{id:"X5",num:"X5",x:81,y:22},{id:"X6",num:"X6",x:46,y:14}],
      defenseFreeze: [{id:"X1",num:"X1",x:18,y:22},{id:"X2",num:"X2",x:31,y:35},{id:"X3",num:"X3",x:50,y:44},{id:"X4",num:"X4",x:67,y:35},{id:"X5",num:"X5",x:81,y:22},{id:"X6",num:"X6",x:39,y:14}],
      ballEvents: [{t:0,holder:"O3"},{t:0.35,from:"O3",to:"O2",duration:0.25},{t:0.65,holder:"O2"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:14,y:20},{id:"O2",num:"2",x:30,y:37},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:53,y:18},{id:"O5",num:"5",x:85,y:20},{id:"O6",num:"6",x:35,y:16}],
      defenseEnd: [{id:"X1",num:"X1",x:18,y:22},{id:"X2",num:"X2",x:32,y:34},{id:"X3",num:"X3",x:51,y:40},{id:"X4",num:"X4",x:59,y:22},{id:"X5",num:"X5",x:80,y:22},{id:"X6",num:"X6",x:38,y:14}],
      ballEvents: [{t:0,holder:"O2"},{t:0.16,from:"O2",to:"O4",duration:0.34},{t:0.68,from:"O4",toPoint:{x:53.5,y:6.5},duration:0.22,isShot:true}],
      highlightZone: {x:55,y:21,r:9.5,label:"Backdoor Drive Lane"}
    }
  },
  "counter-3on2": {
    ballCarrierAtFreeze: "O3",
    buildup: {
      duration: 2.6,
      offenseStart: [{id:"O1",num:"1",x:24,y:54},{id:"O2",num:"2",x:38,y:63},{id:"O3",num:"3",x:50,y:55},{id:"O5",num:"5",x:76,y:53}],
      offenseFreeze: [{id:"O1",num:"1",x:26,y:27},{id:"O2",num:"2",x:42,y:49},{id:"O3",num:"3",x:50,y:34},{id:"O5",num:"5",x:74,y:26}],
      defenseStart: [{id:"X3",num:"X3",x:50,y:42},{id:"X5",num:"X5",x:64,y:36},{id:"X2",num:"X2",x:35,y:60}],
      defenseFreeze: [{id:"X3",num:"X3",x:50,y:28},{id:"X5",num:"X5",x:67,y:23},{id:"X2",num:"X2",x:39,y:46}],
      ballEvents: [{t:0,holder:"O3"},{t:0.9,holder:"O3"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:31,y:17},{id:"O2",num:"2",x:44,y:43},{id:"O3",num:"3",x:50,y:30},{id:"O5",num:"5",x:72,y:19}],
      defenseEnd: [{id:"X3",num:"X3",x:49,y:27},{id:"X5",num:"X5",x:68,y:19},{id:"X2",num:"X2",x:40,y:39}],
      ballEvents: [{t:0,holder:"O3",pump:true},{t:0.24,from:"O3",to:"O1",duration:0.28},{t:0.68,from:"O1",toPoint:{x:47,y:6.5},duration:0.22,isShot:true}],
      highlightZone: {x:29,y:20,r:10,label:"Open 1-on-0 Lane"}
    }
  },
  "5on6-mandown-rotate": {
    ballCarrierAtFreeze: "O2",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:20,y:20},{id:"O2",num:"2",x:34,y:40},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:66,y:40},{id:"O5",num:"5",x:80,y:20},{id:"O6",num:"6",x:44,y:17}],
      offenseFreeze: [{id:"O1",num:"1",x:19,y:18},{id:"O2",num:"2",x:33,y:37},{id:"O3",num:"3",x:50,y:44},{id:"O4",num:"4",x:67,y:37},{id:"O5",num:"5",x:81,y:18},{id:"O6",num:"6",x:45,y:16}],
      defenseStart: [{id:"X1",num:"X1",x:29,y:22},{id:"X2",num:"X2",x:39,y:32},{id:"X3",num:"X3",x:55,y:33},{id:"X4",num:"X4",x:64,y:27},{id:"X5",num:"X5",x:58,y:18}],
      defenseFreeze: [{id:"X1",num:"X1",x:24,y:19},{id:"X2",num:"X2",x:35,y:32},{id:"X3",num:"X3",x:50,y:31},{id:"X4",num:"X4",x:64,y:31},{id:"X5",num:"X5",x:58,y:17}],
      ballEvents: [{t:0,holder:"O3"},{t:0.35,from:"O3",to:"O2",duration:0.25},{t:0.75,holder:"O2"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:19,y:17},{id:"O2",num:"2",x:33,y:36},{id:"O3",num:"3",x:50,y:43},{id:"O4",num:"4",x:68,y:36},{id:"O5",num:"5",x:82,y:17},{id:"O6",num:"6",x:46,y:15}],
      defenseEnd: [{id:"X1",num:"X1",x:28,y:20},{id:"X2",num:"X2",x:35,y:32},{id:"X3",num:"X3",x:49,y:24},{id:"X4",num:"X4",x:65,y:31},{id:"X5",num:"X5",x:76,y:18}],
      ballEvents: [{t:0,holder:"O2",pump:true},{t:0.25,from:"O2",to:"O5",duration:0.35},{t:0.72,from:"O5",toPoint:{x:76,y:18},duration:0.2}],
      highlightZone: {x:76,y:18,r:10,label:"X5 Wing Block"}
    }
  },
  "def-mdrop-help": {
    ballCarrierAtFreeze: "O3",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:17,y:22},{id:"O2",num:"2",x:30,y:43},{id:"O3",num:"3",x:50,y:50},{id:"O4",num:"4",x:70,y:43},{id:"O5",num:"5",x:83,y:22},{id:"O6",num:"6",x:50,y:19}],
      offenseFreeze: [{id:"O1",num:"1",x:18,y:21},{id:"O2",num:"2",x:31,y:41},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:69,y:41},{id:"O5",num:"5",x:82,y:21},{id:"O6",num:"6",x:50,y:17}],
      defenseStart: [{id:"X1",num:"X1",x:22,y:24},{id:"X2",num:"X2",x:34,y:37},{id:"X3",num:"X3",x:50,y:42},{id:"X4",num:"X4",x:66,y:37},{id:"X5",num:"X5",x:78,y:24},{id:"X6",num:"X6",x:50,y:14}],
      defenseFreeze: [{id:"X1",num:"X1",x:22,y:23},{id:"X2",num:"X2",x:34,y:37},{id:"X3",num:"X3",x:50,y:38},{id:"X4",num:"X4",x:66,y:37},{id:"X5",num:"X5",x:78,y:23},{id:"X6",num:"X6",x:52,y:15}],
      ballEvents: [{t:0,holder:"O4"},{t:0.4,from:"O4",to:"O3",duration:0.28},{t:0.8,holder:"O3"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:18,y:21},{id:"O2",num:"2",x:31,y:41},{id:"O3",num:"3",x:50,y:45},{id:"O4",num:"4",x:69,y:41},{id:"O5",num:"5",x:82,y:21},{id:"O6",num:"6",x:50,y:17}],
      defenseEnd: [{id:"X1",num:"X1",x:22,y:23},{id:"X2",num:"X2",x:35,y:36},{id:"X3",num:"X3",x:50,y:27},{id:"X4",num:"X4",x:65,y:36},{id:"X5",num:"X5",x:78,y:23},{id:"X6",num:"X6",x:51,y:14}],
      ballEvents: [{t:0,holder:"O3",pump:true},{t:0.35,from:"O3",to:"O6",duration:0.3},{t:0.7,holder:"X3"}],
      highlightZone: {x:50,y:26,r:10,label:"X3 M-Drop Steal"}
    }
  },
  "def-counter-2on3": {
    ballCarrierAtFreeze: "O3",
    buildup: {
      duration: 2.6,
      offenseStart: [{id:"O1",num:"1",x:23,y:54},{id:"O2",num:"2",x:40,y:64},{id:"O3",num:"3",x:50,y:55},{id:"O5",num:"5",x:77,y:53}],
      offenseFreeze: [{id:"O1",num:"1",x:25,y:28},{id:"O2",num:"2",x:42,y:49},{id:"O3",num:"3",x:50,y:34},{id:"O5",num:"5",x:75,y:27}],
      defenseStart: [{id:"X3",num:"X3",x:50,y:42},{id:"X5",num:"X5",x:63,y:38},{id:"X1",num:"X1",x:33,y:47}],
      defenseFreeze: [{id:"X3",num:"X3",x:50,y:29},{id:"X5",num:"X5",x:65,y:24},{id:"X1",num:"X1",x:36,y:34}],
      ballEvents: [{t:0,holder:"O3"},{t:0.9,holder:"O3"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:28,y:19},{id:"O2",num:"2",x:44,y:43},{id:"O3",num:"3",x:50,y:30},{id:"O5",num:"5",x:73,y:21}],
      defenseEnd: [{id:"X3",num:"X3",x:50,y:27},{id:"X5",num:"X5",x:69,y:21},{id:"X1",num:"X1",x:29,y:21}],
      ballEvents: [{t:0,holder:"O3",pump:true},{t:0.28,from:"O3",to:"O1",duration:0.28},{t:0.65,holder:"X1"}],
      highlightZone: {x:29,y:21,r:10,label:"X1 Lane Shutdown"}
    }
  }
};

export function makeBlindTitle(drill) {
  if (drill.blindTitle) return drill.blindTitle;
  const src = String(drill.source || "Match Film").split("—")[0].trim();
  const catLabel = ({
    "6-on-5": "6-on-5 Read",
    "5-on-6": "5-on-6 Defense Read",
    "half-court": drill.side === "defense" ? "Half-Court Defense Read" : "Half-Court Read",
    "transition": drill.side === "defense" ? "Transition Defense Read" : "Transition Read"
  })[drill.category] || (drill.side === "defense" ? "Defensive Read" : "Offensive Read");
  const sec = Number(drill.filmFreezeSec || 0);
  const stamp = sec > 0 ? ` (${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")})` : "";
  return `${src} — ${catLabel}${stamp}`;
}

export function hydrateDrillWith2D(drill) {
  const side = drill.side === "defense" ? "defense" : "offense";
  const blindTitle = makeBlindTitle({ ...drill, side });
  if (drill.buildup && drill.reveal) return capDrillWhyOptions({ ...drill, side, blindTitle }, 4);
  const fallbackKey = side === "defense" ? "5on6-mandown-rotate" : "6on5-skip-wing";
  const tpl = TACTICAL_2D_TEMPLATES[drill.templateKey] || TACTICAL_2D_TEMPLATES[fallbackKey];

  // If Gemini observed custom 2D player positions directly from the video, build buildup/reveal from them!
  if (Array.isArray(drill.customOffenseFreeze) && Array.isArray(drill.customDefenseFreeze)) {
    const offF = drill.customOffenseFreeze;
    const defF = drill.customDefenseFreeze;
    const carrier = offF.find(p => p.id === drill.ballCarrierAtFreeze) || offF[0];
    const target = offF.find(p => p.id === drill.correctTargetId) || carrier;
    const offS = offF.map(p => ({ ...p, y: Math.min(60, Number((p.y + 3).toFixed(1))) }));
    const defS = defF.map(p => ({ ...p, y: Math.min(58, Number((p.y + 2).toFixed(1))) }));
    const offE = offF.map(p => p.id === target.id ? { ...p, y: Math.max(12, Number((p.y - 3).toFixed(1))) } : { ...p });
    const defE = defF.map(p => ({ ...p }));
    const buildupBall = [{ t: 0, holder: carrier.id }, { t: 0.9, holder: carrier.id }];
    const revealBall = target.id === carrier.id
      ? [{ t: 0, holder: carrier.id, pump: true }, { t: 0.55, from: carrier.id, toPoint: { x: 50, y: 6.5 }, duration: 0.28, isShot: true }]
      : [{ t: 0, holder: carrier.id, pump: true }, { t: 0.25, from: carrier.id, to: target.id, duration: 0.30 }, { t: 0.68, from: target.id, toPoint: { x: 50, y: 6.5 }, duration: 0.24, isShot: true }];
    return capDrillWhyOptions({
      ...drill,
      side,
      blindTitle,
      shotClockStart: drill.shotClockStart || Math.min(30, (drill.shotClockFreeze || 13) + 3),
      ballCarrierAtFreeze: carrier.id,
      buildup: { duration: 2.8, offenseStart: offS, offenseFreeze: offF, defenseStart: defS, defenseFreeze: defF, ballEvents: buildupBall },
      reveal: { offenseEnd: offE, defenseEnd: defE, ballEvents: revealBall, highlightZone: { x: target.x, y: target.y, r: 9.5, label: "Key Read" } }
    }, 4);
  }

  return capDrillWhyOptions({
    ...drill,
    side,
    blindTitle,
    shotClockStart: drill.shotClockStart || Math.min(30, (drill.shotClockFreeze || 13) + 3),
    ballCarrierAtFreeze: drill.ballCarrierAtFreeze || tpl.ballCarrierAtFreeze,
    buildup: JSON.parse(JSON.stringify(tpl.buildup)),
    reveal: JSON.parse(JSON.stringify(tpl.reveal))
  }, 4);
}

function hashPassword(pwd) {
  return crypto.createHash("sha256").update(`gowaterpoloiq:${pwd}`).digest("hex");
}

function createSeedDatabase() {
  const seedDrills = generate250TacticalDrills().map(d => hydrateDrillWith2D(d));

  return {
    settings: {
      geminiModel: process.env.GEMINI_DEFAULT_MODEL || "gemini-3.8-flash",
      youtubeApiKey: "",
      geminiApiKey: "",
      firebaseApiKey: "",
      firebaseProjectId: process.env.FIREBASE_PROJECT_ID || ""
    },
    users: {
      "coach_admin": {
        uid: "coach_admin",
        email: "coach@gowaterpoloiq.demo",
        passwordHash: hashPassword("coach123"),
        name: "Coach Demo",
        role: "admin",
        position: "Coach",
        level: "NCAA / Collegiate",
        team: "",
        iqRating: 1480,
        srs: {},
        attempts: [],
        watchedClips: {},
        createdAt: Date.now()
      },
      "demo_athlete": {
        uid: "demo_athlete",
        email: "athlete@gowaterpoloiq.demo",
        passwordHash: hashPassword("athlete123"),
        name: "Athlete Demo",
        role: "athlete",
        position: "Driver / Perimeter",
        level: "High School / Club",
        team: "",
        iqRating: 1240,
        srs: {},
        attempts: [],
        watchedClips: {},
        createdAt: Date.now()
      }
    },
    sessions: {}, // token -> { uid, idToken, createdAt }
    drills: seedDrills,
    jobs: [],     // automated YouTube -> Gemini ingestion jobs
    videoAnalyses: {}, // youtubeVideoId -> cached Gemini parse results (0-token reuse)
    tacticalTimelines: {}, // youtubeVideoId -> cached continuous Tactical Game View keyframes
    filmMeta: {}, // youtubeVideoId -> team assignments, tags, coachNotes, recordedDate, ownerRole, playlistId
    filmPlaylists: {}, // playlistId -> subscribed YouTube playlist metadata
    playbookPlays: JSON.parse(JSON.stringify(INITIAL_PLAYBOOK_PLAYS)),
    techniques: JSON.parse(JSON.stringify(WATER_POLO_TECHNIQUES)),
    teams: [
      {
        id: "team-varsity",
        name: "Varsity Squad",
        level: "High School / Varsity",
        coachUid: "coach_admin",
        players: [
          { id: "demo_athlete", name: "Athlete Demo", capNum: "7", position: "Driver / Perimeter", iqRating: 1240, accuracy: null, avgRtMs: 0, totalAttempts: 0, focusArea: "Press Counters & Drives" },
          { id: "pl-v-2", name: "Maya Chen", capNum: "4", position: "2m Center", iqRating: 1360, accuracy: 86, avgRtMs: 1490, totalAttempts: 22, focusArea: "5-on-6 Man-Down Defense" },
          { id: "pl-v-3", name: "Lucas Vance", capNum: "9", position: "Left Wing", iqRating: 1295, accuracy: 78, avgRtMs: 1740, totalAttempts: 18, focusArea: "Drop & Zone Recognition" },
          { id: "pl-v-4", name: "Elena Morales", capNum: "1", position: "Goalkeeper", iqRating: 1410, accuracy: 91, avgRtMs: 1280, totalAttempts: 27, focusArea: "Shot-Block & Goalie Reads" }
        ]
      },
      {
        id: "team-16u",
        name: "16U Club",
        level: "Club / Junior Olympics",
        coachUid: "coach_admin",
        players: [
          { id: "pl-16-1", name: "Noah Patel", capNum: "5", position: "Point / Defender", iqRating: 1210, accuracy: 72, avgRtMs: 1980, totalAttempts: 14, focusArea: "2m Center Defense & Drop Timing" },
          { id: "pl-16-2", name: "Chloe Kim", capNum: "11", position: "Right Flat", iqRating: 1275, accuracy: 81, avgRtMs: 1620, totalAttempts: 19, focusArea: "6-on-5 Powerplay" }
        ]
      }
    ]
  };
}

class AquaDB {
  constructor(filePath = DB_FILE) {
    this.filePath = filePath;
    this.data = this._load();
  }

  _load() {
    const seed = createSeedDatabase();
    try {
      if (fs.existsSync(this.filePath)) {
        const loaded = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
        if (!loaded.tacticalTimelines) loaded.tacticalTimelines = {};
        if (!loaded.filmMeta || typeof loaded.filmMeta !== "object") loaded.filmMeta = {};
        if (!loaded.filmPlaylists || typeof loaded.filmPlaylists !== "object") loaded.filmPlaylists = {};
        if (!Array.isArray(loaded.playbookPlays) || !loaded.playbookPlays.length) {
          loaded.playbookPlays = seed.playbookPlays.map(p => ({ ...p, isStandard: true }));
        } else {
          const seedPbById = new Map(seed.playbookPlays.map(p => [p.id, p]));
          const existingPbIds = new Set(loaded.playbookPlays.map(p => p.id));
          loaded.playbookPlays = loaded.playbookPlays.map(p => {
            const sp = seedPbById.get(p.id);
            if (sp && !p.isCoachCustom) {
              return { ...sp, teamCallName: p.teamCallName || sp.teamCallName, isStandard: true };
            }
            return { ...p, isStandard: p.isCoachCustom ? false : (p.isStandard !== false) };
          });
          for (const sp of seed.playbookPlays) {
            if (!existingPbIds.has(sp.id)) {
              loaded.playbookPlays.push({ ...sp, isStandard: true });
            }
          }
        }
        if (!Array.isArray(loaded.techniques) || !loaded.techniques.length) loaded.techniques = seed.techniques;
        if (!Array.isArray(loaded.teams) || !loaded.teams.length) loaded.teams = seed.teams;
        if (Array.isArray(loaded.drills)) {
          const seedById = new Map(seed.drills.map(d => [d.id, d]));
          const existingIds = new Set();
          loaded.drills = loaded.drills.map(d => {
            existingIds.add(d.id);
            const s = seedById.get(d.id);
            if (!s) return hydrateDrillWith2D(d);
            return capDrillWhyOptions({ ...d, ...s }, 4);
          });
          // Append any missing plays from the 250-play tactical library
          for (const s of seed.drills) {
            if (!existingIds.has(s.id)) loaded.drills.push(s);
          }
        } else {
          loaded.drills = seed.drills;
        }
        return loaded;
      }
    } catch (err) {
      console.warn("[AquaDB] Could not load existing store, initializing fresh seed:", err.message);
    }
    this._save(seed);
    return seed;
  }

  _save(obj = this.data) {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), "utf8");
    fs.renameSync(tmp, this.filePath);
  }

  save() { this._save(this.data); }

  hashPassword(pwd) { return hashPassword(pwd); }

  createSession(uid, firebaseIdToken = "") {
    const token = crypto.randomBytes(24).toString("hex");
    this.data.sessions[token] = { uid, firebaseIdToken, createdAt: Date.now() };
    this.save();
    return token;
  }

  getSession(token) {
    if (!token) return null;
    const sess = this.data.sessions[token];
    if (!sess) return null;
    const user = this.data.users[sess.uid];
    if (!user) return null;
    return { token, user, firebaseIdToken: sess.firebaseIdToken || "" };
  }

  deleteSession(token) {
    if (token && this.data.sessions[token]) {
      delete this.data.sessions[token];
      this.save();
    }
  }

  sanitizeUser(u) {
    if (!u) return null;
    const { passwordHash, ...safe } = u;
    return safe;
  }
}

export function createDatabase(filePath) {
  return new AquaDB(filePath);
}
