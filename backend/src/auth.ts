import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { type Collection, MongoClient } from 'mongodb';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const JWT_SECRET = process.env.JWT_SECRET || 'koma-dev-secret-change-in-production';
const COOKIE_NAME = 'koma_token';
const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

const FRONTEND_URL = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');
const BACKEND_URL = (process.env.BACKEND_URL || `http://localhost:${process.env.PORT || 3001}`).replace(/\/+$/, '');

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || '';
const GITHUB_CLIENT_ID = process.env.GITHUB_CLIENT_ID || '';
const GITHUB_CLIENT_SECRET = process.env.GITHUB_CLIENT_SECRET || '';

export interface StoredUser {
  id: string;
  username: string;
  email: string;
  passwordHash: string;
  provider?: 'local' | 'google' | 'github';
  favorites?: unknown[];
  readingHistory?: unknown[];
  createdAt: string;
}

export interface PublicUser {
  id: string;
  username: string;
  email: string;
  provider: 'local' | 'google' | 'github';
  favorites: unknown[];
  readingHistory: unknown[];
  createdAt: string;
}

interface JwtPayload {
  sub: string;
  username: string;
  email: string;
}

function toPublicUser(user: StoredUser): PublicUser {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    provider: user.provider ?? 'local',
    favorites: Array.isArray(user.favorites) ? user.favorites : [],
    readingHistory: Array.isArray(user.readingHistory) ? user.readingHistory : [],
    createdAt: user.createdAt,
  };
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

const MONGODB_URI = process.env.MONGODB_URI || '';
const MONGODB_DB = process.env.MONGODB_DB || 'koma';
let mongoClientPromise: Promise<MongoClient> | null = null;

async function getUsersCollection(): Promise<Collection<StoredUser> | null> {
  if (!MONGODB_URI) return null;
  if (!mongoClientPromise) {
    const client = new MongoClient(MONGODB_URI, {
      serverSelectionTimeoutMS: 5000,
    });
    mongoClientPromise = client.connect().catch((err) => {
      console.error('MongoDB connection error:', err);
      mongoClientPromise = null;
      throw err;
    });
  }
  const client = await mongoClientPromise;
  return client.db(MONGODB_DB).collection<StoredUser>('users');
}

// ---- User storage (MongoDB when MONGODB_URI is set, JSON file otherwise) ----
// Every operation touches a single document, so concurrent requests can never
// overwrite or delete other users.

async function readUsersFile(): Promise<StoredUser[]> {
  try {
    const raw = await fs.readFile(USERS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredUser[]) : [];
  } catch {
    return [];
  }
}

async function writeUsersFile(users: StoredUser[]): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(USERS_FILE, JSON.stringify(users, null, 2), 'utf8');
}

async function findUserById(id: string): Promise<StoredUser | null> {
  const col = await getUsersCollection();
  if (col) return col.findOne({ id }, { projection: { _id: 0 } });
  return (await readUsersFile()).find((u) => u.id === id) ?? null;
}

async function findUserByEmail(email: string): Promise<StoredUser | null> {
  const col = await getUsersCollection();
  if (col) return col.findOne({ email }, { projection: { _id: 0 } });
  return (await readUsersFile()).find((u) => u.email === email) ?? null;
}

async function insertUser(user: StoredUser): Promise<void> {
  const col = await getUsersCollection();
  if (col) {
    await col.insertOne({ ...user });
    return;
  }
  const users = await readUsersFile();
  users.push(user);
  await writeUsersFile(users);
}

async function updateUser(id: string, patch: Partial<StoredUser>): Promise<void> {
  const col = await getUsersCollection();
  if (col) {
    await col.updateOne({ id }, { $set: patch });
    return;
  }
  const users = await readUsersFile();
  await writeUsersFile(users.map((u) => (u.id === id ? { ...u, ...patch } : u)));
}

async function removeUser(id: string): Promise<void> {
  const col = await getUsersCollection();
  if (col) {
    await col.deleteOne({ id });
    return;
  }
  const users = await readUsersFile();
  await writeUsersFile(users.filter((u) => u.id !== id));
}

