import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { MAX_RESUME_GENERATIONS } from "@/lib/billing";
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ paid: false }, { status: 401 });
  const { data, error } = await supabase.from("payments")
    .select("id,resume_generations_used,resume_generations_reserved,created_at")
    .eq("user_id", user.id).eq("status", "paid").order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) return NextResponse.json({ error: "Could not load your plan." }, { status: 500 });
  return NextResponse.json({
    paid: !!data,
    generationsUsed: Number(data?.resume_generations_used || 0),
    generationsReserved: Number(data?.resume_generations_reserved || 0),
    generationLimit: MAX_RESUME_GENERATIONS
  });
}
