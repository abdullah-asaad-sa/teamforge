import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import * as argon2 from 'argon2';
import * as crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { PrismaService } from '../../common/prisma/prisma.module';
import { EmailService } from '../../common/email/email.module';
import { accessTokenSecret } from '../../common/config/environment';

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function emailVerificationRequired(): boolean {
  return process.env.REQUIRE_EMAIL_VERIFICATION === 'true';
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly emailService: EmailService,
  ) {}

  private async issueTokens(user: { id: string; email: string; displayName: string }, sessionId: string) {
    const accessToken = await this.jwtService.signAsync(
      { sub: user.id, email: user.email, displayName: user.displayName, sid: sessionId },
      {
        secret: accessTokenSecret(),
        expiresIn: process.env.JWT_ACCESS_TTL || '15m',
      },
    );
    return accessToken;
  }

  async register(dto: { email: string; password: string; displayName: string; locale?: string }) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException({ code: 'EMAIL_EXISTS', message: 'An account with this email already exists' });
    }

    const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });
    const rawVerifyToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = sha256(rawVerifyToken);

    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email,
          passwordHash,
          displayName: dto.displayName.trim(),
          profile: { create: { locale: dto.locale || 'en' } },
          notificationPreferences: { create: {} },
        },
        include: { profile: true },
      });

      await tx.emailVerificationToken.create({
        data: {
          userId: created.id,
          tokenHash,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
      });
      return created;
    }).catch((err: unknown) => {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException({ code: 'EMAIL_EXISTS', message: 'An account with this email already exists' });
      }
      throw err;
    });

    await this.sendVerificationEmail(user.email, rawVerifyToken);

    return {
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        emailVerified: user.emailVerified,
        profile: user.profile,
      },
      message: 'Registration successful. Please verify your email.',
    };
  }

  private async sendVerificationEmail(email: string, token: string) {
    const url = new URL('/verify-email', process.env.APP_URL || 'http://localhost:5173');
    url.searchParams.set('token', token);
    await this.emailService.send({
      to: email,
      subject: 'Verify your TeamForge email',
      html: `<p>Welcome to TeamForge. <a href="${url.href}">Verify your email</a></p>`,
      text: `Verify your TeamForge email: ${url.href}`,
      token,
    }).catch(() => this.logger.warn('Verification email delivery failed'));
  }

  async resendVerification(email: string) {
    const user = await this.prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
    if (user && user.status === 'ACTIVE' && !user.emailVerified) {
      const token = crypto.randomBytes(32).toString('hex');
      await this.prisma.emailVerificationToken.create({
        data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 86400000) },
      });
      await this.sendVerificationEmail(user.email, token);
    }
    return { message: 'If this account needs verification, a new link has been sent.' };
  }

  async verifyEmail(token: string) {
    const tokenHash = sha256(token);
    const record = await this.prisma.emailVerificationToken.findUnique({ where: { tokenHash } });
    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw new BadRequestException({ code: 'INVALID_VERIFICATION_TOKEN', message: 'Verification token is invalid or expired' });
    }

    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const used = await tx.emailVerificationToken.updateMany({
        where: { id: record.id, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (!used.count) throw new BadRequestException('Verification token is invalid or expired');
      await tx.user.update({
        where: { id: record.userId },
        data: { emailVerified: true },
      });
    });

    return { verified: true };
  }

  async login(dto: { email: string; password: string }, meta: { userAgent?: string; ipAddress?: string }) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { profile: true },
    });

    if (!user || user.status !== 'ACTIVE') {
      throw new UnauthorizedException({ code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' });
    }

    const valid = await argon2.verify(user.passwordHash, dto.password);
    if (!valid) {
      throw new UnauthorizedException({ code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' });
    }
    if (emailVerificationRequired() && !user.emailVerified) {
      throw new UnauthorizedException({ code: 'EMAIL_NOT_VERIFIED', message: 'Verify your email before signing in' });
    }

    const refreshToken = crypto.randomBytes(48).toString('hex');
    const refreshDays = Number(process.env.REFRESH_TOKEN_TTL_DAYS || 30);
    const familyId = uuidv4();

    const session = await this.prisma.userSession.create({
      data: {
        userId: user.id,
        familyId,
        refreshTokenHash: sha256(refreshToken),
        userAgent: meta.userAgent,
        ipAddress: meta.ipAddress,
        expiresAt: new Date(Date.now() + refreshDays * 24 * 60 * 60 * 1000),
      },
    });

    const accessToken = await this.issueTokens(user, session.id);

    return {
      accessToken,
      refreshToken,
      sessionId: session.id,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        emailVerified: user.emailVerified,
        profile: user.profile,
      },
    };
  }

  async refresh(refreshToken: string, meta: { userAgent?: string; ipAddress?: string }) {
    if (!refreshToken) {
      throw new UnauthorizedException({ code: 'REFRESH_TOKEN_MISSING', message: 'Refresh token is required' });
    }
    const tokenHash = sha256(refreshToken);
    const session = await this.prisma.userSession.findUnique({
      where: { refreshTokenHash: tokenHash },
      include: { user: { include: { profile: true } } },
    });

    if (!session) {
      throw new UnauthorizedException({ code: 'INVALID_REFRESH_TOKEN', message: 'Invalid refresh token' });
    }

    // Reuse detection: if an already-rotated/revoked token is presented, revoke the entire token family!
    if (session.revokedAt || session.replacedById) {
      await this.prisma.userSession.updateMany({
        where: { familyId: session.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException({
        code: 'REFRESH_TOKEN_REUSE_DETECTED',
        message: 'Refresh token reuse detected. All sessions in this family have been revoked.',
      });
    }

    if (session.expiresAt < new Date() || session.user.status !== 'ACTIVE' || (emailVerificationRequired() && !session.user.emailVerified)) {
      throw new UnauthorizedException({ code: 'SESSION_EXPIRED', message: 'Session expired' });
    }

    const newRefreshToken = crypto.randomBytes(48).toString('hex');
    const refreshDays = Number(process.env.REFRESH_TOKEN_TTL_DAYS || 30);

    const newSession = await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const claimed = await tx.userSession.updateMany({
        where: { id: session.id, revokedAt: null, replacedById: null, expiresAt: { gt: now } },
        data: { revokedAt: now },
      });
      if (!claimed.count) {
        throw new UnauthorizedException({ code: 'REFRESH_ALREADY_ROTATED', message: 'Session has already been refreshed or revoked' });
      }
      const created = await tx.userSession.create({
        data: {
          userId: session.userId,
          familyId: session.familyId,
          refreshTokenHash: sha256(newRefreshToken),
          userAgent: meta.userAgent,
          ipAddress: meta.ipAddress,
          expiresAt: new Date(Date.now() + refreshDays * 24 * 60 * 60 * 1000),
        },
      });
      await tx.userSession.update({
        where: { id: session.id },
        data: { replacedById: created.id },
      });
      return created;
    });

    const accessToken = await this.issueTokens(session.user, newSession.id);
    return {
      accessToken,
      refreshToken: newRefreshToken,
      sessionId: newSession.id,
      user: {
        id: session.user.id,
        email: session.user.email,
        displayName: session.user.displayName,
        emailVerified: session.user.emailVerified,
        profile: session.user.profile,
      },
    };
  }

  async logout(sessionId: string) {
    await this.prisma.userSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { loggedOut: true };
  }

  async forgotPassword(emailInput: string) {
    const email = emailInput.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });
    // Account enumeration protection: always return identical response
    if (user && user.status === 'ACTIVE') {
      const rawToken = crypto.randomBytes(32).toString('hex');
      await this.prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: sha256(rawToken),
          expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        },
      });
      const appUrl = process.env.APP_URL || 'http://localhost:5173';
      await this.emailService.send({
        to: user.email,
        subject: 'Reset your TeamForge password',
        html: `<p>Reset your password: <a href="${appUrl}/reset-password?token=${rawToken}">Reset Password</a></p>`,
        text: `Reset your password: ${appUrl}/reset-password?token=${rawToken}`,
        token: rawToken,
      }).catch(() => this.logger.warn('Password reset email delivery failed'));
    }
    return { message: 'If an account with that email exists, a password reset link has been sent.' };
  }

  async resetPassword(token: string, newPassword: string) {
    const record = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash: sha256(token) },
    });
    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw new BadRequestException({ code: 'INVALID_RESET_TOKEN', message: 'Password reset token is invalid or expired' });
    }
    const passwordHash = await argon2.hash(newPassword, { type: argon2.argon2id });
    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const used = await tx.passwordResetToken.updateMany({
        where: { id: record.id, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now },
      });
      if (!used.count) throw new BadRequestException('Password reset token is invalid or expired');
      await tx.user.update({ where: { id: record.userId }, data: { passwordHash } });
      await tx.userSession.updateMany({ where: { userId: record.userId, revokedAt: null }, data: { revokedAt: now } });
    });
    return { reset: true };
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string, currentSessionId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException();
    const ok = await argon2.verify(user.passwordHash, currentPassword);
    if (!ok) {
      throw new BadRequestException({ code: 'INVALID_CURRENT_PASSWORD', message: 'Current password is incorrect' });
    }
    const passwordHash = await argon2.hash(newPassword, { type: argon2.argon2id });
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
      this.prisma.userSession.updateMany({
        where: { userId, id: { not: currentSessionId }, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    return { changed: true };
  }

  async listSessions(userId: string) {
    return this.prisma.userSession.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, userAgent: true, ipAddress: true, createdAt: true, lastUsedAt: true, expiresAt: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async authenticateAccessToken(token: string) {
    let payload: { sub: string; email: string; displayName: string; sid: string; exp: number };
    try {
      payload = await this.jwtService.verifyAsync<typeof payload>(token, { secret: accessTokenSecret() });
    } catch {
      throw new UnauthorizedException({ code: 'INVALID_TOKEN', message: 'Invalid or expired access token' });
    }

    const session = await this.prisma.userSession.findUnique({
      where: { id: payload.sid },
      select: { revokedAt: true, expiresAt: true, userId: true, user: { select: { status: true, emailVerified: true } } },
    });
    if (!session || session.revokedAt || session.expiresAt.getTime() <= Date.now() || session.userId !== payload.sub ||
        session.user.status !== 'ACTIVE' || (emailVerificationRequired() && !session.user.emailVerified)) {
      throw new UnauthorizedException({ code: 'SESSION_INVALID', message: 'Session is expired or revoked' });
    }
    return {
      user: { id: payload.sub, email: payload.email, displayName: payload.displayName, sessionId: payload.sid },
      expiresAt: Math.min(payload.exp * 1000, session.expiresAt.getTime()),
    };
  }

  async revokeSession(userId: string, sessionId: string) {
    const updated = await this.prisma.userSession.updateMany({
      where: { id: sessionId, userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { revoked: updated.count > 0 };
  }
}
