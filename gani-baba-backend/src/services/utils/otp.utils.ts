import crypto from "crypto";

// 6-digit code, e.g. "482910"
export const generateOtp = (): string =>
  crypto.randomInt(100000, 1000000).toString();

// HMAC with a secret: a leaked DB can't be reversed by brute force
export const hashOtp = (otp: string): string => {
  const secret = process.env.OTP_SECRET;
  if (!secret) throw new Error("OTP_SECRET is not set");
  return crypto.createHmac("sha256", secret).update(otp).digest("hex");
};

// 01XXXXXXXXX / +8801XXXXXXXXX / 8801XXXXXXXXX  ->  8801XXXXXXXXX
export const normalizePhone = (phone: string): string => {
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("880")) {
    // already has country code
  } else if (digits.startsWith("0")) {
    digits = "88" + digits;
  } else if (digits.startsWith("1") && digits.length === 10) {
    digits = "880" + digits;
  }
  if (!/^8801[3-9]\d{8}$/.test(digits)) {
    throw new Error("Invalid Bangladeshi phone number");
  }
  return digits;
};

export const sendSms = async (phone: string, message: string) => {
  const to = normalizePhone(phone);

  // Local development: log instead of sending (set SMS_MOCK=true)
  if (process.env.SMS_MOCK === "true") {
    console.log(`FAKE SMS TO: ${to}\nMESSAGE: ${message}`);
    return { request_id: 0 };
  }

  const apiKey = process.env.SMS_API_KEY; // read at call time
  if (!apiKey) throw new Error("SMS_API_KEY is not set");

  const res = await fetch("https://api.sms.net.bd/sendsms", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ api_key: apiKey, msg: message, to }),
  });

  const result = await res.json().catch(() => null);

  // sms.net.bd returns { error: 0, msg, data: { request_id } } on success
  if (!res.ok || !result || result.error !== 0) {
    throw new Error(`SMS sending failed: ${result?.msg ?? res.status}`);
  }

  return result.data as { request_id: number };
};
