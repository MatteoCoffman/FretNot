import {
  midiNumberToName,
  parseMidiArrayBuffer,
  type BeatMarker,
  type MeasureMarker,
  type ParsedSong,
  type SongHand,
  type SongNote,
  type SongTrack,
} from './midiParser';

// ============================================================================
// Lightweight Pure-JS XML Node Tree (works in BOTH Browser & Node/Vitest)
// ============================================================================
interface XmlNode {
  tag: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}

function decodeEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function parseAttributes(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(raw)) !== null) {
    attrs[m[1]] = decodeEntities(m[2] ?? m[3] ?? '');
  }
  return attrs;
}

function parseXmlLight(xml: string): XmlNode | null {
  // Strip XML declarations, comments, DOCTYPE, CDATA wrappers
  const cleaned = xml
    .replace(/^\uFEFF/, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<!DOCTYPE[\s\S]*?(?:\[[\s\S]*?\]\s*)?>/gi, '');

  const root: XmlNode = { tag: '__root__', attrs: {}, children: [], text: '' };
  const stack: XmlNode[] = [root];

  const tokenRe = /<(\/)?([A-Za-z_][\w:.-]*)([^>]*?)(\/)?>|([^<]+)/g;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(cleaned)) !== null) {
    const [, closingSlash, tagName, attrStr, selfClosing, textChunk] = match;

    if (textChunk !== undefined) {
      if (stack.length > 1) {
        stack[stack.length - 1].text += decodeEntities(textChunk);
      }
      continue;
    }

    if (closingSlash) {
      // Pop matching open tag
      for (let i = stack.length - 1; i >= 1; i--) {
        if (stack[i].tag === tagName) {
          stack.length = i;
          break;
        }
      }
    } else {
      const node: XmlNode = {
        tag: tagName,
        attrs: attrStr ? parseAttributes(attrStr) : {},
        children: [],
        text: '',
      };
      stack[stack.length - 1].children.push(node);
      if (!selfClosing) {
        stack.push(node);
      }
    }
  }

  return root.children[0] ?? null;
}

function domElementToXmlNode(el: Element): XmlNode {
  const attrs: Record<string, string> = {};
  for (let i = 0; i < el.attributes.length; i++) {
    const a = el.attributes[i];
    attrs[a.name] = a.value;
  }
  const children: XmlNode[] = [];
  let text = '';
  for (let i = 0; i < el.childNodes.length; i++) {
    const child = el.childNodes[i];
    if (child.nodeType === 1) {
      children.push(domElementToXmlNode(child as Element));
    } else if (child.nodeType === 3 || child.nodeType === 4) {
      text += child.textContent ?? '';
    }
  }
  return { tag: el.tagName, attrs, children, text };
}

function parseXmlToTree(xmlString: string): XmlNode | null {
  if (typeof DOMParser !== 'undefined') {
    try {
      const doc = new DOMParser().parseFromString(xmlString, 'application/xml');
      const parseErr = doc.getElementsByTagName('parsererror');
      if (parseErr.length === 0 && doc.documentElement) {
        return domElementToXmlNode(doc.documentElement);
      }
    } catch {
      // Fall back to lightweight parser below
    }
  }
  return parseXmlLight(xmlString);
}

function findChild(node: XmlNode, tag: string): XmlNode | undefined {
  return node.children.find((c) => c.tag === tag);
}

function findChildren(node: XmlNode, tag: string): XmlNode[] {
  return node.children.filter((c) => c.tag === tag);
}

function findDescendant(node: XmlNode, tag: string): XmlNode | undefined {
  for (const c of node.children) {
    if (c.tag === tag) return c;
    const found = findDescendant(c, tag);
    if (found) return found;
  }
  return undefined;
}

function childText(node: XmlNode, tag: string): string {
  return (findChild(node, tag)?.text ?? '').trim();
}

