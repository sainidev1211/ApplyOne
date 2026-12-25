'use strict';
// Existing single-process installations remain backward-compatible. For a real
// deployment choose external on the website API, and run agent-worker separately.
const {isServerlessRuntime}=require('../config/serverless-runtime.js');
function embeddedScheduleEnabled(env=process.env){return !isServerlessRuntime(env)&&env.APPLYONE_AUTOMATION_MODE!=='external';}
module.exports={embeddedScheduleEnabled};
