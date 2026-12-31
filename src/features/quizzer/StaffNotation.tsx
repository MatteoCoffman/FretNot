import { useEffect, useMemo, useRef, useState } from "react";
import {
  Accidental,
  Formatter,
  Renderer,
  Stave,
  StaveConnector,
  StaveNote,
  Voice,
} from "vexflow";
import {
  formatMidiNoteName,
  midiToPitchClass,
  type StaffClefMode,
} from "./challengeMatcher";

export interface StaffNotationProps {
  /** MIDI notes to display on the staff */
  midis: number[];
  /** Optional clef display mode */
  clef?: StaffClefMode;
  /** "chord" stacks all midis vertically; "sequence" renders notes left-to-right (for scales) */
  layout?: "chord" | "sequence";
  /** MIDI numbers (or pitch classes if matchByPitchClass) currently matched by the user */
  matchedMidis?: number[];
  /** Highlighted active index in sequence mode */
  activeStepIndex?: number;
  /** Prefer flat accidentals (Bb, Eb, Ab, Db, Gb) instead of sharps */
  preferFlats?: boolean;
  /** Optional caption shown in top-right of the music sheet */
  caption?: string;
  className?: string;
}

const SHARP_VEX = [
  "c",
  "c#",
  "d",
  "d#",
  "e",
  "f",
  "f#",
  "g",
  "g#",
  "a",
  "a#",
  "b",
];

const FLAT_VEX = [
  "c",
  "db",
  "d",
  "eb",
  "e",
  "f",
  "gb",
  "g",
  "ab",
  "a",
  "bb",
  "b",
];

interface VexKeyInfo {
  midi: number;
  key: string; // e.g. "c#/4"
  accidental: "#" | "b" | null;
}

function midiToVexKey(midi: number, preferFlats: boolean): VexKeyInfo {
  const clamped = Math.max(24, Math.min(108, Math.round(midi)));
  const pc = midiToPitchClass(clamped);
  const octave = Math.floor(clamped / 12) - 1;
  const name = preferFlats ? FLAT_VEX[pc] : SHARP_VEX[pc];
  const accidental = name.includes("#")
    ? "#"
    : name.includes("b")
      ? "b"
      : null;
  return {
    midi: clamped,
    key: `${name}/${octave}`,
    accidental,
  };
}

function buildChordStaveNote(
  midis: number[],
  clef: "treble" | "bass",
  preferFlats: boolean,
  matchedSet: Set<number>
): StaveNote {
  const sorted = [...new Set(midis)].sort((a, b) => a - b);
  const infos = sorted.map((m) => midiToVexKey(m, preferFlats));

  const note = new StaveNote({
    clef,
    keys: infos.map((i) => i.key),
    duration: "w",
  });

  infos.forEach((info, index) => {
    if (info.accidental) {
      note.addModifier(new Accidental(info.accidental), index);
    }
    const isMatched = matchedSet.has(info.midi);
    note.setKeyStyle(index, {
      fillStyle: isMatched ? "#15803d" : "#1c1712",
      strokeStyle: isMatched ? "#15803d" : "#1c1712",
    });
  });

  return note;
}

function buildRestStaveNote(clef: "treble" | "bass"): StaveNote {
  const rest = new StaveNote({
    clef,
    keys: [clef === "treble" ? "b/4" : "d/3"],
    duration: "wr",
  });
  rest.setStyle({ fillStyle: "#9c9182", strokeStyle: "#9c9182" });
  return rest;
}

