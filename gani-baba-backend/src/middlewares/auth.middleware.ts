import { NextFunction, Request, Response } from "express";
import { UnauthorizedError } from "../services/utils/errors.utils";
import {
  extractTokenFromHeader,
  getUserPermissions,
  requirePermission,
  verifyAccessToken,
} from "../services/utils/jwt.utils";
import { normalizePhone } from "../services/utils/otp.utils";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";

export const authenticateUser = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const authHeader = req.headers.authorization;
    const token = extractTokenFromHeader(authHeader);
    // console.log("Token received on API:", req.headers.authorization);
    const decoded = verifyAccessToken(token);

    const permissions = await getUserPermissions(decoded.userId);

    req.user = {
      userId: decoded.userId,
      username: decoded.username,
      role: decoded.role,

      hasPermission: (perm: string) => permissions.includes(perm),
      hasRole: (role: number) => decoded.role === role,
    };
    // console.log(permissions);
    next();
  } catch (error) {
    console.error(error);
    next(UnauthorizedError("Invalid token"));
  }
};

// For routes that must check permission before reading an upload
export const permit =
  (permission: string) => (req: Request, _res: Response, next: NextFunction) => {
    requirePermission(req, permission);
    next();
  };

export const optionalAuthenticateUser = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const authHeader = req.headers.authorization;
    
    // If no header exists, just move on as a guest
    if (!authHeader) {
      return next();
    }

    const token = extractTokenFromHeader(authHeader);
    const decoded = verifyAccessToken(token);

    const permissions = await getUserPermissions(decoded.userId);

    req.user = {
      userId: decoded.userId,
      username: decoded.username,
      role: decoded.role,
      hasPermission: (perm: string) => permissions.includes(perm),
      hasRole: (role: number) => decoded.role === role,
    };
    
    next();
  } catch (error) {
    // If the token is invalid/expired, treat them as a guest instead of throwing 401
    console.log("Optional auth: Invalid token, treating as guest");
    next();
  }
};

export const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    status: 'fail',
    message:
      'Too many requests from this IP, please try again after 15 minutes',
  },
})

const limiter = (max: number, message: string) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { status: 'fail', message },
    skip: (req) => req.method === 'OPTIONS',
  })

// Per-IP limits are generous because mobile customers often share one IP.
// The strict limits are per phone (below and in otp.service) and per code.
export const authIpLimiter = limiter(
  100,
  'Too many requests, please try again after 15 minutes'
)
export const otpRequestLimiter = limiter(
  20,
  'Too many OTP requests, please try again after 15 minutes'
)
export const otpVerifyLimiter = limiter(
  60,
  'Too many attempts, please try again after 15 minutes'
)
export const orderLimiter = limiter(
  60,
  'Too many order attempts, please try again after 15 minutes'
)

// Password guesses against one phone from one IP
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    status: 'fail',
    message: 'Too many login attempts, please try again after 15 minutes',
  },
  keyGenerator: (req: Request) => {
    const ip = ipKeyGenerator(req.ip || req.socket.remoteAddress || 'unknown')
    let phone = 'unknown'
    try {
      phone = normalizePhone(String(req.body?.phone))
    } catch {
      // invalid numbers share one bucket
    }
    return `${ip}:${phone}`
  },
  skip: (req) => req.method === 'OPTIONS',
})
