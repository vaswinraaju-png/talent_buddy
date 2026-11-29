import { NextResponse } from "next/server";
import { Document, Packer, Paragraph, TextRun } from "docx";
import { verifyApproval } from "@/lib/approval";
import { askModel, parseJson } from "@/lib/claude";
import { createClient } from "@/lib/supabase/server";
import {
  getActivePayment, reserveApiBudget, settleApiBudget, releaseApiBudget,
  calculateApiCostPaise, estimateReserve, reserveResumeGeneration,
  commitResumeGeneration, releaseResumeGeneration
} from "@/lib/billing";
export const runtime = "nodejs";

const system = `You are a conservative resume tailoring and formatting assistant. Use only facts in the source resume and the user's answers. Never invent skills, tools, metrics, dates, qualifications, responsibilities or achievements. Preserve factual meaning. Reorder existing information to improve relevance. Do not add unsupported job requirements. Projects must appear under Education, not as a standalone section. Use concise, ATS-readable language. No tables, columns, icons, graphics, ratings or em dashes. Return compact valid JSON only in this shape: {"name":"","city":"","phone":"","email":"","linkedin":"","relocation_line":"","tagline":"","summary":[""],"skills":[{"label":"","items":[""]}],"sections":[{"heading":"EXPERIENCE","entries":[{"title":"","subtitle":"","dates":"","bullets":[""]}]}],"company":"","role":""}. Include only sections and facts supported by the source. Keep it concise enough for a one-page resume.`;

function safeName(value: string) {
  return (value || "Resume").normalize("NFKD").replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 48) || "Resume";
}

function makeParagraph(text: string, options: { bold?: boolean; size?: number; after?: number; color?: string; indent?: boolean } = {}) {
  return new Paragraph({
    spacing: { after: options.after ?? 55, line: 230 },
    ...(options.indent ? { bullet: { level: 0 }, indent: { left: 180, hanging: 100 } } : {}),
    children: [new TextRun({ text: text || "", bold: options.bold || false, size: options.size ?? 18, font: "Arial", color: options.color || "202A25" })]
  });
}

function makeDocument(cv: any) {
  const children: Paragraph[] = [];
  children.push(makeParagraph(cv.name || "", { bold: true, size: 30, after: 35, color: "214F3C" }));
  const contact = [cv.city, cv.phone, cv.email, cv.linkedin].filter(Boolean).join("  |  ");
  if (contact) children.push(makeParagraph(contact, { size: 16, after: 45, color: "58665D" }));
  if (cv.tagline) children.push(makeParagraph(cv.tagline, { bold: true, size: 18, after: 45 }));
  if (cv.relocation_line) children.push(makeParagraph(cv.relocation_line, { size: 16, after: 45, color: "58665D" }));
  const section = (heading: string) => children.push(makeParagraph(heading.toUpperCase(), { bold: true, size: 19, after: 35, color: "214F3C" }));
  if (Array.isArray(cv.summary) && cv.summary.length) {
    section("Professional Summary");
    cv.summary.slice(0, 3).forEach((line: string) => children.push(makeParagraph(line, { size: 17, after: 40 })));
  }
  if (Array.isArray(cv.skills) && cv.skills.length) {
    section("Core Skills");
    cv.skills.slice(0, 8).forEach((group: any) => {
      const items = Array.isArray(group.items) ? group.items.slice(0, 16).join(", ") : "";
      if (items) children.push(makeParagraph(`${group.label || "Skills"}: ${items}`, { size: 17, after: 35 }));
    });
  }
  if (Array.isArray(cv.sections)) {
    cv.sections.slice(0, 6).forEach((part: any) => {
      if (!part?.heading || !Array.isArray(part.entries)) return;
      section(part.heading);
      part.entries.slice(0, 8).forEach((entry: any) => {
        const title = [entry.title, entry.subtitle, entry.dates].filter(Boolean).join("  |  ");
        if (title) children.push(makeParagraph(title, { bold: true, size: 17, after: 25 }));
        (Array.isArray(entry.bullets) ? entry.bullets : []).slice(0, 5).forEach((bullet: string) => children.push(makeParagraph(bullet, { size: 16, after: 22, indent: true })));
      });
    });
  }
  return new Document({
    styles: { default: { document: { run: { font: "Arial", size: 18 } } } },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 420, bottom: 420, left: 650, right: 650 } } },
      children
    }]
  });
}

