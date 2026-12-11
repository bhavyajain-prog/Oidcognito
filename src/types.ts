export interface User {
  sub: string;
  name: string;
  email?: string;
  roles: string[];
  claims?: Record<string, unknown>;
}
