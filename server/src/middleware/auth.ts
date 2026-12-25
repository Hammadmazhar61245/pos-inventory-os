import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { getDb } from '../db/database.js';

const JWT_SECRET = process.env.JWT_SECRET || 'pos-inventory-os-local-secret-change-in-prod';
export const AUTH_COOKIE = 'pos_session';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  roleId: string;
  roleName: string;
  status: string;
  avatar: string;
  permissions: Record<string, any>;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function signToken(userId: string): string {
  return jwt.sign({ sub: userId }, JWT_SECRET, { expiresIn: '7d' });
}

export function loadUserById(userId: string): AuthUser | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.role_id, u.status, u.avatar,
              r.name as role_name, r.permissions_json
       FROM users u
       JOIN roles r ON r.id = u.role_id
       WHERE u.id = ?`
    )
    .get(userId) as any;

  if (!row) return null;
  let permissions: Record<string, any> = {};
  try {
    permissions = JSON.parse(row.permissions_json || '{}');
  } catch {
    permissions = {};
  }
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    roleId: row.role_id,
    roleName: row.role_name,
    status: row.status,
    avatar: row.avatar || '',
    permissions,
  };
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token =
    req.cookies?.[AUTH_COOKIE] ||
    (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);

  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET) as { sub: string };
    const user = loadUserById(payload.sub);
    if (!user || user.status !== 'Active') {
      res.status(401).json({ error: 'Session invalid or user inactive' });
      return;
    }
    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired session' });
  }
}

export function hasPermission(user: AuthUser | undefined, moduleKey: string, actionKey?: string): boolean {
  if (!user) return false;
  if (user.roleId === 'role-admin' || user.roleName.toLowerCase() === 'admin' || user.permissions.all) {
    return true;
  }
  const mod = user.permissions?.[moduleKey];
  if (!mod) return false;
  if (!actionKey) return Boolean(mod.view ?? true);
  return Boolean(mod[actionKey]);
}

export function requirePermission(moduleKey: string, actionKey?: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!hasPermission(req.user, moduleKey, actionKey)) {
      res.status(403).json({ error: `Permission denied: ${moduleKey}${actionKey ? '.' + actionKey : ''}` });
      return;
    }
    next();
  };
}
