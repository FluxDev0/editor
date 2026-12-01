import { Synth } from './js/synth.js';
import { FXChain } from './js/fx.js';
import { Sequencer } from './js/sequencer.js';
import { Splitter } from './js/splitter.js';
import { $, Track } from './js/types.js';
import { downloadFile, readJsonFile } from './js/files.js';

/** @type {AudioContext} */
let audioCtx;
/** @type {Synth} */
let synth;
/** @type {Sequencer} */
let sequencer;
/** @type {GainNode} */
let masterGain;

/** @type {HTMLCanvasElement} */
const canvas = $(HTMLCanvasElement ,'canvas#gridCanvas');

const sequencerOptions = {
    totalSteps: 128, 
    numRows: 64, 
    cellWidth: 20, 
    cellHeight: 20
}

sequencer = new Sequencer(canvas, sequencerOptions);

sequencer.setInputs("#sequencer-inputs.sidebar-section");

// 1. Links <-> Rechts Splitter (Sidebar vs. Hauptbereich)
new Splitter({
    gutter: $(HTMLElement, '#gutterSidebar'),
    paneA: $(HTMLElement, '#sidebarPane'),
    paneB: $(HTMLElement, '#mainPane'),
    direction: 'horizontal',
    minA: 160,
    minB: 400,
    onResize: () => sequencer.draw()
});

// 2. Oben <-> Unten Splitter (Sequencer vs. Bottom FX/Synth Panel)
new Splitter({
    gutter: $(HTMLElement, '#gutterMain'),
    paneA: $(HTMLElement, '#sequencerPane'),
    paneB: $(HTMLElement, '#bottomPane'),
    direction: 'vertical',
    minA: 200,
    minB: 100,
    onResize: () => sequencer.draw()
});

/** @type {boolean} */
let isPlaying = false;
/** @type {number} */
let currentStep = 0;
/** @type {number} */
let nextStepTime = 0.0;
/** @type {number} */
let schedulerTimer;

/** @type {HTMLSelectElement} */
const trackSelect = $(HTMLSelectElement, '#trackSelect');

// UI Dropdown für Tracks aktualisieren
function updateTrackDropdown() {
    trackSelect.innerHTML = '';
    sequencer.tracks.forEach(track => {
        const opt = document.createElement('option');
        opt.value = track.id;
        opt.textContent = track.name;
        opt.selected = (track.id === sequencer.activeTrackId);
        trackSelect.appendChild(opt);
    });
}

updateTrackDropdown();

sequencer.setActiveTrack(trackSelect.value);

// Event Listener
trackSelect.addEventListener('change', (e) => {
    sequencer.setActiveTrack(/** @type {HTMLSelectElement} */ (e.target).value);
    updateSynthUIFromActiveTrack();
});

$(HTMLElement, '#addTrackBtn').addEventListener('click', () => {
    const name = prompt('Name für die neue Spur:', 'Track ' + (sequencer.tracks.length + 1));
    if (name) {
        const randomColor = '#' + Math.floor(Math.random() * 16777215).toString(16);
        const newTrack = sequencer.addTrack(name, randomColor);

        if (audioCtx) {
            newTrack.fxChain = new FXChain(audioCtx);
            newTrack.fxChain.outputNode.connect(masterGain);
            newTrack.fxChain.setParams(newTrack.fxParams);
        }

        updateTrackDropdown();
        updateSynthUIFromActiveTrack();
    }
});

$(HTMLElement, '#cloneTrackBtn').addEventListener('click', () => {
    sequencer.cloneCurrentTrack();
    updateTrackDropdown();
    updateSynthUIFromActiveTrack();
});

