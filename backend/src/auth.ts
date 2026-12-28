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
  createdAt: string;
}

export interface PublicUser {
  id: string;
  username: string;
  email: string;
  provider: 'local' | 'google' | 'github';
  favorites: unknown[];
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

async function readUsers(): Promise<StoredUser[]> {
  const col = await getUsersCollection();
  if (col) {
    return col.find({}, { projection: { _id: 0 } }).toArray();
  }
  try {
    const raw = await fs.readFile(USERS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredUser[]) : [];
  } catch {
    return [];
  }
}

async function writeUsers(users: StoredUser[]): Promise<void> {
  const col = await getUsersCollection();
  if (col) {
    const ids = users.map((u) => u.id);
    if (ids.length === 0) {
      await col.deleteMany({});
    } else {
      await col.deleteMany({ id: { $nin: ids } });
      await Promise.all(
        users.map((u) =>
          col.updateOne({ id: u.id }, { $set: u }, { upsert: true })
        )
      );
    }
    return;
  }
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(USERS_FILE, JSON.stringify(users, null, 2), 'utf8');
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
  const cookieToken = req.cookies?.[COOKIE_NAME];
  if (typeof cookieToken === 'string' && cookieToken) return cookieToken;

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

async function getAuthenticatedUser(req: Request): Promise<StoredUser | null> {
  const token = extractToken(req);
  if (!token) return null;

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as JwtPayload;
    const users = await readUsers();
    return users.find((u) => u.id === decoded.sub) ?? null;
  } catch {
    return null;
  }
}

async function upsertOAuthUser(
  email: string,
  username: string,
  provider: 'google' | 'github'
): Promise<StoredUser> {
  const normalizedEmail = email.trim().toLowerCase();
  const users = await readUsers();
  const existing = users.find((u) => u.email === normalizedEmail);
  if (existing) return existing;

  const created: StoredUser = {
    id: crypto.randomUUID(),
    username: username.trim() || normalizedEmail.split('@')[0],
    email: normalizedEmail,
    passwordHash: '',
    provider,
    createdAt: new Date().toISOString(),
  };
  users.push(created);
  await writeUsers(users);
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

  if (username.length < 2) {
    res.status(400).json({ error: 'Username must be at least 2 characters.' });
    return;
  }
  if (!email.includes('@')) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  try {
    const users = await readUsers();
    if (users.some((u) => u.email === email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const newUser: StoredUser = {
      id: crypto.randomUUID(),
      username,
      email,
      passwordHash: hashPassword(password),
      provider: 'local',
      createdAt: new Date().toISOString(),
    };

    users.push(newUser);
    await writeUsers(users);

    const token = signToken(newUser);
    setAuthCookie(res, token);
    res.status(201).json({ user: toPublicUser(newUser), token });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: (err as Error).message || 'Registration error.' });
  }
}

export async function handleLogin(req: Request, res: Response): Promise<void> {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  try {
    const users = await readUsers();
    const user = users.find((u) => u.email === email);
    if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const token = signToken(user);
    setAuthCookie(res, token);
    res.json({ user: toPublicUser(user), token });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: (err as Error).message || 'Authentication error.' });
  }
}

export function handleLogout(_req: Request, res: Response): void {
  clearAuthCookie(res);
  res.json({ ok: true });
}

export async function handleMe(req: Request, res: Response): Promise<void> {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({ error: 'Not authenticated' });
    return;
  }
  res.json({ user: toPublicUser(user) });
}

export async function handleUpdateFavorites(req: Request, res: Response): Promise<void> {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({ error: 'Not authenticated' });
    return;
  }

  const incoming = Array.isArray(req.body?.favorites) ? req.body.favorites.slice(0, 500) : null;
  if (!incoming) {
    res.status(400).json({ error: 'favorites array is required.' });
    return;
  }

  const users = await readUsers();
  const nextUsers = users.map((u) =>
    u.id === user.id ? { ...u, favorites: incoming } : u
  );
  await writeUsers(nextUsers);
  res.json({ favorites: incoming });
}

export async function handleDeleteAccount(req: Request, res: Response): Promise<void> {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({ error: 'Not authenticated' });
    return;
  }

  const users = await readUsers();
  const remaining = users.filter((u) => u.id !== user.id);
  await writeUsers(remaining);

  clearAuthCookie(res);
  res.json({ ok: true });
}
