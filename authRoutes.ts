import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { hashPassword, comparePassword, validatePasswordStrength } from './password';
import { generateAccessToken, generateRefreshToken, verifyRefreshToken } from './jwt';
import { authMiddleware } from './authMiddleware';
import { z } from 'zod';

const router = Router();
const prisma = new PrismaClient();

// ============================================================================
// SCHEMAS DE VALIDAÇÃO
// ============================================================================

const RegisterSchema = z.object({
  email: z.string().email('Email inválido'),
  password: z.string().min(8, 'Senha deve ter no mínimo 8 caracteres'),
  name: z.string().min(3, 'Nome deve ter no mínimo 3 caracteres'),
  phone: z.string().optional(),
  role: z.enum(['CUSTOMER', 'STORE_ADMIN']).default('CUSTOMER'),
});

const LoginSchema = z.object({
  email: z.string().email('Email inválido'),
  password: z.string().min(1, 'Senha é obrigatória'),
});

const RefreshSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token é obrigatório'),
});

// ============================================================================
// REGISTRO
// ============================================================================

/**
 * POST /auth/register
 * Registrar novo usuário
 */
router.post('/register', async (req: Request, res: Response) => {
  try {
    const body = RegisterSchema.parse(req.body);

    // Validar força da senha
    const passwordValidation = validatePasswordStrength(body.password);
    if (!passwordValidation.valid) {
      res.status(400).json({
        error: 'Password too weak',
        errors: passwordValidation.errors,
      });
      return;
    }

    // Verificar se email já existe
    const existingUser = await prisma.user.findUnique({
      where: { email: body.email },
    });

    if (existingUser) {
      res.status(409).json({
        error: 'Conflict',
        message: 'Email já registrado',
      });
      return;
    }

    // Hash senha
    const hashedPassword = await hashPassword(body.password);

    // Criar usuário
    const user = await prisma.user.create({
      data: {
        email: body.email,
        password: hashedPassword,
        name: body.name,
        phone: body.phone,
        role: body.role,
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
      },
    });

    // Gerar tokens
    const accessToken = generateAccessToken({
      sub: user.id,
      email: user.email,
      name: user.name || '',
      role: user.role,
    });

    const refreshToken = generateRefreshToken(user.id);

    // Responder
    res.status(201).json({
      message: 'Usuário registrado com sucesso',
      user,
      accessToken,
      refreshToken,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        error: 'Validation error',
        details: error.errors,
      });
      return;
    }

    console.error('Register error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao registrar usuário',
    });
  }
});

// ============================================================================
// LOGIN
// ============================================================================

/**
 * POST /auth/login
 * Login do usuário
 */
router.post('/login', async (req: Request, res: Response) => {
  try {
    const body = LoginSchema.parse(req.body);

    // Buscar usuário
    const user = await prisma.user.findUnique({
      where: { email: body.email },
      select: {
        id: true,
        email: true,
        name: true,
        password: true,
        role: true,
        storeId: true,
      },
    });

    if (!user) {
      res.status(401).json({
        error: 'Unauthorized',
        message: 'Email ou senha incorretos',
      });
      return;
    }

    // Comparar senhas
    const passwordMatch = await comparePassword(body.password, user.password);

    if (!passwordMatch) {
      res.status(401).json({
        error: 'Unauthorized',
        message: 'Email ou senha incorretos',
      });
      return;
    }

    // Gerar tokens
    const accessToken = generateAccessToken({
      sub: user.id,
      email: user.email,
      name: user.name || '',
      role: user.role,
      storeId: user.storeId || undefined,
    });

    const refreshToken = generateRefreshToken(user.id);

    // Responder
    res.json({
      message: 'Login realizado com sucesso',
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        storeId: user.storeId,
      },
      accessToken,
      refreshToken,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        error: 'Validation error',
        details: error.errors,
      });
      return;
    }

    console.error('Login error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao fazer login',
    });
  }
});

// ============================================================================
// REFRESH TOKEN
// ============================================================================

/**
 * POST /auth/refresh
 * Renovar access token usando refresh token
 */
router.post('/refresh', async (req: Request, res: Response) => {
  try {
    const body = RefreshSchema.parse(req.body);

    // Verificar refresh token
    const payload = verifyRefreshToken(body.refreshToken);

    if (!payload) {
      res.status(401).json({
        error: 'Unauthorized',
        message: 'Refresh token inválido ou expirado',
      });
      return;
    }

    // Buscar usuário
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        storeId: true,
      },
    });

    if (!user) {
      res.status(401).json({
        error: 'Unauthorized',
        message: 'Usuário não encontrado',
      });
      return;
    }

    // Gerar novo access token
    const accessToken = generateAccessToken({
      sub: user.id,
      email: user.email,
      name: user.name || '',
      role: user.role,
      storeId: user.storeId || undefined,
    });

    res.json({
      message: 'Token renovado com sucesso',
      accessToken,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        error: 'Validation error',
        details: error.errors,
      });
      return;
    }

    console.error('Refresh error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao renovar token',
    });
  }
});

// ============================================================================
// PERFIL
// ============================================================================

/**
 * GET /auth/me
 * Obter dados do usuário autenticado
 */
router.get('/me', authMiddleware, async (req: Request, res: Response) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.sub },
      select: {
        id: true,
        email: true,
        name: true,
        phone: true,
        role: true,
        storeId: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!user) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Usuário não encontrado',
      });
      return;
    }

    res.json(user);
  } catch (error) {
    console.error('Get profile error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao buscar perfil',
    });
  }
});

/**
 * PUT /auth/me
 * Atualizar perfil do usuário autenticado
 */
router.put('/me', authMiddleware, async (req: Request, res: Response) => {
  try {
    const UpdateSchema = z.object({
      name: z.string().optional(),
      phone: z.string().optional(),
      password: z.string().optional(),
    });

    const body = UpdateSchema.parse(req.body);

    const updateData: any = {};

    if (body.name) updateData.name = body.name;
    if (body.phone) updateData.phone = body.phone;

    if (body.password) {
      // Validar força da senha
      const validation = validatePasswordStrength(body.password);
      if (!validation.valid) {
        res.status(400).json({
          error: 'Password too weak',
          errors: validation.errors,
        });
        return;
      }

      updateData.password = await hashPassword(body.password);
    }

    const user = await prisma.user.update({
      where: { id: req.user!.sub },
      data: updateData,
      select: {
        id: true,
        email: true,
        name: true,
        phone: true,
        role: true,
        storeId: true,
      },
    });

    res.json({
      message: 'Perfil atualizado com sucesso',
      user,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        error: 'Validation error',
        details: error.errors,
      });
      return;
    }

    console.error('Update profile error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Erro ao atualizar perfil',
    });
  }
});

// ============================================================================
// LOGOUT (Stateless - apenas informativo)
// ============================================================================

/**
 * POST /auth/logout
 * Logout (stateless - cliente deve descartar token)
 */
router.post('/logout', authMiddleware, (req: Request, res: Response) => {
  res.json({
    message: 'Logout realizado com sucesso. Descarte o token localmente.',
  });
});

export default router;
