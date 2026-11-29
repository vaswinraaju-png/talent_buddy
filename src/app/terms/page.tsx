import Link from "next/link";
export default function TermsPage() {
  return <main className="legalPage">
    <Link href="/" className="legalBack">← Back to Resume Tailor</Link>
    <p className="eyebrow">CLEAR EXPECTATIONS</p>
    <h1>Terms of Service</h1>
    <p className="legalUpdated">Last updated: 29 November 2026</p>
    <h2>What the service provides</h2>
    <p>Resume Tailor helps prepare job-specific resume documents using the resume and job description you provide. It does not submit job applications, contact recruiters, guarantee interviews, or guarantee employment.</p>
    <h2>Price and access</h2>
    <p>The plan is a one-time payment of ₹499 plus 18% GST, for a total of ₹588.82. It is not a subscription and does not automatically renew. The plan supports up to 70 successfully generated tailored resume documents, subject to supported file formats, file lengths, fair-use safeguards, and service availability.</p>
    <p>Re-downloading a saved document does not use another generation. Each new tailored resume document counts as one generation.</p>
    <h2>Your responsibilities</h2>
    <p>You are responsible for the accuracy of your source resume, the job description, and your answers. Do not ask the service to create qualifications, skills, experience, achievements, or metrics that you do not have. Review every document before sending it to an employer.</p>
    <h2>Payments and refunds</h2>
    <p>Payments are processed by Razorpay. Any refund request is subject to applicable consumer law and the refund policy displayed at the time of purchase. Contact the service operator with your payment reference for assistance.</p>
    <h2>Availability and limitations</h2>
    <p>We may apply reasonable limits to protect service availability and prevent misuse. We may update, suspend, or discontinue features when needed for maintenance, security, legal compliance, or operational reasons.</p>
    <h2>No outcome guarantee</h2>
    <p>Recruiter responses, interview invitations, and job offers depend on many factors outside this service. Any conversion-rate examples are illustrative only and are not predictions or promises.</p>
    <h2>Contact</h2>
    <p>For payment or service questions, use the support contact provided on the website where you purchased the service.</p>
  </main>;
}
