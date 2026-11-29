import mammoth from "mammoth";
import pdf from "pdf-parse";
export async function extractText(file: File): Promise<string> {
  const bytes = Buffer.from(await file.arrayBuffer());
  const name = file.name.toLowerCase();
  if (name.endsWith(".pdf")) {
    const result = await pdf(bytes);
    return result.text.trim();
  }
  if (name.endsWith(".docx")) {
    const result = await mammoth.extractRawText({ buffer: bytes });
    return result.value.trim();
  }
  if (name.endsWith(".txt")) return bytes.toString("utf8").trim();
  throw new Error("Unsupported file. Upload PDF, DOCX or TXT.");
}