function initAudio() {
    if (!audioCtx) {
        audioCtx = new window.AudioContext();
        masterGain = audioCtx.createGain();
        masterGain.connect(audioCtx.destination);
        masterGain.gain.value = 1;

        // Allen bereits existierenden Tracks eine FXChain zuweisen und verbinden
        sequencer.tracks.forEach(track => {
            if (!track.fxChain) {
                track.fxChain = new FXChain(audioCtx);
                track.fxChain.outputNode.connect(masterGain);
                track.fxChain.setParams(track.fxParams);
            }
        });

        // Ein zentraler Synth, der je nach Note in den Eingang des jeweiligen Tracks routet
        synth = new Synth(audioCtx, masterGain); // Das Ziel wird nun dynamisch beim Abspielen gesetzt!
    }
    if (audioCtx.state === 'suspended') {
        audioCtx.resume();
    }
}

/**
 * 
 * @param {Track} track 
 */
function playNotes(track) {
    track.notes.forEach(note => {
        if (note.step === currentStep) {
            const freq = sequencer.getFreqForRow(note.row);
            const duration = sequencer.stepsToSeconds(note.durationSteps);

            // Prüfen ob Track eine FXChain hat und diese updaten
            if (track.fxChain instanceof FXChain) {
                track.fxChain.setParams(track.fxParams);
                synth.destination = track.fxChain.inputNode; // Synth routet in diesen Track-Effekt!
            } else if (audioCtx) {
                // Fallback falls Track noch keine hat
                track.fxChain = new FXChain(audioCtx);
                track.fxChain.outputNode.connect(masterGain);
                track.fxChain.setParams(track.fxParams);
                synth.destination = track.fxChain.inputNode;
            }

            synth.playNote(freq, nextStepTime, duration, track.synthParams, track.volume);
        }
    });
}

function schedulePlayback() {
    if (!isPlaying) return;

    const lookahead = 0.1; // 100 Millisekunden in die Zukunft schauen

    // Solange der nächste Step innerhalb unseres kleinen Zeitfensters liegt...
    while (nextStepTime < audioCtx.currentTime + lookahead) {

        let soloTrack = false;
        // 1. Finde alle Noten, die GENAU in diesem Step STARTEN
        sequencer.tracks.forEach(track => {
            if (track.solo) {
                soloTrack = true;
                playNotes(track)
            }
        });

        if (soloTrack == false) {
            sequencer.tracks.forEach(track => {
                if (track.muted) return;

                playNotes(track)
            });
        }

        // 2. Playhead-Grafik exakt zur berechneten Zeit zeichnen
        const stepToDraw = currentStep;
        const timeUntilPlay = Math.max(0, (nextStepTime - audioCtx.currentTime) * 1000);

        setTimeout(() => {
            if (isPlaying) {
                sequencer.playheadStep = stepToDraw;
                sequencer.draw();
            }
        }, timeUntilPlay);

        // 3. Zeit und Step für den nächsten Schleifendurchlauf erhöhen
        nextStepTime += sequencer.stepsToSeconds(1);
        currentStep++;

        // 4. Stoppen, wenn das Ende des Grids erreicht ist
        if (currentStep >= sequencer.totalSteps) {
            isPlaying = false;
            setTimeout(() => {
                sequencer.playheadStep = -1;
                sequencer.draw();
            }, timeUntilPlay + (sequencer.stepsToSeconds(1) * 1000));
            break;
        }
    }

    // Funktion kurz darauf erneut aufrufen, um den nächsten Puffer zu füllen
    if (isPlaying) {
        schedulerTimer = setTimeout(schedulePlayback, 25);
    }
}

$(HTMLElement, '#playBtn').addEventListener('click', () => {
    if (isPlaying) {
        clearTimeout(schedulerTimer);

        sequencer.playheadStep = -1;
        sequencer.draw();

        if (synth) {
            synth.stopAll();
        }
    }

    initAudio(); // AudioContext ggf. starten
    isPlaying = true;

    currentStep = 0;
    // Kurze Start-Verzögerung von 50ms, damit die Engine ruckelfrei startet
    nextStepTime = audioCtx.currentTime + 0.05;

    // Scheduling-Loop starten
    schedulePlayback();
});

