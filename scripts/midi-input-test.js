// Test: czy easymidi.Input wychwytuje nuty z portów USB MIDI (pod Electronem).
// Użycie: electron scripts/midi-input-test.js
// Naciskaj klawisze na Clavinova / klawiaturze nożnej — powinieneś widzieć log.

let easymidi = null;
try {
  easymidi = require('easymidi');
} catch (err) {
  console.error('[test] easymidi niedostępny:', err.message);
  process.exit(1);
}

let inputs;
try {
  inputs = easymidi.getInputs();
} catch (err) {
  console.error('[test] getInputs błąd:', err.message);
  process.exit(1);
}

console.log('[test] dostępne wejścia MIDI:');
inputs.forEach((n, i) => console.log(`  [${i}] ${n}`));

// Otwórz wszystkie wejścia i nasłuchuj nut.
const opened = [];
for (const name of inputs) {
  // Pomijamy porty GrandOrgue (to wyjścia GO, nie chcemy slofu).
  if (/grandorgue/i.test(name)) continue;
  try {
    const input = new easymidi.Input(name);
    input.on('noteon', (msg) => {
      if (msg.velocity > 0) {
        console.log(`[NUTA ON ] ${name}  note=${msg.note} vel=${msg.velocity} ch=${msg.channel}`);
      } else {
        console.log(`[nuta off] ${name}  note=${msg.note} ch=${msg.channel}`);
      }
    });
    input.on('noteoff', (msg) => {
      console.log(`[NUTA OFF] ${name}  note=${msg.note} ch=${msg.channel}`);
    });
    opened.push(name);
  } catch (err) {
    console.warn(`[test] nie udało się otworzyć ${name}: ${err.message}`);
  }
}

console.log(`\n[test] nasłuchuję na ${opened.length} wejściach. Naciskaj klawisze (Ctrl+C aby wyjść).\n`);
console.log('[test] oczekiwanie na nuty... (120s)');

setTimeout(() => {
  console.log('\n[test] koniec — zamykam.');
  process.exit(0);
}, 120000);