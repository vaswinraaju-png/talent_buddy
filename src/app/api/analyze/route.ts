import { NextResponse } from "next/server";
import { askModel, parseJson } from "@/lib/claude";
import { extractText } from "@/lib/extract";
import { signApproval } from "@/lib/approval";
import { getActivePayment, reserveApiBudget, settleApiBudget, releaseApiBudget, calculateApiCostPaise, estimateReserve } from "@/lib/billing";
export const runtime = "nodejs";

const system = `You are a careful resume-tailoring analyst. Compare the supplied resume and job description. Do not write a resume. Do not invent or infer skills, tools, metrics, dates, achievements, qualifications or experience. Identify only material gaps and contradictions. Ask at most 3 concise questions, and only when the answer could materially improve this application. Return a compact plan. No em dashes. Return valid JSON only with keys: target_role, company, header_tagline, questions, section_order, section_order_reason, lead_skills, lead_projects, not_claimed, conflicts, summary_of_match.`;

export async function POST(req: Request) {
  let reserved = 0, paymentId = "", userId = "";
  try {
    const { payment, user } = await getActivePayment(); paymentId = payment.id; userId = user.id;
    const form = await req.formData();
    const resume = form.get("resume"), jdText = String(form.get("jdText") || ""), jdFile = form.get("jdFile");
    if (!(resume instanceof File)) return NextResponse.json({ error: "Upload your base resume." }, { status: 400 });
    if (resume.size > 5 * 1024 * 1024) return NextResponse.json({ error: "Resume file must be 5 MB or smaller." }, { status: 400 });
    if (!jdText.trim() && !(jdFile instanceof File)) return NextResponse.json({ error: "Paste or upload the job description." }, { status: 400 });
    if (jdFile instanceof File && jdFile.size > 5 * 1024 * 1024) return NextResponse.json({ error: "Job description file must be 5 MB or smaller." }, { status: 400 });
    const resumeText = await extractText(resume);
    const jobText = jdText.trim() || (await extractText(jdFile as File));
    if (resumeText.length < 100 || jobText.length < 80) return NextResponse.json({ error: "The extracted text is too short. Check that the files contain selectable text." }, { status: 400 });
    if (resumeText.length > 8000 || jobText.length > 6000) return NextResponse.json({ error: "For the 70-application plan, keep the resume under 8,000 characters and each job description under 6,000 characters. Remove unrelated content and try again." }, { status: 413 });
    const prompt = `BASE RESUME:\n${resumeText}\n\nJOB DESCRIPTION:\n${jobText}\n\nAnalyze only. Return the compact JSON plan.`;
    reserved = estimateReserve(system + prompt, 500);
    await reserveApiBudget(paymentId, user.id, reserved);
    const result = await askModel(system, prompt, 500);
    const cost = calculateApiCostPaise(result);
    const billableInput = result.inputTokens + result.cacheReadTokens + result.cacheWrite5mTokens + result.cacheWrite1hTokens;
    await settleApiBudget(paymentId, user.id, reserved, cost, "analysis", billableInput, result.outputTokens); reserved = 0;
    if (result.truncated) throw new Error("The analysis was too long. Shorten the job description and try again.");
    const analysis = parseJson<any>(result.text);
    if (!analysis || !Array.isArray(analysis.questions) || !Array.isArray(analysis.conflicts)) throw new Error("The analysis could not be read. Please try again.");
    return NextResponse.json({ analysis, resumeText, jdText: jobText, approvalToken: signApproval(user.id, analysis, resumeText, jobText) });
  } catch (e: any) {
    if (reserved && paymentId && userId) await releaseApiBudget(paymentId, userId, reserved).catch(() => {});
    return NextResponse.json({ error: e.message || "Analysis failed." }, { status: 500 });
  }
}
