import { NextResponse } from "next/server";
import crypto from "crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { TOTAL_PAISE } from "@/lib/billing";
export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = await req.json();
    const key = process.env.RAZORPAY_KEY_ID, secret = process.env.RAZORPAY_KEY_SECRET;
    if (!key || !secret) throw new Error("Payment gateway is not configured.");
    const expected = crypto.createHmac("sha256", secret).update(`${razorpay_order_id}|${razorpay_payment_id}`).digest("hex");
    const a = Buffer.from(expected), b = Buffer.from(String(razorpay_signature || ""));
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return NextResponse.json({ error: "Payment signature verification failed." }, { status: 400 });

    const admin = createAdminClient();
    const { data: orderRow } = await admin.from("payments").select("id,user_id,amount_paise,status")
      .eq("user_id", user.id).eq("razorpay_order_id", razorpay_order_id).maybeSingle();
    if (!orderRow || orderRow.amount_paise !== TOTAL_PAISE) return NextResponse.json({ error: "Payment order not found." }, { status: 404 });
    if (orderRow.status === "paid") return NextResponse.json({ ok: true });

    const paymentRes = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpay_payment_id)}`, {
      headers: { Authorization: `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}` }, cache: "no-store"
    });
    const payment = await paymentRes.json();
    if (!paymentRes.ok || payment.order_id !== razorpay_order_id || payment.amount !== TOTAL_PAISE || payment.currency !== "INR" || payment.status !== "captured") {
      return NextResponse.json({ error: "The payment has not been confirmed by the payment gateway." }, { status: 400 });
    }
    const { error } = await admin.from("payments").update({ status: "paid", razorpay_payment_id, paid_at: new Date().toISOString() })
      .eq("id", orderRow.id).eq("status", "created");
    if (error) throw new Error(error.message);
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Payment verification failed." }, { status: 500 });
  }
}
