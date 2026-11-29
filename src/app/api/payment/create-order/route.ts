import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { API_BUDGET_PAISE, TOTAL_PAISE } from "@/lib/billing";
export const runtime = "nodejs";

export async function POST() {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
    const admin = createAdminClient();
    const { data: existing } = await admin.from("payments").select("id")
      .eq("user_id", user.id).eq("status", "paid").limit(1).maybeSingle();
    if (existing) return NextResponse.json({ error: "Your one-time plan is already active." }, { status: 409 });
    const key = process.env.RAZORPAY_KEY_ID, secret = process.env.RAZORPAY_KEY_SECRET;
    if (!key || !secret) return NextResponse.json({ error: "Payment gateway is not configured." }, { status: 503 });
    const auth = Buffer.from(`${key}:${secret}`).toString("base64");
    const res = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Basic ${auth}` },
      body: JSON.stringify({ amount: TOTAL_PAISE, currency: "INR", receipt: `rt_${user.id.slice(0, 8)}_${Date.now()}`, notes: { user_id: user.id, product: "Resume Tailor One-time Plan" } })
    });
    const order = await res.json();
    if (!res.ok) throw new Error(order.error?.description || "Could not create payment order.");
    const { error } = await admin.from("payments").insert({
      user_id: user.id, razorpay_order_id: order.id, amount_paise: TOTAL_PAISE,
      status: "created", api_budget_paise: API_BUDGET_PAISE, api_spent_paise: 0, api_reserved_paise: 0,
      resume_generations_used: 0, resume_generations_reserved: 0
    });
    if (error) throw new Error(error.message);
    return NextResponse.json({ orderId: order.id, amount: TOTAL_PAISE, currency: "INR", keyId: key });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Payment setup failed." }, { status: 500 });
  }
}
