import jwt from 'jsonwebtoken';

export interface JWTPayload {
  sub: string;           // user id
  email: string;
  name: string;
  role: string;          // SUPER_ADMIN, STORE_ADMIN, EMPLOYEE, DRIVER, CUSTOMER
  storeId?: string;      // se houver loja associada
  tenantId?: string;     // mesmo que storeId (para clareza)
  iat: number;
  exp: number;
}

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-key-change-in-production';
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'dev-refresh-secret-key-change-in-production';
const JWT_EXPIRATION = process.env.JWT_EXPIRATION || '24h';
const JWT_REFRESH_EXPIRATION = process.env.JWT_REFRESH_EXPIRATION || '7d';

/**
 * Converter string de tempo para segundos
 * "24h" -> 86400
 * "7d" -> 604800
 */
const timeToSeconds = (time: string): number => {
  const match = time.match(/^(\d+)([smhd])$/);
  if (!match) throw new Error(`Invalid time format: ${time}`);

  const [, value, unit] = match;
  const num = parseInt(value, 10);

  switch (unit) {
    case 's':
      return num;
    case 'm':
      return num * 60;
    case 'h':
      return num * 3600;
    case 'd':
      return num * 86400;
    default:
      throw new Error(`Unknown time unit: ${unit}`);
  }
};

/**
 * Gerar JWT
 */
export const generateAccessToken = (payload: Omit<JWTPayload, 'iat' | 'exp'>): string => {
  return jwt.sign(payload, JWT_SECRET, {
    expiresIn: JWT_EXPIRATION,
    algorithm: 'HS256',
  });
};

/**
 * Gerar Refresh Token
 */
export const generateRefreshToken = (userId: string): string => {
  return jwt.sign(
    { sub: userId, type: 'refresh' },
    JWT_REFRESH_SECRET,
    {
      expiresIn: JWT_REFRESH_EXPIRATION,
      algorithm: 'HS256',
    }
  );
};

/**
 * Verificar e decodificar Access Token
 */
export const verifyAccessToken = (token: string): JWTPayload | null => {
  try {
    const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
    return decoded as JWTPayload;
  } catch (error) {
    console.error('Token verification failed:', error);
    return null;
  }
};

/**
 * Verificar e decodificar Refresh Token
 */
export const verifyRefreshToken = (token: string): { sub: string } | null => {
  try {
    const decoded = jwt.verify(token, JWT_REFRESH_SECRET, { algorithms: ['HS256'] }) as any;
    if (decoded.type !== 'refresh') return null;
    return { sub: decoded.sub };
  } catch (error) {
    console.error('Refresh token verification failed:', error);
    return null;
  }
};

/**
 * Decodificar token sem validar assinatura (apenas para debugging)
 */
export const decodeToken = (token: string): any => {
  try {
    return jwt.decode(token);
  } catch (error) {
    return null;
  }
};