export function StaffNotation({
  midis,
  clef = "grand",
  layout = "chord",
  matchedMidis = [],
  activeStepIndex = -1,
  preferFlats = false,
  caption,
  className = "",
}: StaffNotationProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [renderFailed, setRenderFailed] = useState(false);

  const normalizedMidis = useMemo(
    () => midis.filter((m) => Number.isFinite(m)),
    [midis]
  );

  const matchedKey = useMemo(
    () => [...new Set(matchedMidis)].sort((a, b) => a - b).join(","),
    [matchedMidis]
  );

  const midisKey = useMemo(() => normalizedMidis.join(","), [normalizedMidis]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    container.innerHTML = "";
    setRenderFailed(false);

    if (normalizedMidis.length === 0) return;

    try {
      const isGrand = clef === "grand" && layout === "chord";
      const width = layout === "sequence" ? 460 : 340;
      const height = isGrand ? 210 : 128;

      const renderer = new Renderer(container, Renderer.Backends.SVG);
      renderer.resize(width, height);
      const context = renderer.getContext();
      context.setFont("Arial", 10);

      const matchedSet = new Set(matchedMidis);

      if (layout === "sequence") {
        // Determine whether treble or bass suits the scale range better
        const avgMidi =
          normalizedMidis.reduce((sum, m) => sum + m, 0) /
          normalizedMidis.length;
        const seqClef: "treble" | "bass" =
          clef === "bass" || (clef === "grand" && avgMidi < 57)
            ? "bass"
            : "treble";

        const stave = new Stave(16, 16, width - 32);
        stave.addClef(seqClef);
        stave.setContext(context).draw();

        const notes = normalizedMidis.map((midi, idx) => {
          const info = midiToVexKey(midi, preferFlats);
          const sn = new StaveNote({
            clef: seqClef,
            keys: [info.key],
            duration: "q",
          });
          if (info.accidental) {
            sn.addModifier(new Accidental(info.accidental), 0);
          }

          let color = "#1c1712";
          if (activeStepIndex >= 0) {
            if (idx < activeStepIndex) color = "#15803d"; // completed
            else if (idx === activeStepIndex) color = "#b45309"; // current target
            else color = "#78716c"; // upcoming
          } else if (matchedSet.has(midi)) {
            color = "#15803d";
          }

          sn.setStyle({ fillStyle: color, strokeStyle: color });
          return sn;
        });

        const voice = new Voice({
          num_beats: notes.length,
          beat_value: 4,
        }).setStrict(false);
        voice.addTickables(notes);

        new Formatter()
          .joinVoices([voice])
          .format([voice], width - 108);
        voice.draw(context, stave);
      } else if (isGrand) {
        const trebleStave = new Stave(24, 12, width - 44);
        trebleStave.addClef("treble");
        trebleStave.setContext(context).draw();

        const bassStave = new Stave(24, 102, width - 44);
        bassStave.addClef("bass");
        bassStave.setContext(context).draw();

        const brace = new StaveConnector(trebleStave, bassStave);
        brace.setType(StaveConnector.type.BRACE);
        brace.setContext(context).draw();

        const lineLeft = new StaveConnector(trebleStave, bassStave);
        lineLeft.setType(StaveConnector.type.SINGLE_LEFT);
        lineLeft.setContext(context).draw();

        const lineRight = new StaveConnector(trebleStave, bassStave);
        lineRight.setType(StaveConnector.type.SINGLE_RIGHT);
        lineRight.setContext(context).draw();

        const trebleMidis = normalizedMidis.filter((m) => m >= 60);
        const bassMidis = normalizedMidis.filter((m) => m < 60);

        const trebleNote =
          trebleMidis.length > 0
            ? buildChordStaveNote(trebleMidis, "treble", preferFlats, matchedSet)
            : buildRestStaveNote("treble");

        const bassNote =
          bassMidis.length > 0
            ? buildChordStaveNote(bassMidis, "bass", preferFlats, matchedSet)
            : buildRestStaveNote("bass");

        const trebleVoice = new Voice({ num_beats: 4, beat_value: 4 }).setStrict(false);
        trebleVoice.addTickables([trebleNote]);
        const bassVoice = new Voice({ num_beats: 4, beat_value: 4 }).setStrict(false);
        bassVoice.addTickables([bassNote]);

        new Formatter()
          .joinVoices([trebleVoice])
          .joinVoices([bassVoice])
          .format([trebleVoice, bassVoice], width - 135);

        trebleVoice.draw(context, trebleStave);
        bassVoice.draw(context, bassStave);
      } else {
        const singleClef: "treble" | "bass" = clef === "bass" ? "bass" : "treble";
        const stave = new Stave(16, 16, width - 32);
        stave.addClef(singleClef);
        stave.setContext(context).draw();

        const chordNote = buildChordStaveNote(
          normalizedMidis,
          singleClef,
          preferFlats,
          matchedSet
        );
        const voice = new Voice({ num_beats: 4, beat_value: 4 }).setStrict(false);
        voice.addTickables([chordNote]);

        new Formatter().joinVoices([voice]).format([voice], width - 115);
        voice.draw(context, stave);
      }

      const svg = container.querySelector("svg");
      if (svg) {
        svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
        svg.style.width = "100%";
        svg.style.height = "auto";
        svg.style.maxWidth = `${width}px`;
        svg.style.display = "block";
        svg.style.margin = "0 auto";
      }
    } catch {
      setRenderFailed(true);
    }
  }, [midisKey, matchedKey, clef, layout, activeStepIndex, preferFlats, normalizedMidis, matchedMidis]);

  return (
    <div
      className={`relative rounded-xl border border-[var(--line-strong)] bg-[#faf5ea] px-4 py-3 text-[#1c1712] shadow-inner ${className}`}
    >
      <div className="mb-1 flex items-center justify-between text-[11px] font-medium uppercase tracking-[0.14em] text-[#6d6253]">
        <span>
          {clef === "grand"
            ? "Grand Staff"
            : clef === "bass"
              ? "Bass Clef"
              : "Treble Clef"}
        </span>
        {caption && <span className="font-mono-tech">{caption}</span>}
      </div>

      {!renderFailed ? (
        <div
          ref={containerRef}
          aria-label={`Music staff notation showing ${normalizedMidis.length} note${normalizedMidis.length === 1 ? "" : "s"}`}
          className="flex min-h-[110px] items-center justify-center"
        />
      ) : (
        /* Graceful clean SVG fallback if VexFlow fails in any restricted environment */
        <svg
          viewBox="0 0 320 110"
          className="mx-auto block w-full max-w-[320px]"
          role="img"
          aria-label="Fallback musical staff"
        >
          {[24, 36, 48, 60, 72].map((y) => (
            <line
              key={y}
              x1="16"
              y1={y}
              x2="304"
              y2={y}
              stroke="#57534e"
              strokeWidth="1.2"
            />
          ))}
          {normalizedMidis.map((midi, idx) => {
            const x = layout === "sequence" ? 56 + idx * 30 : 160;
            const offset = (midi - 64) * 3;
            const y = Math.max(12, Math.min(92, 60 - offset));
            const isMatched = matchedMidis.includes(midi);
            return (
              <g key={`${midi}-${idx}`}>
                <ellipse
                  cx={x}
                  cy={y}
                  rx="7"
                  ry="5"
                  fill={isMatched ? "#15803d" : "#1c1712"}
                />
                <text
                  x={x}
                  y="102"
                  textAnchor="middle"
                  fontSize="10"
                  fill="#57534e"
                >
                  {formatMidiNoteName(midi, preferFlats)}
                </text>
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}
