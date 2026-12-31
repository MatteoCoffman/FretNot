import {
  createUserWithEmailAndPassword,
  FacebookAuthProvider,
  GithubAuthProvider,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  type User as FirebaseUser,
} from "firebase/auth";
import { db } from "../storage/db";
import { getFirebaseAuth, isFirebaseConfigured } from "./firebaseConfig";

export type AuthProviderMode = "firebase" | "local";
export type OAuthProviderId = "google" | "github" | "facebook";

export function getEnabledOAuthProviders(): OAuthProviderId[] {
  if (!isFirebaseConfigured()) return [];
  const list: OAuthProviderId[] = ["google"];
  if (import.meta.env.VITE_FIREBASE_ENABLE_GITHUB === "true") {
    list.push("github");
  }
  if (import.meta.env.VITE_FIREBASE_ENABLE_FACEBOOK === "true") {
    list.push("facebook");
  }
  return list;
}

export interface AuthUser {
  uid: string;
  email: string;
  displayName: string;
  provider: AuthProviderMode;
}

const LOCAL_SESSION_KEY = "theorycoach.localAuthSession.v1";

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function defaultDisplayName(email: string): string {
  const prefix = email.split("@")[0]?.trim() || "Musician";
  return prefix.charAt(0).toUpperCase() + prefix.slice(1);
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function fromHex(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function hashPassword(password: string, saltHex: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Secure cryptography is unavailable in this environment.");
  }
  const encoder = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const saltBytes = fromHex(saltHex);
  const saltBuffer = saltBytes.buffer.slice(
    saltBytes.byteOffset,
    saltBytes.byteOffset + saltBytes.byteLength
  ) as ArrayBuffer;
  const bits = await subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: saltBuffer,
      iterations: 100_000,
      hash: "SHA-256",
    },
    keyMaterial,
    256
  );
  return toHex(new Uint8Array(bits));
}

function generateRandomHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  return toHex(bytes);
}

function mapFirebaseUser(u: FirebaseUser): AuthUser {
  const email = u.email ?? "";
  return {
    uid: u.uid,
    email,
    displayName: u.displayName?.trim() || defaultDisplayName(email),
    provider: "firebase",
  };
}

function formatFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? "";
  switch (code) {
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/user-not-found":
    case "auth/wrong-password":
    case "auth/invalid-credential":
      return "Incorrect email or password.";
    case "auth/email-already-in-use":
      return "An account with that email already exists. Try signing in instead.";
    case "auth/weak-password":
      return "Password must be at least 6 characters.";
    case "auth/popup-closed-by-user":
      return "Sign-in popup was closed before completing.";
    case "auth/account-exists-with-different-credential":
      return "An account already exists with this email using a different sign-in method.";
    case "auth/operation-not-allowed":
      return "This sign-in provider is not enabled yet in Firebase Authentication.";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a moment and try again.";
    default:
      return err instanceof Error ? err.message : "Authentication failed.";
  }
}

type AuthListener = (user: AuthUser | null, loading: boolean) => void;

class AuthService {
  private listeners = new Set<AuthListener>();
  private currentUser: AuthUser | null = null;
  private loading = true;
  private initialized = false;

  public getAuthMode(): AuthProviderMode {
    return isFirebaseConfigured() ? "firebase" : "local";
  }

  public getCurrentUser(): AuthUser | null {
    return this.currentUser;
  }

  public init(): void {
    if (this.initialized) return;
    this.initialized = true;

    const fbAuth = getFirebaseAuth();
    if (fbAuth) {
      onAuthStateChanged(fbAuth, (fbUser) => {
        this.currentUser = fbUser ? mapFirebaseUser(fbUser) : null;
        this.loading = false;
        this.notify();
      });
      return;
    }

    // Local fallback mode: restore session from localStorage
    this.currentUser = this.readLocalSession();
    this.loading = false;
    this.notify();
  }

