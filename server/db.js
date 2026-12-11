/**
 * Persistent Full-Stack Database Layer (JSON disk-backed store with seed templates).
 * Stores users, role-based sessions, reaction-time attempts, watched clips,
 * published/draft IQ drills, and automated YouTube -> Gemini ingestion jobs.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, "data");
const DB_FILE = path.join(DATA_DIR, "store.json");

export const TACTICAL_2D_TEMPLATES = {
  "6on5-weak-post": {
    ballCarrierAtFreeze: "O3",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:14,y:15},{id:"O2",num:"2",x:32,y:36},{id:"O3",num:"3",x:66,y:37},{id:"O4",num:"4",x:86,y:16},{id:"O5",num:"5",x:38,y:15},{id:"O6",num:"6",x:61,y:15}],
      offenseFreeze: [{id:"O1",num:"1",x:14,y:15},{id:"O2",num:"2",x:33,y:35},{id:"O3",num:"3",x:65,y:34},{id:"O4",num:"4",x:86,y:15},{id:"O5",num:"5",x:37,y:14},{id:"O6",num:"6",x:62,y:15}],
      defenseStart: [{id:"X1",num:"X1",x:26,y:20},{id:"X2",num:"X2",x:37,y:27},{id:"X3",num:"X3",x:60,y:26},{id:"X4",num:"X4",x:74,y:19},{id:"X5",num:"X5",x:45,y:17}],
      defenseFreeze: [{id:"X1",num:"X1",x:30,y:22},{id:"X2",num:"X2",x:45,y:26},{id:"X3",num:"X3",x:64,y:29},{id:"X4",num:"X4",x:76,y:18},{id:"X5",num:"X5",x:56,y:16}],
      ballEvents: [{t:0,holder:"O2"},{t:0.45,from:"O2",to:"O3",duration:0.35},{t:0.85,holder:"O3"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:14,y:15},{id:"O2",num:"2",x:34,y:34},{id:"O3",num:"3",x:64,y:33},{id:"O4",num:"4",x:86,y:15},{id:"O5",num:"5",x:39,y:13},{id:"O6",num:"6",x:63,y:15}],
      defenseEnd: [{id:"X1",num:"X1",x:33,y:18},{id:"X2",num:"X2",x:46,y:22},{id:"X3",num:"X3",x:64,y:30},{id:"X4",num:"X4",x:75,y:18},{id:"X5",num:"X5",x:48,y:15}],
      ballEvents: [{t:0,holder:"O3",pump:true},{t:0.28,from:"O3",to:"O5",duration:0.28},{t:0.68,from:"O5",toPoint:{x:46,y:6.5},duration:0.22,isShot:true}],
      highlightZone: {x:38,y:14,r:9,label:"Open Weak Post"}
    }
  },
  "6on5-skip-wing": {
    ballCarrierAtFreeze: "O1",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:15,y:18},{id:"O2",num:"2",x:28,y:37},{id:"O3",num:"3",x:50,y:44},{id:"O4",num:"4",x:72,y:37},{id:"O5",num:"5",x:85,y:18},{id:"O6",num:"6",x:50,y:16}],
      offenseFreeze: [{id:"O1",num:"1",x:15,y:17},{id:"O2",num:"2",x:29,y:35},{id:"O3",num:"3",x:49,y:42},{id:"O4",num:"4",x:71,y:35},{id:"O5",num:"5",x:84,y:16},{id:"O6",num:"6",x:48,y:16}],
      defenseStart: [{id:"X1",num:"X1",x:24,y:20},{id:"X2",num:"X2",x:35,y:29},{id:"X3",num:"X3",x:50,y:30},{id:"X4",num:"X4",x:64,y:28},{id:"X5",num:"X5",x:75,y:19}],
      defenseFreeze: [{id:"X1",num:"X1",x:21,y:18},{id:"X2",num:"X2",x:34,y:28},{id:"X3",num:"X3",x:46,y:27},{id:"X4",num:"X4",x:59,y:25},{id:"X5",num:"X5",x:65,y:18}],
      ballEvents: [{t:0,holder:"O3"},{t:0.22,from:"O3",to:"O2",duration:0.25},{t:0.55,from:"O2",to:"O1",duration:0.28},{t:0.85,holder:"O1"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:15,y:17},{id:"O2",num:"2",x:29,y:35},{id:"O3",num:"3",x:50,y:41},{id:"O4",num:"4",x:71,y:34},{id:"O5",num:"5",x:82,y:15},{id:"O6",num:"6",x:48,y:16}],
      defenseEnd: [{id:"X1",num:"X1",x:21,y:18},{id:"X2",num:"X2",x:36,y:27},{id:"X3",num:"X3",x:51,y:26},{id:"X4",num:"X4",x:66,y:24},{id:"X5",num:"X5",x:76,y:16}],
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
      defenseFreeze: [{id:"X1",num:"X1",x:40,y:19},{id:"X2",num:"X2",x:31,y:35},{id:"X3",num:"X3",x:51,y:42},{id:"X4",num:"X4",x:71,y:35},{id:"X5",num:"X5",x:80,y:22},{id:"X6",num:"X6",x:50,y:13}],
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
      defenseFreeze: [{id:"X1",num:"X1",x:27,y:20},{id:"X2",num:"X2",x:35,y:31},{id:"X3",num:"X3",x:50,y:31},{id:"X4",num:"X4",x:63,y:29},{id:"X5",num:"X5",x:62,y:18}],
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

export function hydrateDrillWith2D(drill) {
  const side = drill.side === "defense" ? "defense" : "offense";
  if (drill.buildup && drill.reveal) return { ...drill, side };
  const fallbackKey = side === "defense" ? "5on6-mandown-rotate" : "6on5-skip-wing";
  const tpl = TACTICAL_2D_TEMPLATES[drill.templateKey] || TACTICAL_2D_TEMPLATES[fallbackKey];
  return {
    ...drill,
    side,
    shotClockStart: drill.shotClockStart || Math.min(30, (drill.shotClockFreeze || 13) + 3),
    ballCarrierAtFreeze: drill.ballCarrierAtFreeze || tpl.ballCarrierAtFreeze,
    buildup: JSON.parse(JSON.stringify(tpl.buildup)),
    reveal: JSON.parse(JSON.stringify(tpl.reveal))
  };
}

function hashPassword(pwd) {
  return crypto.createHash("sha256").update(`gowaterpoloiq:${pwd}`).digest("hex");
}

function createSeedDatabase() {
  const seedDrills = [
    hydrateDrillWith2D({
      id: "wp-6on5-weak-post", status: "published", title: "4-2 Man-Up: Weak-Side Post Split", category: "6-on-5", pillar: "6-on-5 Powerplay",
      source: "Cal vs. Stanford — 2026 NCAA Semifinal", shotClockFreeze: 14, templateKey: "6on5-weak-post",
      youtubeVideoId: "HiAXQ18yCQQ", youtubeUrl: "https://www.youtube.com/watch?v=HiAXQ18yCQQ", filmFreezeSec: 72.0, revealEndSec: 75.0,
      context: "4-2 powerplay. Ball swings from 2-spot to 3-spot (right flat). Watch how weak-side bottom defender (X5) shifts as the ball crosses midline.",
      question: "Where is the open pass, and what is the defense giving up?",
      correctTargetId: "O5",
      targetOptions: [
        { id: "O5", label: "Left Post (#5) — Cross-cage post feed" },
        { id: "O6", label: "Right Post (#6) — Strong-side post" },
        { id: "O4", label: "Right Wing (#4) — Dump to 2m wing" },
        { id: "O3", label: "Right Flat (#3) — Outside shot" }
      ],
      correctDefenseId: "weak_post",
      defenseOptions: [
        { id: "weak_post", label: "Weak-side 2m post — X5 shifted early to front strong post (#6)" },
        { id: "near_wing", label: "Strong-side wing — X4 dropped too deep" },
        { id: "high_middle", label: "Uncontested 5m lane — X3 failed to close out" }
      ],
      keywords: ["weak", "post", "5", "cross", "shift", "x5"],
      actualPlaySummary: "#3 pumps high to pin the keeper near-post, then fires a crisp pass across to #5 on the weak-side 2m post for an instant bar-in finish.",
      coachingNote: "On 4-2 man-up, always read the weak-side bottom defender (X5) as the ball crosses midline."
    }),
    hydrateDrillWith2D({
      id: "wp-6on5-skip-wing", status: "published", title: "3-3 Man-Up: Cross-Cage Skip to Weak Wing", category: "6-on-5", pillar: "6-on-5 Powerplay",
      source: "Greece vs. Hungary — World Aquatics Gold", shotClockFreeze: 12, templateKey: "6on5-skip-wing",
      youtubeVideoId: "9yldEqzID18", youtubeUrl: "https://www.youtube.com/watch?v=9yldEqzID18", filmFreezeSec: 45.0, revealEndSec: 48.0,
      context: "3-3 umbrella powerplay. Ball swings to Left Wing (#1). Defense collapses aggressively ball-side while X5 pinches inward toward the post.",
      question: "Where is the open pass, and what is the defense giving up?",
      correctTargetId: "O5",
      targetOptions: [
        { id: "O5", label: "Right Wing (#5) — Cross-cage skip pass" },
        { id: "O6", label: "Center Post (#6) — Force into crowd" },
        { id: "O2", label: "Left Flat (#2) — Reset outside" },
        { id: "O1", label: "Left Wing (#1) — Tight-angle near shot" }
      ],
      correctDefenseId: "weak_wing_skip",
      defenseOptions: [
        { id: "weak_wing_skip", label: "Weak-side wing skip — X5 pinched 2m inside to help on the post" },
        { id: "point_shot", label: "Top point shooter — X3 stayed at goal line" },
        { id: "center_seal", label: "Uncontested post — nobody helped on #6" }
      ],
      keywords: ["skip", "weak", "wing", "5", "cross", "pinch", "x5"],
      actualPlaySummary: "#1 fakes once to freeze the goalie near-post, then zips a flat skip pass to #5 for an uncontested catch-and-shoot.",
      coachingNote: "Pinching the weak-side wing defender opens the deadliest pass in 6-on-5: the cross-cage skip."
    }),
    hydrateDrillWith2D({
      id: "wp-hc-mdrop-point", status: "published", title: "Half-Court 6-on-6: Punishing the Deep M-Drop", category: "half-court", pillar: "Drop & Zone Recognition",
      source: "Serbia vs. Croatia — Paris 2024 Olympic Final", shotClockFreeze: 13, templateKey: "hc-mdrop",
      youtubeVideoId: "pGhsUOqfKV0", youtubeUrl: "https://www.youtube.com/watch?v=pGhsUOqfKV0", filmFreezeSec: 110.0, revealEndSec: 113.0,
      context: "Even strength 6-on-6. Ball moves from Right Flat (#4) to Point (#3) while X3 drops straight back to 4.5m in a deep M-Drop.",
      question: "Where is the open pass, and what is the defense giving up?",
      correctTargetId: "O3",
      targetOptions: [
        { id: "O3", label: "Point (#3) — Walk into 6m lane & shoot" },
        { id: "O6", label: "Center (#6) — Force entry into double-team" },
        { id: "O1", label: "Left Wing (#1) — Low-angle wing pass" },
        { id: "O5", label: "Right Wing (#5) — Reverse back to pressed wing" }
      ],
      correctDefenseId: "mdrop_middle",
      defenseOptions: [
        { id: "mdrop_middle", label: "Unguarded 6m middle shooting lane — X3 dropped deep to double 2m center" },
        { id: "center_1v1", label: "Isolated 1-on-1 center entry — full press" },
        { id: "weak_wing", label: "Weak-side wing open — X1 left #1" }
      ],
      keywords: ["m-drop", "drop", "shoot", "walk", "point", "3", "6m"],
      actualPlaySummary: "#3 takes two explosive eggbeater lunges into the 6m pocket and rips a low skip shot before X3 can recover.",
      coachingNote: "An M-drop concedes top perimeter water to protect 2m. Walk in immediately to force a step-out or punish the drop."
    }),
    hydrateDrillWith2D({
      id: "wp-hc-wing-slough", status: "published", title: "Half-Court: Weak-Side 1-Spot Crash Punishment", category: "half-court", pillar: "Drop & Zone Recognition",
      source: "Spain vs. Hungary — World Aquatics Final", shotClockFreeze: 16, templateKey: "hc-wing-crash",
      youtubeVideoId: "sTa8ifHcYbY", youtubeUrl: "https://www.youtube.com/watch?v=sTa8ifHcYbY", filmFreezeSec: 58.0, revealEndSec: 61.0,
      context: "Ball reaches Right Flat (#4). Left Wing defender (X1) crashes all the way into 2m to help on center (#6), abandoning the left wing.",
      question: "Where is the open pass, and what is the defense giving up?",
      correctTargetId: "O1",
      targetOptions: [
        { id: "O1", label: "Left Wing (#1) — Quick swing to unmarked 1-spot" },
        { id: "O6", label: "Center (#6) — Entry pass into the crash" },
        { id: "O5", label: "Right Wing (#5) — Short pass to pressed wing" },
        { id: "O4", label: "Right Flat (#4) — Contested shot over X4" }
      ],
      correctDefenseId: "crash_1spot",
      defenseOptions: [
        { id: "crash_1spot", label: "Wide-open weak-side wing (#1) — X1 crashed hard onto 2m center" },
        { id: "strong_wing", label: "Right wing open — X5 crashed to post" },
        { id: "middle_drive", label: "Point open — X3 dropped into M-zone" }
      ],
      keywords: ["crash", "slough", "1", "left wing", "weak", "swing", "x1"],
      actualPlaySummary: "#4 snaps a rapid reversal through #3 to #1 on the left wing, who walks in untouched before X1 can swim back out.",
      coachingNote: "Punish wing crashes with rapid horizontal ball movement across the perimeter to the abandoned side."
    }),
    hydrateDrillWith2D({
      id: "wp-hc-center-seal", status: "published", title: "Full Press Counter: Wet Entry to Sealed 2m Center", category: "half-court", pillar: "Center Entry & Seal",
      source: "UCLA vs. Princeton — 2026 NCAA Semifinal", shotClockFreeze: 18, templateKey: "hc-center-seal",
      youtubeVideoId: "Zi5zIl62yQw", youtubeUrl: "https://www.youtube.com/watch?v=Zi5zIl62yQw", filmFreezeSec: 140.0, revealEndSec: 143.0,
      context: "Defense commits to strict full-press across all perimeter lanes. Center (#6) seals X6 toward the right post with a clean left-side target hand as #2 receives the ball.",
      question: "Where is the open pass, and what is the defense giving up?",
      correctTargetId: "O6",
      targetOptions: [
        { id: "O6", label: "Center (#6) — Soft wet entry to ball-side shoulder" },
        { id: "O3", label: "Point (#3) — Pass back out under press" },
        { id: "O5", label: "Right Wing (#5) — Risky cross-pool lob" },
        { id: "O2", label: "Left Flat (#2) — Forced shot over press" }
      ],
      correctDefenseId: "isolated_center",
      defenseOptions: [
        { id: "isolated_center", label: "Isolated 1-on-1 center seal at 2m — zero perimeter drop/help" },
        { id: "open_point", label: "Point open — X3 dropped back to 4m" },
        { id: "open_weak_wing", label: "Right wing open — X5 crashed to help" }
      ],
      keywords: ["center", "2m", "6", "seal", "wet", "press", "entry"],
      actualPlaySummary: "#2 places a gentle wet pass 1 meter in front of #6's ball-side shoulder (away from X6); #6 turns and draws an exclusion!",
      coachingNote: "Against full-press with zero drop, hit the wet entry window immediately while the center holds inside seal."
    }),
    hydrateDrillWith2D({
      id: "wp-hc-backdoor-drive", status: "published", title: "Press Overplay: Backdoor Drive into Middle Water", category: "half-court", pillar: "Press Counters & Drives",
      source: "UCLA vs. USC — 2025 NCAA Championship", shotClockFreeze: 15, templateKey: "hc-backdoor-drive",
      youtubeVideoId: "L_G5N0KJuk8", youtubeUrl: "https://www.youtube.com/watch?v=L_G5N0KJuk8", filmFreezeSec: 36.0, revealEndSec: 39.0,
      context: "Center (#6) clears left to open the slot. Ball hits Left Flat (#2). X4 overplays the perimeter passing lane on #4, who cuts backdoor toward the cage.",
      question: "Where is the open pass, and what is the defense giving up?",
      correctTargetId: "O4",
      targetOptions: [
        { id: "O4", label: "Right Flat Driver (#4) — Lead pass into middle slot" },
        { id: "O1", label: "Left Wing (#1) — Static pass into tight press" },
        { id: "O6", label: "Cleared Center (#6) — Crowded left post" },
        { id: "O3", label: "Point (#3) — Reset away from goal" }
      ],
      correctDefenseId: "backdoor_lane",
      defenseOptions: [
        { id: "backdoor_lane", label: "Inside water & backdoor drive lane — X4 overplayed with hips turned" },
        { id: "mdrop_open", label: "Top perimeter shot — X3 dropped into M-zone" },
        { id: "weak_wing_open", label: "Right wing open — X5 left #5 unmarked" }
      ],
      keywords: ["drive", "backdoor", "cut", "4", "inside", "overplay", "lead"],
      actualPlaySummary: "#2 reads X4's turned hips and drops a weighted lead pass into the open 4m slot ahead of #4's stroke for a quick finish.",
      coachingNote: "Lead a backdoor driver into open water ahead of their hands—never throw behind their shoulders."
    }),
    hydrateDrillWith2D({
      id: "wp-counter-3on2", status: "published", title: "Transition 3-on-2 Counter: Draw-and-Dish", category: "transition", pillar: "Transition & Counterattack",
      source: "Hungary vs. Greece — World Cup Super Final", shotClockFreeze: 21, templateKey: "counter-3on2",
      youtubeVideoId: "4UFeQSh3d3s", youtubeUrl: "https://www.youtube.com/watch?v=4UFeQSh3d3s", filmFreezeSec: 64.0, revealEndSec: 67.0,
      context: "Fast 3-on-2 counter! Ball handler (#3) sprints down center lane. Front defender (X3) commits to the ball while back defender (X5) shadows Right Wing (#5).",
      question: "Where is the open pass, and what is the defense giving up?",
      correctTargetId: "O1",
      targetOptions: [
        { id: "O1", label: "Left Wing (#1) — Unmarked 1-on-0 finish" },
        { id: "O5", label: "Right Wing (#5) — Covered by X5" },
        { id: "O3", label: "Middle (#3) — Force shot into X3" },
        { id: "O2", label: "Trailer (#2) — Slow down counter" }
      ],
      correctDefenseId: "counter_left_wing",
      defenseOptions: [
        { id: "counter_left_wing", label: "Weak-side left wing (#1) wide open — X3 stepped to ball & X5 shaded right" },
        { id: "counter_right_wing", label: "Right wing open — both defenders stayed left" },
        { id: "counter_middle", label: "Open middle lane — both defenders fanned wide" }
      ],
      keywords: ["left", "1", "wing", "dish", "draw", "commit", "x3", "x5"],
      actualPlaySummary: "#3 holds one extra stroke to fully commit X3 and freeze the goalie, then dishes softly to #1 for an uncontested 1-on-0 finish.",
      coachingNote: "On a 3-on-2 counter, read which wing the deep defender shades and feed the opposite lane as soon as the front defender commits."
    }),
    hydrateDrillWith2D({
      id: "wp-def-5on6-rotate", status: "published", side: "defense", title: "5-on-6 Man-Down: Weak-Side Skip Rotation", category: "5-on-6", pillar: "5-on-6 Man-Down Defense",
      source: "Waterpolo University — 5-on-6 Defensive Breakdown", shotClockFreeze: 11, templateKey: "5on6-mandown-rotate",
      youtubeVideoId: "v5PklLhhRt0", youtubeUrl: "https://www.youtube.com/watch?v=v5PklLhhRt0", filmFreezeSec: 94.0, revealEndSec: 97.0,
      context: "DEFENSE IQ (5-on-6 Man-Down). Offense swings the ball to Left Flat (#2) while weak-side Right Wing (#5) creeps down the 2m line ready for the cross-cage skip.",
      question: "Which defender must rotate out, and what offensive threat must you shut down?",
      correctTargetId: "X5",
      targetOptions: [
        { id: "X5", label: "Weak-Side Bottom (X5) — Explode out to block #5 skip shot" },
        { id: "X1", label: "Ball-Side Wing (X1) — Leave #1 to double #2" },
        { id: "X2", label: "Top Left (X2) — Drop straight back to 2m post" },
        { id: "GK", label: "Goalkeeper (GK) — Step 3m out to intercept skip" }
      ],
      correctDefenseId: "block_skip_5",
      defenseOptions: [
        { id: "block_skip_5", label: "Uncontested cross-cage skip shot from Right Wing (#5) — X5 must recover out with hands high" },
        { id: "point_lob", label: "Long lob from Point (#3) at 8 meters" },
        { id: "near_wing_drive", label: "Baseline swim-through from Left Wing (#1)" }
      ],
      keywords: ["x5", "rotate", "skip", "wing", "block", "5-on-6", "man-down"],
      actualPlaySummary: "As #2 cocks to skip cross-cage, X5 explodes off the post out to #5's shooting arm while X3 sinks back to cover the post pass, forcing a field block.",
      coachingNote: "In 5-on-6 man-down, bottom weak-side defender (X5) reads the passer's shoulders and explodes out on the skip while top middle (X3) sinks to protect 2m."
    }),
    hydrateDrillWith2D({
      id: "wp-def-mdrop-2m", status: "published", side: "defense", title: "2m Center Defense: Timely M-Drop Into Passing Lane", category: "half-court", pillar: "2m Center Defense & Drop Timing",
      source: "UCLA vs. Cal — 2026 NCAA Championship Full Replay", shotClockFreeze: 14, templateKey: "def-mdrop-help",
      youtubeVideoId: "hbEvvT1xHHU", youtubeUrl: "https://www.youtube.com/watch?v=hbEvvT1xHHU", filmFreezeSec: 185.0, revealEndSec: 188.0,
      context: "DEFENSE IQ (6-on-6). Dominant 2m center (#6) has sealed inside position on X6 as the ball arrives at Point (#3) with an open look at the wet-pass window.",
      question: "Which defender must drop into help, and what offensive threat must you shut down?",
      correctTargetId: "X3",
      targetOptions: [
        { id: "X3", label: "Point Defender (X3) — Drop hips to 4.5m to take away center entry" },
        { id: "X1", label: "Left Wing (X1) — Sprint across pool from 1-spot" },
        { id: "X6", label: "Center Defender (X6) — Grab #6's suit from behind (risking exclusion)" },
        { id: "X5", label: "Right Wing (X5) — Leave shooter open on 5-spot" }
      ],
      correctDefenseId: "deny_2m_entry",
      defenseOptions: [
        { id: "deny_2m_entry", label: "Direct wet entry into sealed 2m center (#6) — X3 drops to steal/deter pass without conceding exclusion" },
        { id: "wing_skip", label: "Skip pass to pressed Left Wing (#1)" },
        { id: "corner_drive", label: "Backdoor drive from Right Wing (#5)" }
      ],
      keywords: ["x3", "drop", "m-drop", "center", "2m", "entry", "steal", "help"],
      actualPlaySummary: "X3 drops immediately as #3 catches at the point, tipping the forced wet entry into 2m and launching the counterattack the other way.",
      coachingNote: "Never leave your center defender isolated on a deep seal — point defender (X3) drops early to take away the passing lane and protect against an exclusion."
    }),
    hydrateDrillWith2D({
      id: "wp-def-counter-2on3", status: "published", side: "defense", title: "Transition Defense: Shutting Down the 3-on-2 Weak Wing", category: "transition", pillar: "Transition & Counter Defense",
      source: "UCLA vs. USC — 2025 NCAA Championship Highlights", shotClockFreeze: 20, templateKey: "def-counter-2on3",
      youtubeVideoId: "L_G5N0KJuk8", youtubeUrl: "https://www.youtube.com/watch?v=L_G5N0KJuk8", filmFreezeSec: 248.0, revealEndSec: 251.0,
      context: "DEFENSE IQ (Counterattack Recovery). Ball handler (#3) attacks the middle while X3 holds the ball and X5 covers Right Wing (#5). Trailing defender X1 sprints back toward the cage.",
      question: "Which defender must shut down the danger lane, and what offensive threat must you eliminate?",
      correctTargetId: "X1",
      targetOptions: [
        { id: "X1", label: "Trailing Left Defender (X1) — Angle hard to cut off Left Wing (#1) pass lane" },
        { id: "X5", label: "Right Defender (X5) — Abandon #5 to double the ball" },
        { id: "X3", label: "Front Defender (X3) — Drop to goal line and concede 5m shot" },
        { id: "GK", label: "Goalkeeper (GK) — Commit early to #5 before the pass" }
      ],
      correctDefenseId: "cutoff_weak_wing",
      defenseOptions: [
        { id: "cutoff_weak_wing", label: "1-on-0 dish to unmarked Left Wing (#1) — X1 sprints inside-out to jump the pass lane" },
        { id: "trailer_shot", label: "8m heave from trailing #2 behind the play" },
        { id: "right_wing_lob", label: "Contested lob from covered #5" }
      ],
      keywords: ["x1", "counter", "transition", "lane", "pass", "cutoff", "recovery"],
      actualPlaySummary: "X1 takes an aggressive inside recovery angle and leaps vertically into the passing lane to deflect the cross-pass and kill the counterattack.",
      coachingNote: "On transition defense, sprint inside-out toward the most dangerous unmarked attacker near the 5m line — eliminate the easy 1-on-0 pass first."
    })
  ];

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
    videoAnalyses: {} // youtubeVideoId -> cached Gemini parse results (0-token reuse)
  };
}

class AquaDB {
  constructor(filePath = DB_FILE) {
    this.filePath = filePath;
    this.data = this._load();
  }

  _load() {
    try {
      if (fs.existsSync(this.filePath)) {
        return JSON.parse(fs.readFileSync(this.filePath, "utf8"));
      }
    } catch (err) {
      console.warn("[AquaDB] Could not load existing store, initializing fresh seed:", err.message);
    }
    const seed = createSeedDatabase();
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