function signToken(user: StoredUser): string {
  const payload: JwtPayload = {
    sub: user.id,
    username: user.username,
    email: user.email,
  };
  return jwt.sign(payload, JWT_SECRET, { expiresIn: TOKEN_TTL_SECONDS });
}

function setAuthCookie(res: Response, token: string): void {
  const isProd = process.env.NODE_ENV === 'production';
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: isProd ? 'none' : 'lax',
    secure: isProd,
    maxAge: TOKEN_TTL_SECONDS * 1000,
    path: '/',
  });
}

function clearAuthCookie(res: Response): void {
  const isProd = process.env.NODE_ENV === 'production';
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    sameSite: isProd ? 'none' : 'lax',
    secure: isProd,
    path: '/',
  });
}

function extractToken(req: Request): string | null {
  // Prefer the explicit Bearer token sent by the frontend; a stale cookie
  // must never override it.
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }

  const cookieToken = req.cookies?.[COOKIE_NAME];
  if (typeof cookieToken === 'string' && cookieToken) return cookieToken;
  return null;
}

/**
 * Returns the user for a valid token, or null when the token is missing,
 * invalid, expired, or belongs to a deleted account (=> 401).
 * Database failures are NOT swallowed: they throw so callers answer 503 and
 * the frontend keeps the session instead of logging the user out.
 */
async function getAuthenticatedUser(req: Request): Promise<StoredUser | null> {
  const token = extractToken(req);
  if (!token) return null;

  let decoded: JwtPayload;
  try {
    decoded = jwt.verify(token, JWT_SECRET) as JwtPayload;
  } catch {
    return null;
  }

  return findUserById(decoded.sub);
}

function sendServiceError(res: Response, label: string, err: unknown): void {
  console.error(`${label}:`, err);
  res.status(503).json({ error: 'Service temporarily unavailable. Please try again.' });
}

async function upsertOAuthUser(
  email: string,
  username: string,
  provider: 'google' | 'github'
): Promise<StoredUser> {
  const normalizedEmail = email.trim().toLowerCase();
  const existing = await findUserByEmail(normalizedEmail);
  if (existing) return existing;

  const created: StoredUser = {
    id: crypto.randomUUID(),
    username: username.trim() || normalizedEmail.split('@')[0],
    email: normalizedEmail,
    passwordHash: '',
    provider,
    favorites: [],
    readingHistory: [],
    createdAt: new Date().toISOString(),
  };
  await insertUser(created);
  return created;
}

export function handleAuthProviders(_req: Request, res: Response): void {
  res.json({
    google: Boolean(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET),
    github: Boolean(GITHUB_CLIENT_ID && GITHUB_CLIENT_SECRET),
  });
}

export function handleGoogleStart(_req: Request, res: Response): void {
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
    res.redirect(`${FRONTEND_URL}/#/auth?oauth_error=google_not_configured`);
    return;
  }

  const params = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: `${BACKEND_URL}/api/auth/google/callback`,
    response_type: 'code',
    scope: 'openid email profile',
    prompt: 'select_account',
  });
  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
}

export async function handleGoogleCallback(req: Request, res: Response): Promise<void> {
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  if (!code || !GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
    res.redirect(`${FRONTEND_URL}/#/auth?oauth_error=google`);
    return;
  }

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        redirect_uri: `${BACKEND_URL}/api/auth/google/callback`,
        grant_type: 'authorization_code',
      }),
    });
    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      res.redirect(`${FRONTEND_URL}/#/auth?oauth_error=google`);
      return;
    }

    const profileRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    const profile = (await profileRes.json()) as { email?: string; name?: string };
    if (!profile.email) {
      res.redirect(`${FRONTEND_URL}/#/auth?oauth_error=google`);
      return;
    }

    const user = await upsertOAuthUser(profile.email, profile.name || 'Reader', 'google');
    const token = signToken(user);
    setAuthCookie(res, token);
    res.redirect(`${FRONTEND_URL}/#/auth?token=${encodeURIComponent(token)}`);
  } catch (err) {
    console.error('Google OAuth callback error:', err);
    res.redirect(`${FRONTEND_URL}/#/auth?oauth_error=google`);
  }
}