// ============================================================================
// MusicXML -> ParsedSong Conversion
// ============================================================================
const STEP_SEMITONE: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

const DYNAMICS_VELOCITY: Record<string, number> = {
  ppp: 0.32,
  pp: 0.44,
  p: 0.56,
  mp: 0.68,
  mf: 0.78,
  f: 0.88,
  ff: 0.94,
  fff: 0.98,
};

function pitchNodeToMidi(pitchNode: XmlNode): number | null {
  const step = childText(pitchNode, 'step').toUpperCase();
  const octStr = childText(pitchNode, 'octave');
  if (!(step in STEP_SEMITONE) || !octStr) return null;
  const octave = parseInt(octStr, 10);
  if (!Number.isFinite(octave)) return null;
  const alterStr = childText(pitchNode, 'alter');
  const alter = alterStr ? Math.round(parseFloat(alterStr)) : 0;
  return Math.max(0, Math.min(127, (octave + 1) * 12 + STEP_SEMITONE[step] + alter));
}

function extractTempoFromMeasureChild(child: XmlNode): number | null {
  if (child.tag === 'sound') {
    const t = parseFloat(child.attrs.tempo ?? '');
    if (Number.isFinite(t) && t > 10 && t < 400) return t;
  }
  if (child.tag === 'direction') {
    const sound = findDescendant(child, 'sound');
    if (sound?.attrs.tempo) {
      const t = parseFloat(sound.attrs.tempo);
      if (Number.isFinite(t) && t > 10 && t < 400) return t;
    }
    const perMin = findDescendant(child, 'per-minute');
    if (perMin) {
      const t = parseFloat(perMin.text.trim());
      if (Number.isFinite(t) && t > 10 && t < 400) return t;
    }
  }
  return null;
}

function extractDynamicVelocity(child: XmlNode): number | null {
  if (child.tag !== 'direction') return null;
  const dyn = findDescendant(child, 'dynamics');
  if (!dyn) return null;
  for (const c of dyn.children) {
    if (c.tag in DYNAMICS_VELOCITY) {
      return DYNAMICS_VELOCITY[c.tag];
    }
  }
  return null;
}

interface RawXmlNote {
  midi: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  velocity: number;
  partIndex: number;
  staff: number;
  measure: number;
  partName: string;
}

export function isMusicXmlFileName(fileName: string): boolean {
  return /\.(xml|musicxml)$/i.test(fileName.trim());
}

export function isMusicXmlBuffer(buffer: ArrayBuffer): boolean {
  const bytes = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 256));
  const head = new TextDecoder('utf-8', { fatal: false }).decode(bytes).trimStart();
  return head.startsWith('<?xml') || head.includes('<score-partwise') || head.includes('<score-timewise');
}

