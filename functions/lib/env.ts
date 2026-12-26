export interface Env {
  GITHUB_TOKEN?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  SESSION_SECRET?: string;
  ADMIN_GITHUB_USERS?: string;
  PROJECTS_JSON?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  TURNSTILE_HOSTNAMES?: string;
  DEMO_MODE?: string;
  SITE_TITLE?: string;
}

export function isDemoMode(env: Env): boolean {
  return env.DEMO_MODE === 'true' && !env.GITHUB_TOKEN;
}

export function isOAuthEnabled(env: Env): boolean {
  return Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET && env.SESSION_SECRET);
}

export function getAdminSet(env: Env): Set<string> {
  if (!env.ADMIN_GITHUB_USERS) return new Set();
  return new Set(
    env.ADMIN_GITHUB_USERS.split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
}

export function isAdminUser(env: Env, login?: string | null): boolean {
  if (!login) return false;
  return getAdminSet(env).has(login.toLowerCase());
}
