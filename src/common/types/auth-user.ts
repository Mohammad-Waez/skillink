import { Role } from '../../generated/prisma/client.js';

export interface JwtPayload {
  sub: number;
  role: Role;
  jti?: string;
}

export interface AuthUser {
  id: number;
  role: Role;
  refreshToken?: string;
}