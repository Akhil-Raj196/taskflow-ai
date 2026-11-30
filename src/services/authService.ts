export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: "admin" | "manager" | "member";
  avatarUrl: string | null;
}

interface AuthResponse { success: boolean; message?: string; user?: AuthUser }

export class AuthError extends Error {
  readonly status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

async function authRequest(path: string, method = "GET", body?: unknown): Promise<AuthResponse> {
  let response: Response;
  try {
    response = await fetch(`${import.meta.env.VITE_API_URL ?? ""}/api/auth${path}`, {
      method,
      credentials: "include",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new AuthError("Cannot reach the backend. Check that the server is running.", 0);
  }
  const result: AuthResponse | null = await response.json().catch(() => null);
  if (!response.ok || !result?.success) {
    const fallback = [502, 503, 504].includes(response.status)
      ? "Cannot reach the backend. Check that the server is running."
      : "Unable to complete the request.";
    throw new AuthError(result?.message || fallback, response.status);
  }
  return result;
}

function requireUser(response: AuthResponse): AuthUser {
  if (!response.user) throw new AuthError("The server returned an invalid account response.", 0);
  return response.user;
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  try { return requireUser(await authRequest("/me")); }
  catch (error) { if (error instanceof AuthError && error.status === 401) return null; throw error; }
}
export async function logIn(email: string, password: string): Promise<AuthUser> {
  return requireUser(await authRequest("/login", "POST", { email, password }));
}
export async function register(name: string, email: string, password: string): Promise<AuthUser> {
  return requireUser(await authRequest("/register", "POST", { name, email, password }));
}
export async function logOut(): Promise<void> { await authRequest("/logout", "POST"); }
export async function updateProfile(name: string, email: string, avatarUrl: string | null): Promise<AuthUser> {
  return requireUser(await authRequest("/profile", "PATCH", { name, email, avatarUrl }));
}
export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  await authRequest("/password", "POST", { currentPassword, newPassword });
}
export async function resetPassword(token: string, newPassword: string): Promise<void> {
  await authRequest("/reset-password", "POST", { token, newPassword });
}