export function handleGitHubStart(_req: Request, res: Response): void {
  if (!GITHUB_CLIENT_ID || !GITHUB_CLIENT_SECRET) {
    res.redirect(`${FRONTEND_URL}/#/auth?oauth_error=github_not_configured`);
    return;
  }

  const params = new URLSearchParams({
    client_id: GITHUB_CLIENT_ID,
    redirect_uri: `${BACKEND_URL}/api/auth/github/callback`,
    scope: 'read:user user:email',
  });
  res.redirect(`https://github.com/login/oauth/authorize?${params.toString()}`);
}

export async function handleGitHubCallback(req: Request, res: Response): Promise<void> {
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  if (!code || !GITHUB_CLIENT_ID || !GITHUB_CLIENT_SECRET) {
    res.redirect(`${FRONTEND_URL}/#/auth?oauth_error=github`);
    return;
  }

  try {
    const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        client_id: GITHUB_CLIENT_ID,
        client_secret: GITHUB_CLIENT_SECRET,
        code,
        redirect_uri: `${BACKEND_URL}/api/auth/github/callback`,
      }),
    });
    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      res.redirect(`${FRONTEND_URL}/#/auth?oauth_error=github`);
      return;
    }

    const ghHeaders = {
      Authorization: `Bearer ${tokenJson.access_token}`,
      'User-Agent': 'KomaMangaReader/1.0',
      Accept: 'application/json',
    };

    const [userRes, emailsRes] = await Promise.all([
      fetch('https://api.github.com/user', { headers: ghHeaders }),
      fetch('https://api.github.com/user/emails', { headers: ghHeaders }),
    ]);

    const ghUser = (await userRes.json()) as { login?: string; name?: string; email?: string | null };
    const ghEmails = (await emailsRes.json()) as Array<{
      email: string;
      primary: boolean;
      verified: boolean;
    }>;

    const primaryEmail =
      ghUser.email ||
      ghEmails.find((e) => e.primary && e.verified)?.email ||
      ghEmails[0]?.email;

    if (!primaryEmail) {
      res.redirect(`${FRONTEND_URL}/#/auth?oauth_error=github`);
      return;
    }

    const user = await upsertOAuthUser(
      primaryEmail,
      ghUser.name || ghUser.login || 'Reader',
      'github'
    );
    const token = signToken(user);
    setAuthCookie(res, token);
    res.redirect(`${FRONTEND_URL}/#/auth?token=${encodeURIComponent(token)}`);
  } catch {
    res.redirect(`${FRONTEND_URL}/#/auth?oauth_error=github`);
  }
}

export async function handleRegister(req: Request, res: Response): Promise<void> {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (username.length < 2 || username.length > 40) {
    res.status(400).json({ error: 'Username must be between 2 and 40 characters.' });
    return;
  }
  if (!email.includes('@') || email.length > 120) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
    return;
  }

  try {
    if (await findUserByEmail(email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const newUser: StoredUser = {
      id: crypto.randomUUID(),
      username,
      email,
      passwordHash: hashPassword(password),
      provider: 'local',
      favorites: [],
      readingHistory: [],
      createdAt: new Date().toISOString(),
    };

    await insertUser(newUser);

    const token = signToken(newUser);
    setAuthCookie(res, token);
    res.status(201).json({ user: toPublicUser(newUser), token });
  } catch (err) {
    sendServiceError(res, 'Register error', err);
  }
}

export async function handleLogin(req: Request, res: Response): Promise<void> {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !password || email.length > 120 || password.length > 128) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  try {
    const user = await findUserByEmail(email);
    if (!user || !user.passwordHash) {
      res.status(401).json({
        error:
          user && user.provider && user.provider !== 'local'
            ? `This account uses ${user.provider === 'google' ? 'Google' : 'GitHub'} sign-in.`
            : 'Invalid email or password.',
      });
      return;
    }
    if (!verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const token = signToken(user);
    setAuthCookie(res, token);
    res.json({ user: toPublicUser(user), token });
  } catch (err) {
    sendServiceError(res, 'Login error', err);
  }
}

export function handleLogout(_req: Request, res: Response): void {
  clearAuthCookie(res);
  res.json({ ok: true });
}

export async function handleMe(req: Request, res: Response): Promise<void> {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }
    res.json({ user: toPublicUser(user) });
  } catch (err) {
    sendServiceError(res, 'Session check error', err);
  }
}