$(HTMLElement, '#stopBtn').addEventListener('click', () => {
    if (!isPlaying) return;

    isPlaying = false;
    clearTimeout(schedulerTimer); // Vorausschauendes Planen abbrechen

    // Visuellen Playhead zurücksetzen
    sequencer.playheadStep = -1;
    sequencer.draw();

    // Alle aktuell laufenden und geplanten Web-Audio-Nodes stummschalten
    if (synth) {
        synth.stopAll();
    }
});

$(HTMLElement, '.toolbar #downloadBtn').addEventListener('click', () => {
    downloadFile(JSON.stringify(sequencer.toJSON()), "Music Project.music");
});

$(HTMLElement, '.toolbar #openBtn').addEventListener('change', (event) => {
    //@ts-ignore
    loadProject(event.target.files[0]);
});

/**
 * 
 * @param {Blob} blob 
 */
async function loadProject(blob) {
    sequencer.fromJSON(await readJsonFile(blob));
    updateTrackDropdown();
}

function test1() {
    console.log("Original Sequencer Object: ", sequencer);

    const stringified = sequencer.toJSON();

    console.log("Sequencer Object before parsing: ", stringified);

    const seq2 = new Sequencer(canvas);
    seq2.fromJSON(stringified)

    console.log("Sequencer Object after parsing: ", seq2);
}

/**
 * 
 * @param {string} inputParentSelector 
 */
function setSynthInputs(inputParentSelector) {
    const parentnode = document.querySelector(inputParentSelector);
    if (!parentnode) {
        console.error("No Parentnode found.");
        return;
    }
    /** @type {HTMLSelectElement | null} */
    let select;
    /** @type {HTMLElement[]} */
    let inputs = [];

    select = parentnode.querySelector("select#type");
    if (select) inputs.push(select);
    select?.addEventListener("change", (e) => {
        sequencer.getActiveTrack().synthParams.type = /**@type {OscillatorType}*/(/**@type {HTMLSelectElement}*/(e.target).value)
    });

    select = parentnode.querySelector("select#filterType");
    if (select) inputs.push(select);
    select?.addEventListener("change", (e) => {
        sequencer.getActiveTrack().synthParams.filterType = /**@type {BiquadFilterType}*/(/**@type {HTMLSelectElement}*/(e.target).value)
    });

    parentnode.querySelectorAll(`input#octaveShift`).forEach((element) => {
        if (!(element instanceof HTMLInputElement)) return;
        inputs.push(element);
        element.addEventListener("input", (e) => {
            sequencer.getActiveTrack().synthParams.octaveShift = parseInt(
                element.value
            );
            parentnode.querySelectorAll(`input#octaveShift`).forEach((i) => {
                if (!(i instanceof HTMLInputElement)) return;
                i.value = element.value
            });
        });
    });

    /**@type {string[]}*/
    const selectors = ["detune", "attack", "decay", "sustain", "release", "filterCutoff", "filterResonance"];
    initFloatInputs(parentnode, selectors, "synthParams")
    const fxselectors = ["distortionAmount", "delayTime", "delayFeedback", "delayMix", "reverbMix", "lfoFreq", "lfoDepth"];
    initFloatInputs(parentnode, fxselectors, "fxParams")
    initFloatInputs(parentnode, ["volume"])

    /**@type {(keyof import("./js/types.js").Track)[]}*/
    const params2 = ["solo", "hide", "muted"];

    params2.forEach((selector) => {
        parentnode.querySelectorAll(`input#${selector}`).forEach((element) => {
            if (!(element instanceof HTMLInputElement)) return;
            inputs.push(element);
            element.addEventListener("input", (e) => {
                /**@type {boolean}*/(sequencer.getActiveTrack()[selector]) = element.checked;
            });
        });
    });

    updateSynthUIFromActiveTrack();

    document.querySelectorAll(`input#masterVolume`).forEach((element) => {
        if (!(element instanceof HTMLInputElement)) return;
        element.addEventListener("input", (e) => {
            if (!masterGain) initAudio();
            masterGain.gain.value = parseFloat(element.value);
            document.querySelectorAll(`input#masterVolume`).forEach((i) => {
                if (!(i instanceof HTMLInputElement)) return;
                i.value = element.value
            });
        });
    });
}

