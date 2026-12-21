import { prepareQuality, checkQualityCase, summarizeQuality } from '../lib/quality.mjs';
import { calibrationSettings, runCalibration } from '../lib/calibration.mjs';
import { readJSON } from '../lib/core.mjs';
const args = process.argv.slice(2);
const command = args.shift();
function option(name) {
  const index = args.indexOf(name);
  if (index < 0) return undefined;
  const value = args[index + 1];
  if (!value || value.startsWith('--')) throw new Error(`Missing value for ${name}`);
  return value;
}
try {
  let result;
  if (command === 'prepare') result = prepareQuality({ baseline: option('--baseline'), candidate: option('--candidate'), output: option('--output'), model: option('--model'), repeats: Number(option('--repeats') || 3) });
  else if (command === 'settings') result = calibrationSettings(option('--manifest'), { expectedActualModel: option('--actual-model'), maxCost: Number(option('--max-cost')), maxSecondsPerTrial: Number(option('--max-seconds-per-trial')) });
  else if (command === 'run') result = runCalibration(option('--manifest'), readJSON(option('--settings')));
  else if (command === 'check') { result = checkQualityCase(option('--case'), option('--workspace')); if (!result.passed) process.exitCode = 1; }
  else if (command === 'report') result = summarizeQuality(option('--manifest'));
  else throw new Error('Usage: quality.mjs prepare --baseline DIR|native --candidate DIR --output NEW_DIR --model MODEL [--repeats 3] | settings --manifest FILE --actual-model MODEL --max-cost USD --max-seconds-per-trial SECONDS | run --manifest FILE --settings FILE | check --case ID --workspace DIR | report --manifest FILE');
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
} catch (error) { process.stderr.write(`Quality benchmark: ${error.message}\n`); process.exitCode = 1; }
