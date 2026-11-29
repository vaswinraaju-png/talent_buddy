import Link from "next/link";
export default function PrivacyPage() {
  return <main className="legalPage">
    <Link href="/" className="legalBack">← Back to Resume Tailor</Link>
    <p className="eyebrow">YOUR DOCUMENTS. YOUR CONTROL.</p>
    <h1>Privacy Policy</h1>
    <p className="legalUpdated">Last updated: 29 November 2026</p>
    <h2>Information we process</h2>
    <p>When you use Resume Tailor, we process your account email, the resume and job-description content you upload or paste, your answers and preferences, payment references, and the tailored documents you choose to save.</p>
    <h2>How information is used</h2>
    <p>We use this information to authenticate your account, analyse the documents you provide, prepare tailored resume documents, process payments, maintain your saved-resume history, prevent abuse, and provide support.</p>
    <h2>Storage and service providers</h2>
    <p>Account and resume records are stored in Supabase. Resume content is sent to our configured document-processing API to perform the requested analysis and tailoring. Payments are handled by Razorpay. Do not upload information you do not have permission to share.</p>
    <h2>Retention and deletion</h2>
    <p>Saved tailored documents remain in your account until deleted or until the service is discontinued. You can request account or document deletion through the service operator. Payment records may need to be retained where required by law or payment regulations.</p>
    <h2>Security</h2>
    <p>We use authenticated accounts, private file storage, server-side payment verification, and access controls. No online service can guarantee absolute security. Avoid uploading highly sensitive personal information that is not needed for a resume.</p>
    <h2>Your choices</h2>
    <p>You can choose which resume and job description to submit, review the tailoring plan, and approve each resume build. Your original uploaded resume is not changed.</p>
    <h2>Contact</h2>
    <p>For privacy requests, contact the operator using the support contact provided on the website where you purchased the service.</p>
  </main>;
}
