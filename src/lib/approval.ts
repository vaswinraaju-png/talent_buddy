import crypto from "crypto";

function key() {
  const k = process.env.APPROVAL_SECRET || process.env.SUPABASE_SECRET_KEY;
  if (!k) throw new Error("The resume service is not configured yet.");
  return k;
}

function payload(userId: string, analysis: unknown, resumeText: string, jdText: string) {
  return JSON.stringify([userId, analysis, resumeText, jdText]);
}

export function signApproval(userId: string, analysis: unknown, resumeText: string, jdText: string) {
  return crypto.createHmac("sha256", key()).update(payload(userId, analysis, resumeText, jdText)).digest("hex");
}

export function verifyApproval(token: unknown, userId: string, analysis: unknown, resumeText: string, jdText: string) {
  if (typeof token !== "string") return false;
  const a = Buffer.from(signApproval(userId, analysis, resumeText, jdText)), b = Buffer.from(token);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