function updateSynthUIFromActiveTrack() {
    const activeTrack = sequencer.getActiveTrack();
    if (!activeTrack) return;

    const params = activeTrack.synthParams;
    const container = document.querySelector('#synth-inputs');
    if (!container) return;

    /** @type {(keyof import("./js/types.js").SynthParameters)[]} */
    const selectIds = ["type", "filterType"];

    selectIds.forEach((id) => {
        /** @type {HTMLSelectElement | null} */
        const select = container.querySelector(`select#${id}`);
        if (select) select.value = params[id].toString();
    });

    /**@type {string[]}*/
    let selectors = ["octaveShift", "detune", "attack", "decay", "sustain", "release", "filterCutoff", "filterResonance"];
    updateInputs(activeTrack, selectors, "synthParams");
    selectors = ["distortionAmount", "delayTime", "delayFeedback", "delayMix", "reverbMix", "lfoFreq", "lfoDepth"];
    updateInputs(activeTrack, selectors, "fxParams");
    updateInputs(activeTrack, ["volume"]);

    /**@type {(keyof import("./js/types.js").Track)[]}*/
    const params2 = ["solo", "hide", "muted"];

    params2.forEach(id => {
        document.querySelectorAll(`input#${id}`).forEach((i) => {
            if (!(i instanceof HTMLInputElement)) return;
            //@ts-ignore
            i.checked = activeTrack[id];
        });
    });

    document.querySelectorAll(`input#masterVolume`).forEach((i) => {
        if (!(i instanceof HTMLInputElement)) return;
        if (!masterGain) initAudio();
        i.value = masterGain.gain.value.toString();
    });
}

/**
 * 
 * @param {Element} parentnode
 * @param {any[]} selectors
 * @param {string | undefined} preselector
 */
function initFloatInputs(parentnode, selectors, preselector = undefined) {
    selectors.forEach((selector) => {
        parentnode.querySelectorAll(`input#${selector}`).forEach((element) => {
            if (!(element instanceof HTMLInputElement)) return;
            element.addEventListener("input", (e) => {
                if (preselector) {
                    //@ts-ignore
                    sequencer.getActiveTrack()[preselector][selector] = parseFloat(element.value);
                } else {
                    //@ts-ignore
                    sequencer.getActiveTrack()[selector] = parseFloat(element.value);
                }
                parentnode.querySelectorAll(`input#${selector}`).forEach((i) => {
                    if (!(i instanceof HTMLInputElement)) return;
                    i.value = element.value
                });
            });
        });
    });
}

/**
 * 
 * @param {Element} parentnode
 * @param {any[]} selectors
 * @param {string | undefined} preselector
 */
function initIntInputs(parentnode, selectors, preselector = undefined) {
    selectors.forEach((selector) => {
        parentnode.querySelectorAll(`input#${selector}`).forEach((element) => {
            if (!(element instanceof HTMLInputElement)) return;
            element.addEventListener("input", (e) => {
                if (preselector) {
                    //@ts-ignore
                    sequencer.getActiveTrack()[preselector][selector] = parseInt(element.value);
                } else {
                    //@ts-ignore
                    sequencer.getActiveTrack()[selector] = parseFloat(element.value);
                }
                parentnode.querySelectorAll(`input#${selector}`).forEach((i) => {
                    if (!(i instanceof HTMLInputElement)) return;
                    i.value = element.value
                });
            });
        });
    });
}

/**
 * 
 * @param {any[]} selectors
 * @param {string | undefined} preselector 
 * @param {any} activeTrack
 */
function updateInputs(activeTrack, selectors, preselector = undefined) {
    selectors.forEach(selector => {
        document.querySelectorAll(`input#${selector}`).forEach((i) => {
            if (!(i instanceof HTMLInputElement)) return;
            i.value = preselector ? activeTrack[preselector][selector].toString() : activeTrack[selector].toString();
        });
    });
}

setSynthInputs("#synth-inputs")
updateSynthUIFromActiveTrack();