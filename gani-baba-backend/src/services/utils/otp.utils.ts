import crypto from "crypto";
import { AppError, BadRequestError } from "./errors.utils";

const SMS_TIMEOUT_MS = 10_000;
const SMS_FAILED_MESSAGE =
  "We could not send the OTP right now. Please try again in a few minutes.";

/** The provider definitely did not send the message. */
export class SmsRejectedError extends AppError {
  constructor() {
    super(SMS_FAILED_MESSAGE, 503);
  }
}

// 6-digit code, e.g. "482910"
export const generateOtp = (): string =>
  crypto.randomInt(100000, 1000000).toString();

// HMAC with a secret: a leaked DB can't be reversed by brute force
export const hashOtp = (otp: string): string => {
  const secret = process.env.OTP_SECRET;
  if (!secret) {
    console.error("OTP_SECRET is not set");
    throw new AppError(SMS_FAILED_MESSAGE, 503);
  }
  return crypto.createHmac("sha256", secret).update(otp).digest("hex");
};

export const otpMatches = (otp: string, expectedHash: string): boolean => {
  const actual = Buffer.from(hashOtp(otp));
  const expected = Buffer.from(expectedHash);
  return (
    actual.length === expected.length &&
    crypto.timingSafeEqual(actual, expected)
  );
};

/**
 * The one form used for storing, limiting and verifying: 01XXXXXXXXX.
 * Accepts 01XXXXXXXXX, 1XXXXXXXXX, 8801XXXXXXXXX and +8801XXXXXXXXX,
 * with spaces or dashes.
 */
export const normalizePhone = (phone: string): string => {
  const match = /^(?:\+?880|0)?(1[3-9]\d{8})$/.exec(
    phone.replace(/[\s\-()]/g, ""),
  );
  if (!match) {
    throw BadRequestError(
      "Please enter a valid Bangladeshi mobile number, e.g. 01712345678",
    );
  }
  return `0${match[1]}`;
};

export const sendSms = async (phone: string, message: string) => {
  const to = `88${normalizePhone(phone)}`; // provider format: 8801XXXXXXXXX

  // Local development: log instead of sending (set SMS_MOCK=true)
  if (process.env.SMS_MOCK === "true") {
    console.log(`FAKE SMS TO: ${to}\nMESSAGE: ${message}`);
    return { request_id: 0 };
  }

  const apiKey = process.env.SMS_API_KEY; // read at call time
  if (!apiKey) {
    console.error("SMS_API_KEY is not set");
    throw new SmsRejectedError();
  }

  let res: Response;
  let result: any;
  try {
    res = await fetch("https://api.sms.net.bd/sendsms", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ api_key: apiKey, msg: message, to }),
      signal: AbortSignal.timeout(SMS_TIMEOUT_MS),
    });
    result = await res.json();
  } catch (error) {
    // Timeout or unreadable reply: the message may still have been sent
    console.error("SMS result unknown:", (error as Error).message);
    throw new AppError(SMS_FAILED_MESSAGE, 503);
  }

  // sms.net.bd returns { error: 0, msg, data: { request_id } } on success
  if (!res.ok || result?.error !== 0) {
    console.error("SMS rejected:", result?.msg ?? res.status);
    throw new SmsRejectedError();
  }

  return result.data as { request_id: number };
};
