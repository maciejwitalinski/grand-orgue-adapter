// Test: whether easymidi.Input captures notes from USB MIDI ports (under Electron).
// Usage: electron scripts/midi-input-test.js
// Press keys on the Clavinova / pedal keyboard — you should see log output.

let easymidi = null;
try {
  easymidi = require('easymidi');
} catch (err) {
  console.error('[test] easymidi unavailable:', err.message);
  process.exit(1);
}

let inputs;
try {
  inputs = easymidi.getInputs();
} catch (err) {
  console.error('[test] getInputs error:', err.message);
  process.exit(1);
}

console.log('[test] available MIDI inputs:');
inputs.forEach((n, i) => console.log(`  [${i}] ${n}`));

// Open all inputs and listen for notes.
const opened = [];
for (const name of inputs) {
  // Skip GrandOrgue ports (those are GO outputs, we don't want noise).
  if (/grandorgue/i.test(name)) continue;
  try {
    const input = new easymidi.Input(name);
    input.on('noteon', (msg) => {
      if (msg.velocity > 0) {
        console.log(`[NOTE ON ] ${name}  note=${msg.note} vel=${msg.velocity} ch=${msg.channel}`);
      } else {
        console.log(`[note off] ${name}  note=${msg.note} ch=${msg.channel}`);
      }
    });
    input.on('noteoff', (msg) => {
      console.log(`[NOTE OFF] ${name}  note=${msg.note} ch=${msg.channel}`);
    });
    opened.push(name);
  } catch (err) {
    console.warn(`[test] failed to open ${name}: ${err.message}`);
  }
}

console.log(`\n[test] listening on ${opened.length} inputs. Press keys (Ctrl+C to quit).\n`);
console.log('[test] waiting for notes... (120s)');

setTimeout(() => {
  console.log('\n[test] done — closing.');
  process.exit(0);
}, 120000);