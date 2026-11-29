import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const PRICE_PAISE = 49900;
export const GST_PAISE = 8982;
export const TOTAL_PAISE = 58882;
export const API_BUDGET_PAISE = 24950; // Private API-cost ceiling. Never expose to customers.
export const MAX_RESUME_GENERATIONS = 70;

export type Usage = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number;
  cacheWrite5mTokens?: number;
  cacheWrite1hTokens?: number;
};

export function calculateApiCostPaise(usage: Usage) {
  const inputRate = Number(process.env.MODEL_INPUT_USD_PER_MILLION || 2);
  const outputRate = Number(process.env.MODEL_OUTPUT_USD_PER_MILLION || 10);
  const cacheReadRate = Number(process.env.MODEL_CACHE_READ_USD_PER_MILLION || 0.1);
  const cacheWrite5mRate = Number(process.env.MODEL_CACHE_WRITE_5M_USD_PER_MILLION || 2.5);
  const cacheWrite1hRate = Number(process.env.MODEL_CACHE_WRITE_1H_USD_PER_MILLION || 4);
  const usd = (
    usage.inputTokens * inputRate +
    usage.outputTokens * outputRate +
    (usage.cacheReadTokens || 0) * cacheReadRate +
    (usage.cacheWrite5mTokens || 0) * cacheWrite5mRate +
    (usage.cacheWrite1hTokens || 0) * cacheWrite1hRate
  ) / 1_000_000;
  return Math.ceil(usd * Number(process.env.USD_INR_RATE || 93) * 100);
}

export async function getActivePayment() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Please sign in.");
  const { data, error } = await supabase.from("payments").select("*")
    .eq("user_id", user.id).eq("status", "paid").order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Payment required. Unlock your one-time plan to start tailoring.");
  const remaining = Number(data.api_budget_paise) - Number(data.api_spent_paise) - Number(data.api_reserved_paise || 0);
  if (remaining <= 0) throw new Error("Your tailoring allowance has been used. Contact support if you need help.");
  return { supabase, user, payment: data, remaining };
}

export async function reserveApiBudget(paymentId: string, userId: string, reservePaise: number) {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("reserve_ai_budget", { p_payment_id: paymentId, p_user_id: userId, p_reserve_paise: reservePaise });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("This request could not be started. Please try again.");
}

export async function settleApiBudget(paymentId: string, userId: string, reservedPaise: number, actualPaise: number, operation: string, inputTokens: number, outputTokens: number) {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("settle_ai_budget", {
    p_payment_id: paymentId, p_user_id: userId, p_reserved_paise: reservedPaise, p_actual_paise: actualPaise,
    p_operation: operation, p_input_tokens: inputTokens, p_output_tokens: outputTokens
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("This request reached a service limit. Your request was not completed.");
}

export async function releaseApiBudget(paymentId: string, userId: string, reservedPaise: number) {
  const admin = createAdminClient();
  await admin.rpc("release_ai_budget", { p_payment_id: paymentId, p_user_id: userId, p_reserved_paise: reservedPaise });
}

// Deliberately conservative reservation. Actual provider usage is reconciled after each call.
export function estimateReserve(prompt: string, maxOutputTokens: number) {
  const inputTokens = Math.ceil(prompt.length / 2.5) + 250;
  const worstCase = calculateApiCostPaise({ inputTokens, outputTokens: maxOutputTokens });
  return Math.max(100, Math.ceil(worstCase * 1.35) + 10);
}

export async function reserveResumeGeneration(paymentId: string, userId: string) {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("reserve_resume_generation", {
    p_payment_id: paymentId, p_user_id: userId, p_generation_limit: MAX_RESUME_GENERATIONS
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error(`You have reached the ${MAX_RESUME_GENERATIONS}-resume limit for this plan.`);
}

export async function commitResumeGeneration(paymentId: string, userId: string) {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("commit_resume_generation", { p_payment_id: paymentId, p_user_id: userId });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Could not confirm this resume generation. Please contact support.");
}

export async function releaseResumeGeneration(paymentId: string, userId: string) {
  const admin = createAdminClient();
  await admin.rpc("release_resume_generation", { p_payment_id: paymentId, p_user_id: userId });
}
