import crypto from "crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { TOTAL_PAISE } from "@/lib/billing";
export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const raw = await req.text(), signature = req.headers.get("x-razorpay-signature") || "", secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret) return NextResponse.json({ error: "Webhook secret not configured." }, { status: 503 });
    const expected = crypto.createHmac("sha256", secret).update(raw).digest("hex");
    const a = Buffer.from(expected), b = Buffer.from(signature);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return NextResponse.json({ error: "Invalid webhook signature." }, { status: 400 });
    const event = JSON.parse(raw);
    if (event.event === "payment.captured" || event.event === "order.paid") {
      const payment = event.payload?.payment?.entity;
      const order = event.payload?.order?.entity;
      const orderId = payment?.order_id || order?.id;
      const paymentId = payment?.id || order?.payments?.items?.[0]?.id || null;
      const amount = payment?.amount ?? order?.amount_paid;
      const currency = payment?.currency || order?.currency;
      if (orderId && amount === TOTAL_PAISE && currency === "INR") {
        const admin = createAdminClient();
        const { error } = await admin.from("payments").update({ status: "paid", razorpay_payment_id: paymentId, paid_at: new Date().toISOString() })
          .eq("razorpay_order_id", orderId).eq("amount_paise", TOTAL_PAISE).eq("status", "created");
        if (error) throw new Error(error.message);
      }
    }
    return NextResponse.json({ received: true });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Webhook error." }, { status: 500 });
  }
}
