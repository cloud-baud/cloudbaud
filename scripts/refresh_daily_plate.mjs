/* global process */
// Scheduled runner for "What's on my plate" daily task briefing (5:00 AM America/Los_Angeles).
// Invoked by Windows Task Scheduler (CloudBaudDailyPlate) or `npm run daily-plate:refresh`.
// Never prints or logs any .env values or credentials.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_PLATE_TIMEZONE,
  refreshDailyPlate,
} from '../netlify/functions/_dailyPlateEngine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ENV_PATH = path.resolve(__dirname, '../.env');

function loadEnvIntoMap(envPath) {
  const merged = { ...process.env };
  if (!fs.existsSync(envPath)) return merged;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const m = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    const key = m[1];
    if (!merged[key]) {
      merged[key] = m[2].replace(/^['"]|['"]$/g, '');
    }
  }
  return merged;
}

function formatRunTimestamp(date = new Date(), timeZone = DEFAULT_PLATE_TIMEZONE) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
    timeZoneName: 'short',
  }).format(date);
}

function appendLogLine(line) {
  try {
    const baseDir = process.env.LOCALAPPDATA || process.env.USERPROFILE || '';
    if (!baseDir) return;
    const logDir = path.join(baseDir, 'CloudBaud');
    fs.mkdirSync(logDir, { recursive: true });
    fs.appendFileSync(path.join(logDir, 'daily-plate.log'), `${line}\n`, 'utf8');
  } catch {
    // Non-fatal: stdout still records the sanitized status.
  }
}

async function main() {
  const ts = formatRunTimestamp();
  try {
    const env = loadEnvIntoMap(ENV_PATH);
    const result = await refreshDailyPlate({
      env,
      generatedBy: 'windows-task-scheduler',
      actor: 'windows-task-scheduler',
      timeZone: DEFAULT_PLATE_TIMEZONE,
    });
    const s = result.snapshot.summary;
    const line = `[${ts}] status=OK plate_date=${result.snapshot.plate_date} total_open=${s.total_open} blocked=${s.blocked} overdue=${s.overdue} due_today=${s.due_today} high_priority=${s.high_priority}`;
    appendLogLine(line);
    console.log(line);
    process.exitCode = 0;
  } catch (err) {
    const msg = String(err?.message || 'Unknown error').replace(/\s+/g, ' ').slice(0, 220);
    const line = `[${ts}] status=ERROR error="${msg}"`;
    appendLogLine(line);
    console.error(line);
    process.exitCode = 1;
  }
}

main();