function sanitizeFavorites(raw: unknown[]): Record<string, unknown>[] {
  const result: Record<string, unknown>[] = [];
  for (const item of raw) {
    if (result.length >= 300) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.id !== 'string' || !obj.id.trim() || obj.id.length > 100) continue;

    const clean: Record<string, unknown> = {
      id: obj.id.trim(),
    };
    if (typeof obj.title === 'string') clean.title = obj.title.slice(0, 200);
    if (typeof obj.description === 'string') clean.description = obj.description.slice(0, 2000);
    if (typeof obj.status === 'string') clean.status = obj.status.slice(0, 40);
    if (typeof obj.year === 'number' && Number.isFinite(obj.year)) clean.year = obj.year;
    else if (obj.year === null) clean.year = null;
    if (typeof obj.originalLanguage === 'string') {
      clean.originalLanguage = obj.originalLanguage.slice(0, 20);
    }
    if (typeof obj.coverUrl === 'string') clean.coverUrl = obj.coverUrl.slice(0, 500);
    else if (obj.coverUrl === null) clean.coverUrl = null;
    if (Array.isArray(obj.tags)) {
      clean.tags = obj.tags
        .filter((t): t is string => typeof t === 'string')
        .slice(0, 15)
        .map((t) => t.slice(0, 40));
    }
    result.push(clean);
  }
  return result;
}

export async function handleUpdateFavorites(req: Request, res: Response): Promise<void> {
  if (!Array.isArray(req.body?.favorites)) {
    res.status(400).json({ error: 'favorites array is required.' });
    return;
  }

  const incoming = sanitizeFavorites(req.body.favorites);

  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }
    await updateUser(user.id, { favorites: incoming });
    res.json({ favorites: incoming });
  } catch (err) {
    sendServiceError(res, 'Update favorites error', err);
  }
}

function repairMangaPillEntry(
  lastChapterId: string,
  title: string,
  lastChapterNumber: string | null,
  readChapters: string[]
): { title: string; lastChapterNumber: string | null; readChapters: string[] } {
  if (!lastChapterId.startsWith('mp:')) {
    return { title, lastChapterNumber, readChapters };
  }
  let decoded = '';
  try {
    decoded = decodeURIComponent(lastChapterId.slice(3));
  } catch {
    decoded = lastChapterId.slice(3);
  }
  const match = decoded.match(/chapter[\s_-]+(\d+(?:\.\d+)?)/i);
  if (!match) {
    return { title, lastChapterNumber, readChapters };
  }
  const realCh = match[1];
  const cleanedTitle = title.replace(/\s+chapter\s+[\d.]+.*$/i, '').trim() || title;
  const bogusNum = lastChapterNumber && lastChapterNumber !== realCh ? lastChapterNumber : null;
  const fixedReadChapters = readChapters.filter((ch) => !bogusNum || ch !== `ch:${bogusNum}`);
  if (!fixedReadChapters.includes(`ch:${realCh}`) && fixedReadChapters.length < 500) {
    fixedReadChapters.push(`ch:${realCh}`);
  }
  return {
    title: cleanedTitle,
    lastChapterNumber: realCh,
    readChapters: fixedReadChapters,
  };
}