export async function POST(req: Request) {
  let apiReserved = 0, paymentId = "", userId = "", generationReserved = false;
  let uploadedPath = "", savedRowId = "";
  const supabase = await createClient();
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
    userId = user.id;
    const { payment } = await getActivePayment(); paymentId = payment.id;
    const body = await req.json();
    if (body.approved !== true || typeof body.approvalId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.approvalId)) {
      return NextResponse.json({ error: "Please review and approve the tailoring plan before building." }, { status: 400 });
    }
    if (typeof body.resumeText !== "string" || typeof body.jdText !== "string" || !body.analysis || !Array.isArray(body.answers)) {
      return NextResponse.json({ error: "Missing approved analysis or answers." }, { status: 400 });
    }
    if (!verifyApproval(body.approvalToken, user.id, body.analysis, body.resumeText, body.jdText)) {
      return NextResponse.json({ error: "Please run the analysis again before building." }, { status: 400 });
    }
    if (body.resumeText.length > 8000 || body.jdText.length > 6000) return NextResponse.json({ error: "Resume or job description exceeds the supported length." }, { status: 413 });
    if (Array.isArray(body.analysis.conflicts) && body.analysis.conflicts.length) return NextResponse.json({ error: "Resolve conflicting details before building." }, { status: 400 });

    await reserveResumeGeneration(paymentId, user.id); generationReserved = true;
    const prompt = `APPROVED ANALYSIS:\n${JSON.stringify(body.analysis).slice(0, 2500)}\n\nUSER PREFERENCES:\n${JSON.stringify(body.preferences || {}).slice(0, 800)}\n\nUSER ANSWERS:\n${JSON.stringify(body.answers).slice(0, 1500)}\n\nBASE RESUME:\n${body.resumeText}\n\nJOB DESCRIPTION:\n${body.jdText}\n\nCreate the tailored resume now. Return only the compact JSON object. Do not include markdown fences.`;
    apiReserved = estimateReserve(system + prompt, 3000);
    await reserveApiBudget(paymentId, user.id, apiReserved);
    const result = await askModel(system, prompt, 3000);
    const actualCost = calculateApiCostPaise(result);
    const billableInput = result.inputTokens + result.cacheReadTokens + result.cacheWrite5mTokens + result.cacheWrite1hTokens;
    await settleApiBudget(paymentId, user.id, apiReserved, actualCost, "build", billableInput, result.outputTokens);
    apiReserved = 0;
    if (result.truncated) throw new Error("The resume response was too long. Shorten the job description and try again.");

    const cv = parseJson<any>(result.text);
    if (!cv || typeof cv.name !== "string" || !Array.isArray(cv.sections) || !Array.isArray(cv.summary)) throw new Error("The resume could not be formatted. Please try again with a shorter job description.");
    const buffer = await Packer.toBuffer(makeDocument(cv));
    const filename = `${safeName(cv.name)}_Resume_${safeName(cv.company || cv.role || "Tailored")}.docx`;
    uploadedPath = `${user.id}/${Date.now()}_${filename}`;
    const { error: uploadError } = await supabase.storage.from("tailored-resumes").upload(uploadedPath, buffer, {
      contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", upsert: false
    });
    if (uploadError) throw new Error(`Could not save your resume: ${uploadError.message}`);
    const { data: row, error: dbError } = await supabase.from("tailored_resumes").insert({
      user_id: user.id, filename, storage_path: uploadedPath, company: cv.company || null,
      role: cv.role || null, resume_json: cv, approval_id: body.approvalId
    }).select("id").single();
    if (dbError) throw new Error(`Could not save your resume history: ${dbError.message}`);
    savedRowId = row.id;
    await commitResumeGeneration(paymentId, user.id); generationReserved = false;
    const responseBody = new Uint8Array(buffer.length);
    responseBody.set(buffer);
    return new Response(responseBody.buffer, { headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "X-Resume-Filename": encodeURIComponent(filename), "X-Resume-Id": row.id,
      "Cache-Control": "no-store"
    } });
  } catch (e: any) {
    if (savedRowId) {
      try { await supabase.from("tailored_resumes").delete().eq("id", savedRowId); } catch { /* Best-effort rollback. */ }
    }
    if (uploadedPath) {
      try { await supabase.storage.from("tailored-resumes").remove([uploadedPath]); } catch { /* Best-effort rollback. */ }
    }
    if (apiReserved && paymentId && userId) await releaseApiBudget(paymentId, userId, apiReserved).catch(() => {});
    if (generationReserved && paymentId && userId) await releaseResumeGeneration(paymentId, userId).catch(() => {});
    return NextResponse.json({ error: e.message || "Build failed." }, { status: 500 });
  }
}
