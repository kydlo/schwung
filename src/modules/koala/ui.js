/*
 * Koala Mode
 *
 * Purpose-built MIDI controller for Koala Sampler.
 *
 * Move's 32-pad grid (4 rows × 8 cols) is split into two 4×4 halves:
 *   Left  4×4 → Bank A (page 1, orange) or Bank C (page 2, green)
 *   Right 4×4 → Bank B (page 1, yellow) or Bank D (page 2, cyan)
 *
 * Koala default pad notes (channel 1):
 *   Bank A: 36–51   Bank B: 52–67   Bank C: 68–83   Bank D: 84–99
 *
 *   Pad layout matches Koala's 4×4 grid — bottom-left = pad 1, top-right = pad 16.
 *
 * Step 1: switch to banks A + B
 * Step 2: switch to banks C + D
 *
 * Knobs 1–8 send CCs 20–27 on channel 1.
 * Use MIDI Learn in Koala to assign each knob to an effect parameter.
 */

import {
    Black, White, LightGrey, DarkGrey,
    Bright, Ochre, NeonGreen, Cyan,
    MidiNoteOn, MidiNoteOff, MidiCC,
    MovePads, MoveSteps,
    MoveKnob1, MoveKnob8
} from '/data/UserData/schwung/shared/constants.mjs';

import {
    isNoiseMessage, isCapacitiveTouchMessage,
    setLED, decodeDelta
} from '/data/UserData/schwung/shared/input_filter.mjs';

/* Bank colors */
const COLOR_BANK_A  = Bright;     // Orange  — Bank A (left, page 1)
const COLOR_BANK_B  = Ochre;      // Yellow  — Bank B (right, page 1)
const COLOR_BANK_C  = NeonGreen;  // Green   — Bank C (left, page 2)
const COLOR_BANK_D  = Cyan;       // Cyan    — Bank D (right, page 2)
const COLOR_ACTIVE  = White;      // Pad currently pressed
const COLOR_PAGE_ON = White;      // Active page step indicator
const COLOR_PAGE_OFF = DarkGrey;  // Inactive page step indicator

/* MIDI output channel for Koala (0-indexed; 0 = channel 1) */
const KOALA_CH = 0;

/* Koala bank base notes: A, B, C, D */
const BANK_BASES = [36, 52, 68, 84];

/* Output CCs for knobs 1–8 — MIDI Learn these in Koala */
const KNOB_CCS = [20, 21, 22, 23, 24, 25, 26, 27];

/* State */
let page = 0;  // 0 = A+B, 1 = C+D
let knobValues = new Array(8).fill(64);

/* Progressive LED init */
let ledInitPending = false;
let ledInitIndex   = 0;
let ledBatch       = [];
const LEDS_PER_FRAME = 8;

/* Display lines */
let line1 = 'Koala Mode';
let line2 = '';
let line3 = '';
let line4 = '';

/* ---- Pad helpers ---- */

function padCol(pad) { return (pad - 68) % 8; }
function padRow(pad) { return Math.floor((pad - 68) / 8); }

/* Koala MIDI note for a given Move pad on the current page */
function koalaNote(pad) {
    const row = padRow(pad);
    const col = padCol(pad);
    if (col < 4) {
        return (page === 0 ? BANK_BASES[0] : BANK_BASES[2]) + row * 4 + col;
    } else {
        return (page === 0 ? BANK_BASES[1] : BANK_BASES[3]) + row * 4 + (col - 4);
    }
}

/* Resting LED color for a pad based on its bank */
function padRestColor(pad) {
    const col = padCol(pad);
    if (page === 0) return col < 4 ? COLOR_BANK_A : COLOR_BANK_B;
    else            return col < 4 ? COLOR_BANK_C : COLOR_BANK_D;
}

/* Bank label for display ("A" / "B" / "C" / "D") */
function bankLabel(pad) {
    const col = padCol(pad);
    if (page === 0) return col < 4 ? 'A' : 'B';
    else            return col < 4 ? 'C' : 'D';
}

/* Short note name, e.g. "C3", "F#4" */
function noteName(n) {
    const names = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
    return names[n % 12] + (Math.floor(n / 12) - 1);
}

/* ---- Display ---- */

function refreshDisplay() {
    line2 = page === 0 ? 'Banks A + B' : 'Banks C + D';
    line4 = 'Step1:A+B  Step2:C+D';
}