export function parseMusicXml(
  xmlString: string,
  fallbackTitle = 'Untitled MusicXML Score'
): ParsedSong {
  const root = parseXmlToTree(xmlString);
  if (!root || (root.tag !== 'score-partwise' && root.tag !== 'score-timewise')) {
    throw new Error('Unsupported or malformed MusicXML document (expected <score-partwise>).');
  }

  // Extract title
  const workTitle = findDescendant(root, 'work-title')?.text.trim();
  const movementTitle = findDescendant(root, 'movement-title')?.text.trim();
  const title = workTitle || movementTitle || fallbackTitle;

  // Map part ID -> part name from <part-list>
  const partNames = new Map<string, string>();
  const partList = findChild(root, 'part-list');
  if (partList) {
    for (const sp of findChildren(partList, 'score-part')) {
      const id = sp.attrs.id;
      const name = childText(sp, 'part-name');
      if (id) partNames.set(id, name || `Part ${id}`);
    }
  }

  const parts = findChildren(root, 'part');
  if (parts.length === 0) {
    throw new Error('MusicXML score contains no <part> elements.');
  }

  // Pass 1: Build master measure timeline from the first part (canonical meter & tempo grid)
  const measures: MeasureMarker[] = [];
  const beats: BeatMarker[] = [];
  let initialBpm = 120;
  let initialTimeSig: [number, number] = [4, 4];
  let foundInitialTempo = false;
  let foundInitialTime = false;

  {
    const masterMeasures = findChildren(parts[0], 'measure');
    let curBpm = 120;
    let curBeats = 4;
    let curBeatUnit = 4;
    let curSec = 0;
    let beatIndex = 0;

    masterMeasures.forEach((mNode, mIdx) => {
      for (const child of mNode.children) {
        if (child.tag === 'attributes') {
          const timeNode = findChild(child, 'time');
          if (timeNode) {
            const b = parseInt(childText(timeNode, 'beats'), 10);
            const bt = parseInt(childText(timeNode, 'beat-type'), 10);
            if (Number.isFinite(b) && b > 0 && Number.isFinite(bt) && bt > 0) {
              curBeats = b;
              curBeatUnit = bt;
              if (!foundInitialTime) {
                initialTimeSig = [b, bt];
                foundInitialTime = true;
              }
            }
          }
        }
        const maybeTempo = extractTempoFromMeasureChild(child);
        if (maybeTempo !== null) {
          curBpm = maybeTempo;
          if (!foundInitialTempo) {
            initialBpm = Math.round(maybeTempo);
            foundInitialTempo = true;
          }
        }
      }

      const quarterSec = 60 / curBpm;
      const beatSec = quarterSec * (4 / curBeatUnit);
      const measureDurSec = curBeats * beatSec;
      const measureNum = mIdx + 1;

      measures.push({
        measure: measureNum,
        startSec: curSec,
        endSec: curSec + measureDurSec,
        beatsPerMeasure: curBeats,
        beatUnit: curBeatUnit,
        bpm: Math.round(curBpm),
      });

      for (let b = 0; b < curBeats; b++) {
        beats.push({
          beatIndex,
          measure: measureNum,
          beatInMeasure: b + 1,
          timeSec: curSec + b * beatSec,
          isDownbeat: b === 0,
        });
        beatIndex++;
      }

      curSec += measureDurSec;
    });
  }

  // Pass 2: Extract notes across all parts, handling <divisions>, <chord/>, <backup>, <forward>, <staff>, and <tie>
  const rawNotes: RawXmlNote[] = [];

  parts.forEach((partNode, partIndex) => {
    const partId = partNode.attrs.id ?? `P${partIndex + 1}`;
    const partName = partNames.get(partId) || `Part ${partIndex + 1}`;
    const partMeasures = findChildren(partNode, 'measure');

    let divisions = 1;
    let curBpm = initialBpm;
    let curVelocity = 0.78;
    // Keyed by `${staff}:${midi}` to merge tied notes across beats and barlines
    const openTies = new Map<string, RawXmlNote>();

    partMeasures.forEach((mNode, mIdx) => {
      const measureNum = mIdx + 1;
      const measureInfo = measures[mIdx];
      const measureStartSec = measureInfo ? measureInfo.startSec : 0;
      if (measureInfo) curBpm = measureInfo.bpm;

      let cursorDivs = 0;
      let lastNoteStartDivs = 0;

      for (const child of mNode.children) {
        if (child.tag === 'attributes') {
          const divStr = childText(child, 'divisions');
          if (divStr) {
            const parsedDiv = parseFloat(divStr);
            if (Number.isFinite(parsedDiv) && parsedDiv > 0) {
              divisions = parsedDiv;
            }
          }
          continue;
        }

        const maybeTempo = extractTempoFromMeasureChild(child);
        if (maybeTempo !== null) {
          curBpm = maybeTempo;
        }

        const maybeVel = extractDynamicVelocity(child);
        if (maybeVel !== null) {
          curVelocity = maybeVel;
        }

        if (child.tag === 'backup') {
          const dur = parseFloat(childText(child, 'duration')) || 0;
          cursorDivs = Math.max(0, cursorDivs - dur);
          continue;
        }

        if (child.tag === 'forward') {
          const dur = parseFloat(childText(child, 'duration')) || 0;
          cursorDivs += dur;
          continue;
        }

        if (child.tag !== 'note') continue;

        const isGrace = findChild(child, 'grace') !== undefined;
        if (isGrace) continue;

        const isChord = findChild(child, 'chord') !== undefined;
        const isRest = findChild(child, 'rest') !== undefined;
        const durDivs = parseFloat(childText(child, 'duration')) || 0;
        const quarterSec = 60 / Math.max(20, curBpm);
        const durSec = Math.max(0.04, (durDivs / Math.max(1, divisions)) * quarterSec);

        const noteStartDivs = isChord ? lastNoteStartDivs : cursorDivs;
        if (!isChord) {
          lastNoteStartDivs = cursorDivs;
          cursorDivs += durDivs;
        }

        if (isRest) continue;

        const pitchNode = findChild(child, 'pitch');
        if (!pitchNode) continue;

        const midi = pitchNodeToMidi(pitchNode);
        if (midi === null) continue;

        const staffStr = childText(child, 'staff');
        const staff = staffStr ? Math.max(1, parseInt(staffStr, 10) || 1) : 1;
        const startSec = measureStartSec + (noteStartDivs / Math.max(1, divisions)) * quarterSec;

        // Inspect <tie type="start|stop"/>
        const ties = findChildren(child, 'tie');
        const hasTieStart = ties.some((t) => t.attrs.type === 'start');
        const hasTieStop = ties.some((t) => t.attrs.type === 'stop');
        const tieKey = `${staff}:${midi}`;

        if (hasTieStop && openTies.has(tieKey)) {
          const prevNote = openTies.get(tieKey)!;
          prevNote.durationSec += durSec;
          prevNote.endSec = prevNote.startSec + prevNote.durationSec;
          if (!hasTieStart) {
            openTies.delete(tieKey);
          }
          continue;
        }

        const raw: RawXmlNote = {
          midi,
          startSec,
          endSec: startSec + durSec,
          durationSec: durSec,
          velocity: curVelocity,
          partIndex,
          staff,
          measure: measureNum,
          partName,
        };
        rawNotes.push(raw);

        if (hasTieStart) {
          openTies.set(tieKey, raw);
        }
      }
    });
  });

  // Group raw notes into logical tracks by (partIndex, staff)
  const trackKeyOrder: string[] = [];
  const trackGroups = new Map<string, RawXmlNote[]>();

  for (const rn of rawNotes) {
    const key = `${rn.partIndex}:${rn.staff}`;
    if (!trackGroups.has(key)) {
      trackKeyOrder.push(key);
      trackGroups.set(key, []);
    }
    trackGroups.get(key)!.push(rn);
  }

  // Assign default hand roles per track (staff 1 -> RH, staff 2 -> LH; multi-part fallback by pitch)
  const tracks: SongTrack[] = [];
  const trackIndexByKey = new Map<string, number>();

  const trackMeta = trackKeyOrder.map((key, idx) => {
    trackIndexByKey.set(key, idx);
    const group = trackGroups.get(key)!;
    let sum = 0;
    let min = 127;
    let max = 0;
    for (const n of group) {
      sum += n.midi;
      if (n.midi < min) min = n.midi;
      if (n.midi > max) max = n.midi;
    }
    const first = group[0];
    const avg = sum / Math.max(1, group.length);
    let hand: SongHand | null = null;
    if (parts.length === 1 && trackKeyOrder.length === 2) {
      hand = first.staff === 1 ? 'RH' : 'LH';
    } else if (first.staff === 1 && trackKeyOrder.some((k) => k === `${first.partIndex}:2`)) {
      hand = 'RH';
    } else if (first.staff === 2) {
      hand = 'LH';
    }
    return {
      key,
      idx,
      group,
      min,
      max,
      avg,
      partName: first.partName,
      staff: first.staff,
      hand: hand as SongHand | null,
    };
  });

  // Fill any unresolved track hands by descending average pitch
  const unresolved = trackMeta.filter((m) => m.hand === null).sort((a, b) => b.avg - a.avg);
  let hasRh = trackMeta.some((m) => m.hand === 'RH');
  let hasLh = trackMeta.some((m) => m.hand === 'LH');
  for (const item of unresolved) {
    if (!hasRh) {
      item.hand = 'RH';
      hasRh = true;
    } else if (!hasLh) {
      item.hand = 'LH';
      hasLh = true;
    } else {
      item.hand = 'backing';
    }
  }

  const singleTrackSplitC4 =
    trackMeta.length === 1 && trackMeta[0].min < 55 && trackMeta[0].max > 64;

  for (const m of trackMeta) {
    const label =
      m.hand === 'RH'
        ? `${m.partName} (Right Hand)`
        : m.hand === 'LH'
          ? `${m.partName} (Left Hand)`
          : m.partName;
    tracks.push({
      index: m.idx,
      name: label,
      instrument: 'Acoustic Grand Piano',
      channel: m.idx,
      isPercussion: false,
      hand: m.hand ?? 'backing',
      noteCount: m.group.length,
      minMidi: m.min,
      maxMidi: m.max,
    });
  }

  const notes: SongNote[] = [];
  let minMidi = 127;
  let maxMidi = 0;
  let durationSec = measures.length > 0 ? measures[measures.length - 1].endSec : 0;

  for (const m of trackMeta) {
    const trackHand = m.hand ?? 'backing';
    m.group.forEach((rn, noteIdx) => {
      const hand: SongHand = singleTrackSplitC4
        ? rn.midi >= 60
          ? 'RH'
          : 'LH'
        : trackHand;

      if (rn.midi < minMidi) minMidi = rn.midi;
      if (rn.midi > maxMidi) maxMidi = rn.midi;
      if (rn.endSec > durationSec) durationSec = rn.endSec;

      notes.push({
        id: `xml-t${m.idx}-n${noteIdx}-${rn.midi}`,
        midi: rn.midi,
        name: midiNumberToName(rn.midi),
        startSec: rn.startSec,
        endSec: rn.endSec,
        durationSec: rn.durationSec,
        velocity: rn.velocity,
        trackIndex: m.idx,
        hand,
        measure: rn.measure,
      });
    });
  }

  notes.sort((a, b) => {
    const diff = a.startSec - b.startSec;
    if (Math.abs(diff) > 1e-6) return diff;
    return a.midi - b.midi;
  });

  if (notes.length === 0) {
    minMidi = 48;
    maxMidi = 72;
  }

  return {
    title,
    durationSec,
    bpm: initialBpm,
    timeSignature: initialTimeSig,
    ppq: 480,
    tracks,
    notes,
    measures,
    beats,
    minMidi,
    maxMidi,
    singleTrackSplitC4,
  };
}

/**
 * Unified loader for both Standard MIDI (.mid/.midi) and MusicXML (.xml/.musicxml) ArrayBuffers.
 */
export function parseSongArrayBuffer(
  buffer: ArrayBuffer,
  fileName: string,
  fallbackTitle?: string
): ParsedSong {
  const defaultTitle =
    fallbackTitle || fileName.replace(/\.(mid|midi|xml|musicxml)$/i, '') || 'Untitled Song';

  if (isMusicXmlFileName(fileName) || isMusicXmlBuffer(buffer)) {
    const text = new TextDecoder('utf-8').decode(buffer);
    return parseMusicXml(text, defaultTitle);
  }
  return parseMidiArrayBuffer(buffer, defaultTitle);
}
