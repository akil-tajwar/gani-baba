import { db } from "../config/database";
import { otpVerificationModel } from "../schemas";
import { eq, and, desc, gt, isNull, isNotNull, lt, sql } from "drizzle-orm";
import { AppError, BadRequestError } from "./utils/errors.utils";
import {
  generateOtp,
  hashOtp,
  normalizePhone,
  otpMatches,
  sendSms,
  SmsRejectedError,
} from "./utils/otp.utils";

type Purpose = "registration" | "monthly" | "order";

const MAX_PER_HOUR = 5; // texts to one phone, across all users and purposes
const MAX_ATTEMPTS = 5; // wrong guesses per code

// Logged-in users are matched by userId; guests by phone
const identityWhere = (
  purpose: Purpose,
  userId: number | null,
  phone: string,
) =>
  and(
    eq(otpVerificationModel.purpose, purpose),
    eq(otpVerificationModel.phone, phone),
    userId !== null
      ? eq(otpVerificationModel.userId, userId)
      : isNull(otpVerificationModel.userId),
  );

/** Sends a new code. Every OTP text goes through here, so limits always apply. */
export const requestOtp = async (
  userId: number | null,
  rawPhone: string,
  purpose: Purpose,
) => {
  const phone = normalizePhone(rawPhone);
  const rawOtp = generateOtp();
  const otpHash = hashOtp(rawOtp);

  const otpId = await db.transaction(async (tx) => {
    // One request per phone at a time, so parallel requests can't beat the limit
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${"otp:" + phone}))`,
    );

    const recent = await tx
      .select({ otpId: otpVerificationModel.otpId })
      .from(otpVerificationModel)
      .where(
        and(
          eq(otpVerificationModel.phone, phone),
          gt(otpVerificationModel.createdAt, sql`now() - interval '1 hour'`),
        ),
      );

    if (recent.length >= MAX_PER_HOUR) {
      throw new AppError(
        "You have requested too many OTPs. Please wait 60 minutes and try again.",
        429,
      );
    }

    const [row] = await tx
      .insert(otpVerificationModel)
      .values({
        userId,
        phone,
        otpHash,
        purpose,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
        resendCount: recent.length,
      })
      .returning({ otpId: otpVerificationModel.otpId });
    return row.otpId;
  });

  try {
    await sendSms(
      phone,
      `Your Gani Baba verification code is: ${rawOtp}. Valid for 5 minutes.`,
    );
  } catch (error) {
    // Nothing was sent: keep the previous code working and don't use up an attempt
    if (error instanceof SmsRejectedError) {
      await db
        .delete(otpVerificationModel)
        .where(eq(otpVerificationModel.otpId, otpId));
    }
    throw error;
  }

  // Sent: older codes stop working
  await db
    .update(otpVerificationModel)
    .set({ isUsed: true })
    .where(
      and(
        identityWhere(purpose, userId, phone),
        eq(otpVerificationModel.isUsed, false),
        lt(otpVerificationModel.otpId, otpId),
      ),
    );
  return true;
};

/** Checks a code. Each code allows MAX_ATTEMPTS guesses and works once. */
export const verifyOtp = async (
  userId: number | null,
  rawPhone: string,
  rawOtp: string,
  purpose: Purpose,
) => {
  const phone = normalizePhone(rawPhone);

  const [record] = await db
    .select()
    .from(otpVerificationModel)
    .where(
      and(
        identityWhere(purpose, userId, phone),
        eq(otpVerificationModel.isUsed, false),
        gt(otpVerificationModel.expiresAt, new Date()),
      ),
    )
    .orderBy(desc(otpVerificationModel.otpId))
    .limit(1);

  if (!record) throw BadRequestError("Invalid or expired OTP");

  // Count the guess before checking it, so parallel guesses can't exceed the limit
  const [counted] = await db
    .update(otpVerificationModel)
    .set({ attempts: sql`${otpVerificationModel.attempts} + 1` })
    .where(
      and(
        eq(otpVerificationModel.otpId, record.otpId),
        eq(otpVerificationModel.isUsed, false),
        lt(otpVerificationModel.attempts, MAX_ATTEMPTS),
      ),
    )
    .returning({ otpId: otpVerificationModel.otpId });

  if (!counted) {
    throw BadRequestError(
      "Too many wrong attempts. Please request a new OTP.",
    );
  }

  if (!otpMatches(rawOtp, record.otpHash)) {
    throw BadRequestError("Invalid or expired OTP");
  }

  const [used] = await db
    .update(otpVerificationModel)
    .set({ isUsed: true, verifiedAt: new Date() })
    .where(
      and(
        eq(otpVerificationModel.otpId, record.otpId),
        eq(otpVerificationModel.isUsed, false),
      ),
    )
    .returning({ otpId: otpVerificationModel.otpId });

  if (!used) throw BadRequestError("Invalid or expired OTP");
  return true;
};

/** True once a user has finished sign-up (so inactive means deactivated). */
export const hasVerifiedRegistration = async (userId: number) => {
  const [row] = await db
    .select({ otpId: otpVerificationModel.otpId })
    .from(otpVerificationModel)
    .where(
      and(
        eq(otpVerificationModel.userId, userId),
        eq(otpVerificationModel.purpose, "registration"),
        isNotNull(otpVerificationModel.verifiedAt),
      ),
    )
    .limit(1);

  return !!row;
};

export const hasRecentMonthlyVerification = async (userId: number) => {
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const [recent] = await db
    .select()
    .from(otpVerificationModel)
    .where(
      and(
        eq(otpVerificationModel.userId, userId),
        isNotNull(otpVerificationModel.verifiedAt), // ✅ Must be actually verified
        gt(otpVerificationModel.verifiedAt, thirtyDaysAgo), // ✅ Check verifiedAt
      ),
    )
    .limit(1);

  return !!recent;
};