  public subscribe(listener: AuthListener): () => void {
    this.init();
    this.listeners.add(listener);
    listener(this.currentUser, this.loading);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public async signUpWithEmail(
    email: string,
    password: string,
    displayName?: string
  ): Promise<AuthUser> {
    const cleanEmail = normalizeEmail(email);
    if (!cleanEmail || !cleanEmail.includes("@")) {
      throw new Error("Please enter a valid email address.");
    }
    if (password.length < 6) {
      throw new Error("Password must be at least 6 characters.");
    }
    const cleanName = displayName?.trim() || defaultDisplayName(cleanEmail);

    const fbAuth = getFirebaseAuth();
    if (fbAuth) {
      try {
        const cred = await createUserWithEmailAndPassword(fbAuth, cleanEmail, password);
        if (cleanName) {
          await updateProfile(cred.user, { displayName: cleanName });
        }
        const user: AuthUser = {
          uid: cred.user.uid,
          email: cred.user.email ?? cleanEmail,
          displayName: cleanName,
          provider: "firebase",
        };
        this.currentUser = user;
        this.loading = false;
        this.notify();
        return user;
      } catch (err) {
        throw new Error(formatFirebaseAuthError(err));
      }
    }

    // Local account creation (salted PBKDF2-SHA256 in Dexie)
    const existing = await db.localUsers.get(cleanEmail);
    if (existing) {
      throw new Error("An account with that email already exists. Try signing in instead.");
    }
    const saltHex = generateRandomHex(16);
    const passwordHashHex = await hashPassword(password, saltHex);
    const uid = `local-${generateRandomHex(12)}`;

    await db.localUsers.put({
      email: cleanEmail,
      uid,
      displayName: cleanName,
      saltHex,
      passwordHashHex,
      createdAt: Date.now(),
    });

    const user: AuthUser = {
      uid,
      email: cleanEmail,
      displayName: cleanName,
      provider: "local",
    };
    this.writeLocalSession(user);
    this.currentUser = user;
    this.loading = false;
    this.notify();
    return user;
  }

  public async signInWithEmail(email: string, password: string): Promise<AuthUser> {
    const cleanEmail = normalizeEmail(email);
    if (!cleanEmail || !password) {
      throw new Error("Please enter both email and password.");
    }

    const fbAuth = getFirebaseAuth();
    if (fbAuth) {
      try {
        const cred = await signInWithEmailAndPassword(fbAuth, cleanEmail, password);
        const user = mapFirebaseUser(cred.user);
        this.currentUser = user;
        this.loading = false;
        this.notify();
        return user;
      } catch (err) {
        throw new Error(formatFirebaseAuthError(err));
      }
    }

    const record = await db.localUsers.get(cleanEmail);
    if (!record) {
      throw new Error("Incorrect email or password.");
    }
    const candidateHash = await hashPassword(password, record.saltHex);
    if (candidateHash !== record.passwordHashHex) {
      throw new Error("Incorrect email or password.");
    }

    const user: AuthUser = {
      uid: record.uid,
      email: record.email,
      displayName: record.displayName,
      provider: "local",
    };
    this.writeLocalSession(user);
    this.currentUser = user;
    this.loading = false;
    this.notify();
    return user;
  }

  public async signInWithOAuth(providerId: OAuthProviderId): Promise<AuthUser> {
    const fbAuth = getFirebaseAuth();
    if (!fbAuth) {
      throw new Error(
        "Social sign-in requires Firebase credentials in .env.local. Use Email/Password in Local Mode."
      );
    }
    try {
      const provider =
        providerId === "github"
          ? new GithubAuthProvider()
          : providerId === "facebook"
            ? new FacebookAuthProvider()
            : new GoogleAuthProvider();
      const cred = await signInWithPopup(fbAuth, provider);
      const user = mapFirebaseUser(cred.user);
      this.currentUser = user;
      this.loading = false;
      this.notify();
      return user;
    } catch (err) {
      throw new Error(formatFirebaseAuthError(err));
    }
  }

  public async signInWithGoogle(): Promise<AuthUser> {
    return this.signInWithOAuth("google");
  }

  public async signOut(): Promise<void> {
    const fbAuth = getFirebaseAuth();
    if (fbAuth) {
      await firebaseSignOut(fbAuth);
    }
    this.clearLocalSession();
    this.currentUser = null;
    this.loading = false;
    this.notify();
  }

  private readLocalSession(): AuthUser | null {
    if (typeof window === "undefined") return null;
    try {
      const raw = window.localStorage.getItem(LOCAL_SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<AuthUser>;
      if (parsed && parsed.uid && parsed.email) {
        return {
          uid: parsed.uid,
          email: parsed.email,
          displayName: parsed.displayName || defaultDisplayName(parsed.email),
          provider: "local",
        };
      }
    } catch {
      // ignore corrupted session
    }
    return null;
  }

  private writeLocalSession(user: AuthUser): void {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(user));
    } catch {
      // ignore storage quota errors
    }
  }

  private clearLocalSession(): void {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.removeItem(LOCAL_SESSION_KEY);
    } catch {
      // ignore
    }
  }

  private notify(): void {
    for (const fn of this.listeners) {
      try {
        fn(this.currentUser, this.loading);
      } catch {
        // isolate subscriber errors
      }
    }
  }
}

export const authService = new AuthService();