function sanitizeReadingHistory(raw: unknown[]): Record<string, unknown>[] {
  const seen = new Set<string>();
  const result: Record<string, unknown>[] = [];

  for (const item of raw) {
    if (result.length >= 200) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;

    const mangaId = typeof obj.mangaId === 'string' ? obj.mangaId.trim() : '';
    const lastChapterId = typeof obj.lastChapterId === 'string' ? obj.lastChapterId.trim() : '';
    if (!mangaId || mangaId.length > 100 || !lastChapterId || lastChapterId.length > 300) {
      continue;
    }
    if (seen.has(mangaId)) continue;
    seen.add(mangaId);

    const readSet = new Set<string>();
    const readChapters: string[] = [];
    if (Array.isArray(obj.readChapters)) {
      for (const ch of obj.readChapters) {
        if (readChapters.length >= 500) break;
        if (typeof ch !== 'string') continue;
        const cleanCh = ch.trim().slice(0, 60);
        if (!cleanCh || readSet.has(cleanCh)) continue;
        readSet.add(cleanCh);
        readChapters.push(cleanCh);
      }
    }

    const totalRaw = typeof obj.totalChapters === 'number' ? obj.totalChapters : 0;
    const totalChapters =
      Number.isFinite(totalRaw) && totalRaw >= 0
        ? Math.min(Math.floor(totalRaw), 100000)
        : 0;

    let updatedAt = new Date().toISOString();
    if (typeof obj.updatedAt === 'string' && obj.updatedAt.length <= 40) {
      const parsed = Date.parse(obj.updatedAt);
      if (!Number.isNaN(parsed)) {
        updatedAt = new Date(parsed).toISOString();
      }
    }

    const rawTitle =
      typeof obj.title === 'string' && obj.title.trim()
        ? obj.title.trim().slice(0, 200)
        : 'Untitled';
    const rawLastChapterNumber =
      typeof obj.lastChapterNumber === 'string' && obj.lastChapterNumber.trim()
        ? obj.lastChapterNumber.trim().slice(0, 40)
        : null;
    const repaired = repairMangaPillEntry(
      lastChapterId,
      rawTitle,
      rawLastChapterNumber,
      readChapters
    );

    result.push({
      mangaId,
      title: repaired.title.slice(0, 200),
      coverUrl:
        typeof obj.coverUrl === 'string'
          ? obj.coverUrl.slice(0, 500)
          : null,
      mangaStatus:
        typeof obj.mangaStatus === 'string' && obj.mangaStatus.trim()
          ? obj.mangaStatus.trim().slice(0, 40)
          : 'unknown',
      lastChapterId,
      lastChapterNumber: repaired.lastChapterNumber,
      lastChapterTitle:
        typeof obj.lastChapterTitle === 'string' && obj.lastChapterTitle.trim()
          ? obj.lastChapterTitle.trim().slice(0, 200)
          : null,
      lastLang:
        typeof obj.lastLang === 'string' && obj.lastLang.trim()
          ? obj.lastLang.trim().slice(0, 20)
          : 'en',
      readChapters: repaired.readChapters,
      totalChapters,
      completed: Boolean(obj.completed),
      updatedAt,
    });
  }

  result.sort((a, b) =>
    String(b.updatedAt).localeCompare(String(a.updatedAt))
  );
  return result;
}

export async function handleUpdateHistory(req: Request, res: Response): Promise<void> {
  if (!Array.isArray(req.body?.readingHistory)) {
    res.status(400).json({ error: 'readingHistory array is required.' });
    return;
  }

  const incoming = sanitizeReadingHistory(req.body.readingHistory);

  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }
    await updateUser(user.id, { readingHistory: incoming });
    res.json({ readingHistory: incoming });
  } catch (err) {
    sendServiceError(res, 'Update reading history error', err);
  }
}

export async function handleDeleteAccount(req: Request, res: Response): Promise<void> {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }
    await removeUser(user.id);
    clearAuthCookie(res);
    res.json({ ok: true });
  } catch (err) {
    sendServiceError(res, 'Delete account error', err);
  }
}
