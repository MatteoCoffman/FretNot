import { create } from "zustand";
import type { CoachResponse } from "../engines/coach/coachService";

const STORAGE_KEY = "fretnot.coachHistory.v1";
const MAX_STORED_RESPONSES = 20;

function loadStoredResponses(): CoachResponse[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is CoachResponse =>
          Boolean(
            item &&
              typeof item === "object" &&
              typeof item.id === "string" &&
              typeof item.headline === "string" &&
              typeof item.feedback === "string"
          )
      )
      .slice(0, MAX_STORED_RESPONSES);
  } catch {
    return [];
  }
}

function saveStoredResponses(responses: CoachResponse[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(responses.slice(0, MAX_STORED_RESPONSES))
    );
  } catch {
    // ignore storage quota / private mode errors
  }
}

export interface CoachStoreState {
  responses: CoachResponse[];
  addResponse: (response: CoachResponse) => void;
  ensureInitialResponse: (response: CoachResponse) => void;
  keepLatestOnly: () => void;
  clearAll: () => void;
}

export const useCoachStore = create<CoachStoreState>((set) => ({
  responses: loadStoredResponses(),

  addResponse: (response) =>
    set((state) => {
      const next = [response, ...state.responses].slice(0, MAX_STORED_RESPONSES);
      saveStoredResponses(next);
      return { responses: next };
    }),

  ensureInitialResponse: (response) =>
    set((state) => {
      if (state.responses.length > 0) return state;
      const next = [response];
      saveStoredResponses(next);
      return { responses: next };
    }),

  keepLatestOnly: () =>
    set((state) => {
      const next = state.responses.slice(0, 1);
      saveStoredResponses(next);
      return { responses: next };
    }),

  clearAll: () => {
    saveStoredResponses([]);
    set({ responses: [] });
  },
}));