function drawUI() {
    clear_screen();
    print(2,  2, line1, 1);
    print(2, 18, line2, 1);
    print(2, 34, line3, 1);
    print(2, 50, line4, 1);
}

/* ---- Progressive LED init ---- */

function triggerLedInit() {
    /* Build full LED list: step indicators + all 32 pads */
    ledBatch = [
        { note: MoveSteps[0], color: page === 0 ? COLOR_PAGE_ON  : COLOR_PAGE_OFF },
        { note: MoveSteps[1], color: page === 1 ? COLOR_PAGE_ON  : COLOR_PAGE_OFF }
    ];
    for (const pad of MovePads) {
        ledBatch.push({ note: pad, color: padRestColor(pad) });
    }
    ledInitPending = true;
    ledInitIndex   = 0;
}

function setupLedBatch() {
    const end = Math.min(ledInitIndex + LEDS_PER_FRAME, ledBatch.length);
    for (let i = ledInitIndex; i < end; i++) {
        setLED(ledBatch[i].note, ledBatch[i].color);
    }
    ledInitIndex = end;
    if (ledInitIndex >= ledBatch.length) {
        ledInitPending = false;
    }
}

/* ---- External MIDI send helpers ---- */

function sendNoteOn(note, vel) {
    const st = MidiNoteOn | KOALA_CH;
    move_midi_external_send([2 << 4 | 0x09, st, note, vel]);
}

function sendNoteOff(note) {
    const st = MidiNoteOff | KOALA_CH;
    move_midi_external_send([2 << 4 | 0x08, st, note, 0]);
}

function sendCC(cc, val) {
    const st = MidiCC | KOALA_CH;
    move_midi_external_send([2 << 4 | 0x0B, st, cc, val]);
}

/* ---- Module lifecycle ---- */

globalThis.init = function () {
    console.log('koala: starting');
    line1 = 'Koala Mode';
    line3 = '';
    refreshDisplay();
    triggerLedInit();
};

globalThis.tick = function () {
    if (ledInitPending) setupLedBatch();
    drawUI();
};

globalThis.onMidiMessageExternal = function (data) {
    /* Koala feedback not used */
};

globalThis.onMidiMessageInternal = function (data) {
    if (isNoiseMessage(data)) return;
    if (isCapacitiveTouchMessage(data)) return;

    const status   = data[0] & 0xF0;
    const d1       = data[1];
    const d2       = data[2];
    const isNoteOn = status === MidiNoteOn && d2 > 0;
    const isNote   = status === MidiNoteOn || status === MidiNoteOff;
    const isCC     = status === MidiCC;

    /* --- Note messages --- */
    if (isNote) {
        /* Page switching: Step 1 → A+B, Step 2 → C+D */
        if (d1 === MoveSteps[0] && isNoteOn) {
            page = 0;
            refreshDisplay();
            line3 = '';
            triggerLedInit();
            return;
        }
        if (d1 === MoveSteps[1] && isNoteOn) {
            page = 1;
            refreshDisplay();
            line3 = '';
            triggerLedInit();
            return;
        }

        /* Pad → Koala note */
        if (MovePads.includes(d1)) {
            const kNote = koalaNote(d1);
            if (isNoteOn) {
                sendNoteOn(kNote, d2);
                setLED(d1, COLOR_ACTIVE);
                line3 = `Bank ${bankLabel(d1)}: ${noteName(kNote)}  vel ${d2}`;
            } else {
                sendNoteOff(kNote);
                setLED(d1, padRestColor(d1));
                line3 = '';
            }
            return;
        }
    }

    /* --- CC messages --- */
    if (isCC) {
        /* Knobs 1–8 → Koala CCs 20–27 */
        if (d1 >= MoveKnob1 && d1 <= MoveKnob8) {
            const idx   = d1 - MoveKnob1;
            const delta = decodeDelta(d2);
            knobValues[idx] = Math.max(0, Math.min(127, knobValues[idx] + delta));
            sendCC(KNOB_CCS[idx], knobValues[idx]);
            const dir = delta > 0 ? '+' : '-';
            line3 = `CC ${KNOB_CCS[idx]}: ${knobValues[idx]} (${dir}${Math.abs(delta)})`;
            return;
        }
    }
};
