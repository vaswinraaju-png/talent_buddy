 "use client";
import { useEffect,useState } from "react";
import { createClient } from "@/lib/supabase/client";
declare global { interface Window { Razorpay:any } }
type Analysis={target_role?:string;company?:string;header_tagline?:string;questions?:string[];section_order?:string[];section_order_reason?:string;lead_skills?:string[];lead_projects?:string[];not_claimed?:string[];conflicts?:string[];summary_of_match?:string};
const moments=[
 {title:"70 applications. More chances to be seen.",line:"Prepare a job-specific resume for every role instead of sending the same CV everywhere.",tag:"Make every application count"},
 {title:"What could 70 applications lead to?",line:"At an illustrative 10% recruiter-connection rate, 70 applications could mean 7 conversations. Results vary.",tag:"A simple example, not a promise"},
 {title:"Your experience deserves the right introduction.",line:"Bring your real experience. Tailor the way you present it to each opportunity.",tag:"Your next career move"},
 {title:"One base CV. Up to 70 tailored versions.",line:"Keep each job-specific version organised and ready to download again.",tag:"Built for an active job search"},
 {title:"₹499 once. No subscription.",line:"Prepare tailored resumes for up to 70 job applications, then download saved versions whenever you need.",tag:"One simple plan"}
];
export default function Home(){
 const supabase=createClient();
 const [user,setUser]=useState<any>(null),[email,setEmail]=useState(""),[password,setPassword]=useState("");
 const [paid,setPaid]=useState(false),[billing,setBilling]=useState<any>(null),[history,setHistory]=useState<any[]>([]);
 const [resume,setResume]=useState<File|null>(null),[jdFile,setJdFile]=useState<File|null>(null),[jdText,setJdText]=useState("");
 const [approvalToken,setApprovalToken]=useState(""),[analysis,setAnalysis]=useState<Analysis|null>(null),[resumeText,setResumeText]=useState(""),[extractedJd,setExtractedJd]=useState("");
 const [answers,setAnswers]=useState<string[]>([]),[status,setStatus]=useState(""),[busy,setBusy]=useState(false),[moment,setMoment]=useState(0);
 const [preferences,setPreferences]=useState({tone:"Professional",length:"One page",relocation:"",notes:""});
 const [chat,setChat]=useState<string[]>(["Welcome. Upload your base resume and paste a job description. I will analyse both, ask only essential questions, and show you a plan before anything is generated."]);
 useEffect(()=>{const t=setInterval(()=>setMoment(x=>(x+1)%moments.length),6000);return()=>clearInterval(t)},[]);
 async function refresh(){
  const {data:{user:u}}=await supabase.auth.getUser();setUser(u);
  if(!u){setPaid(false);return;}
  const [p,h]=await Promise.all([fetch("/api/payment/status").then(r=>r.json()),fetch("/api/resumes").then(r=>r.json())]);
  setPaid(!!p.paid);setBilling(p);setHistory(h.resumes||[]);
 }
 useEffect(()=>{refresh();const {data:sub}=supabase.auth.onAuthStateChange(()=>refresh());return()=>sub.subscription.unsubscribe()},[]);
 async function auth(mode:"in"|"up"){
  setBusy(true);setStatus("");
  const r=mode==="up"?await supabase.auth.signUp({email,password}):await supabase.auth.signInWithPassword({email,password});
  setBusy(false);setStatus(r.error?.message||(mode==="up"?"Check your email to confirm your account.":"Signed in."));
  if(r.data.user){setUser(r.data.user);await refresh();}
 }
 async function checkout(){
  setBusy(true);setStatus("Preparing secure checkout...");
  const orderRes=await fetch("/api/payment/create-order",{method:"POST"}),order=await orderRes.json();
  if(!orderRes.ok){setBusy(false);return setStatus(order.error||"Could not start checkout.");}
  const script=await new Promise<boolean>(resolve=>{
   if(window.Razorpay)return resolve(true);
   const s=document.createElement("script");s.src="https://checkout.razorpay.com/v1/checkout.js";s.onload=()=>resolve(true);s.onerror=()=>resolve(false);document.body.appendChild(s);
  });
  if(!script){setBusy(false);return setStatus("Could not load the payment gateway. Please try again.");}
  const rzp=new window.Razorpay({key:order.keyId,amount:order.amount,currency:order.currency,name:"Resume Tailor",description:"One-time Resume Tailor plan",order_id:order.orderId,
   prefill:{email:user?.email},theme:{color:"#214f3c"},
   handler:async(response:any)=>{
    const v=await fetch("/api/payment/verify",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(response)});
    const data=await v.json();setBusy(false);
    if(!v.ok){setStatus(data.error||"Payment verification failed.");return;}
    setStatus("Payment confirmed. Your resume workspace is unlocked.");await refresh();
   },
   modal:{ondismiss:()=>{setBusy(false);setStatus("Checkout closed. Your workspace is still locked until payment is completed.");}}
  });
  rzp.on("payment.failed",(r:any)=>{setBusy(false);setStatus(r.error?.description||"Payment failed. Please try again.");});
  setBusy(false);rzp.open();
 }
 async function signOut(){await supabase.auth.signOut();setUser(null);setPaid(false);setBilling(null);setHistory([]);setAnalysis(null);setResume(null);setJdFile(null);setJdText("");}
 async function analyze(){
  if(!resume||(!jdText.trim()&&!jdFile))return setStatus("Add your base resume and a job description first.");
  setBusy(true);setStatus("Reading your documents. No resume is being generated.");
  const fd=new FormData();fd.append("resume",resume);fd.append("jdText",jdText);if(jdFile)fd.append("jdFile",jdFile);
  const r=await fetch("/api/analyze",{method:"POST",body:fd}),data=await r.json();setBusy(false);
  if(!r.ok)return setStatus(data.error||"Analysis failed.");
  setApprovalToken(data.approvalToken||"");setAnalysis(data.analysis);setResumeText(data.resumeText);setExtractedJd(data.jdText);setAnswers((data.analysis.questions||[]).map(()=>""));
  setChat(c=>[...c,"I have analysed the resume and job description. Here are the gaps and the tailoring plan. Review everything before BUILD."]);
  await refresh();setStatus("Analysis complete. Review your tailoring plan and answers before building your resume.");
 }
 async function build(){
  if(!analysis||!user)return;
  if(analysis.conflicts?.length)return setStatus("Resolve conflicting resume details before building.");
  if(!window.confirm("Approve this plan and BUILD your tailored Word resume? This will create a new tailored resume."))return;
  setBusy(true);setStatus("Building your approved resume...");
  const r=await fetch("/api/build",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({approved:true,approvalId:crypto.randomUUID(),approvalToken,analysis,answers:answers.map((answer,i)=>({question:analysis.questions?.[i],answer})),resumeText,jdText:extractedJd,preferences})});
  setBusy(false);if(!r.ok){const d=await r.json();setStatus(d.error||"Build failed.");await refresh();return;}
  const blob=await r.blob(),url=URL.createObjectURL(blob),filename=decodeURIComponent(r.headers.get("X-Resume-Filename")||"Tailored_Resume.docx");
  const a=document.createElement("a");a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);setChat(c=>[...c,`Your tailored Word resume is ready: ${filename}. It is saved in your history for unlimited downloads.`]);
  setAnalysis(null);setResume(null);setJdFile(null);setJdText("");await refresh();setStatus(`Created ${filename}. Review the one-page layout in Word before applying.`);
 }
 async function download(id:string,filename:string){
  const r=await fetch(`/api/resumes/${id}/download`);if(!r.ok)return setStatus("Could not download this resume.");
  const blob=await r.blob(),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 
 return <main className="app">
  <aside className="sidebar">
   <div className="brand"><span className="brandMark">r.</span><span>resume<span className="brandSoft">tailor</span></span></div>
   {user&&<div className="sideUser"><div className="avatar">{(user.email||"U").slice(0,1).toUpperCase()}</div><div><b>{user.email}</b><small>Personal workspace</small></div></div>}
   <div className="sideLabel">WORKSPACE</div><button className="newChat" onClick={()=>{setAnalysis(null);setResume(null);setJdFile(null);setJdText("");setAnswers([]);setChat(c=>[...c,"New tailoring session. Upload a resume and job description to begin."]);}}>＋ New resume</button>
   <div className="sideLabel historyLabel">SAVED RESUMES</div>
   <div className="history">{history.map(x=><button key={x.id} className="historyItem" onClick={()=>download(x.id,x.filename)}><span>▤</span><span>{x.role||x.filename}<small>{x.company||"Tailored resume"}</small></span><b>↓</b></button>)}{!history.length&&<small className="emptyHistory">Your saved versions will appear here.</small>}</div>
   <div className="sideBottom">
    {user?<button className="signout" onClick={signOut}>Sign out</button>:<span className="sideFoot">Private by design</span>}
   </div>
  </aside>
  <section className="main">
   <header className="topbar"><div className="mobileBrand">resume<span>tailor</span></div><span className="topTag">YOUR NEXT CHAPTER STARTS HERE</span><div>{user?<span className="userEmail">{user.email}</span>:<span className="smallTag">Secure workspace</span>}</div></header>
   <div className="content">
    {!user?<div className="center authView"><div className="eyebrow">YOUR NEXT OPPORTUNITY DESERVES A BETTER CV</div><h1>Make every application<br/><em>count.</em></h1><p className="sub">A thoughtful, job-specific resume. Built on your real experience. Approved by you.</p><div className="authCard"><h2>Welcome to Resume Tailor</h2><label>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/></label><label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 8 characters"/></label><div className="authBtns"><button onClick={()=>auth("in")} disabled={busy}>Sign in</button><button className="lightBtn" onClick={()=>auth("up")} disabled={busy}>Create account</button></div><small>Already have a plan? Sign in to continue.</small></div></div>
    :!paid?<div className="center payView">
      <div className="eyebrow">ONE PAYMENT. NO SUBSCRIPTION.</div><h1>₹499.<br/><em>Up to 70 applications.</em></h1>
      <p className="sub">Create a tailored resume for each job opportunity. Stop sending the same generic CV everywhere.</p>
      <div className="priceCard"><div className="priceTop"><span className="planPill">THE ONE PLAN</span><span className="noRenew">↗ Pay once</span></div><div className="price">₹499<span> / once</span></div><div className="taxLine">+ ₹89.82 GST · Total ₹588.82</div>
       <div className="applicationPromise"><strong>Up to 70 job-specific resumes</strong><span>One base CV. Tailored versions for up to 70 job applications.</span></div>
       <div className="connectionExample"><b>Think about the possibilities</b><strong>70 applications × 10% = 7</strong><span>Illustrative recruiter connections only. Actual response rates vary and are not guaranteed.</span></div>
       <div className="featureList">{["Tailor your resume to each job description","Get a relevance review and a clear tailoring plan","Answer only essential clarification questions","Approve each resume before it is created","ATS-friendly Word documents","Keep your original experience and facts accurate","Organise all your tailored versions in one place","Unlimited downloads of saved resumes","Private account and document storage"].map(x=><div key={x}><span>✓</span>{x}</div>)}</div>
       <button className="payBtn" onClick={checkout} disabled={busy}>{busy?"Please wait...":"Get started · ₹588.82"}</button>
       <div className="paymentNote">Secure payment · One-time purchase · No auto-renewal<br/>You submit applications yourself. We prepare the tailored resumes.<br/><a href="/terms">Terms</a> · <a href="/privacy">Privacy</a></div>
      </div>
      <div className="momentCard"><span>{moments[moment].tag}</span><h3>{moments[moment].title}</h3><p>{moments[moment].line}</p><div className="dots">{moments.map((_,i)=><i key={i} className={i===moment?"on":""}/>)}</div></div>
      <div className="promise"><b>You bring the experience.</b><span>We'll help you present it for the opportunity.</span></div>
     </div>
    :<div className="chatLayout">
      <div className="chatHead"><div><b>New resume conversation</b><small>Thoughtful tailoring · Your facts only</small></div><div className="workspaceUsage">{billing?.generationsUsed||0} / 70 tailored resumes created</div><span className="secure">● Private</span></div>
      <div className="messages"><div className="assistantMsg"><div className="assistantAvatar">r.</div><div><p>Welcome back. Let's make this application count.</p><p>Upload your base resume and paste the job description. I'll compare them, ask only the questions that matter, and show you a tailoring plan. <b>Your Word resume is created only after you approve BUILD.</b></p></div></div>
       {chat.slice(1).map((m,i)=><div className="assistantMsg" key={i}><div className="assistantAvatar">r.</div><div><p>{m}</p></div></div>)}
       {analysis&&<div className="analysisCard"><div className="analysisTop"><span>ANALYSIS COMPLETE</span><b>Review before BUILD</b></div><p className="matchSummary">{analysis.summary_of_match}</p><h2>{analysis.target_role||"Target role"} <small>{analysis.company?`at ${analysis.company}`:""}</small></h2><div className="analysisGrid"><div><small>HEADER TAGLINE</small><p>{analysis.header_tagline}</p></div><div><small>SECTION ORDER</small><p>{(analysis.section_order||[]).join(" → ")}</p><small>{analysis.section_order_reason}</small></div><div><small>LEAD SKILLS</small><p>{(analysis.lead_skills||[]).join(" · ")||"None identified"}</p></div><div><small>LEAD PROJECTS</small><p>{(analysis.lead_projects||[]).join(" · ")||"No supported projects identified"}</p></div></div>
        {!!analysis.not_claimed?.length&&<div className="notClaimed"><b>Not claimed</b><ul>{analysis.not_claimed.map((x,i)=><li key={i}>{x}</li>)}</ul></div>}
        {!!analysis.conflicts?.length&&<div className="conflicts"><b>Conflicting information</b>{analysis.conflicts.map((x,i)=><p key={i}>{x}</p>)}</div>}
        <h3>Just a few things to clarify</h3>{(analysis.questions||[]).map((q,i)=><label key={i}>{q}<textarea rows={2} value={answers[i]||""} onChange={e=>setAnswers(a=>a.map((v,j)=>j===i?e.target.value:v))} placeholder="Your answer, or leave blank if not applicable"/></label>)}
        <button className="buildBtn" onClick={build} disabled={busy||!!analysis.conflicts?.length||(billing?.generationsUsed||0)>=70}>{(billing?.generationsUsed||0)>=70?"70 RESUMES USED":"BUILD MY RESUME ↗"}</button>
        <small className="approvalNote">This is your approval to generate a separate Word document. No unsupported claims will be added.</small>
       </div>}
      </div>
      {!analysis&&<div className="composerWrap"><div className="composer">
       <div className="fileChips">{resume&&<span>📄 {resume.name} <button onClick={()=>setResume(null)}>×</button></span>}{jdFile&&<span>📄 {jdFile.name} <button onClick={()=>setJdFile(null)}>×</button></span>}</div>
       <textarea rows={4} value={jdText} onChange={e=>setJdText(e.target.value)} placeholder="Paste the job description here. Include the role, company, responsibilities and requirements..."/>
       <div className="composerBottom"><div className="attachBtns"><label>＋ Base resume<input type="file" accept=".pdf,.docx,.txt" onChange={e=>setResume(e.target.files?.[0]||null)}/></label><label>＋ JD file<input type="file" accept=".pdf,.docx,.txt" onChange={e=>setJdFile(e.target.files?.[0]||null)}/></label><details><summary>Preferences</summary><div className="prefs"><label>Tone<select value={preferences.tone} onChange={e=>setPreferences({...preferences,tone:e.target.value})}><option>Professional</option><option>Direct</option><option>Traditional</option></select></label><label>Relocation<input value={preferences.relocation} onChange={e=>setPreferences({...preferences,relocation:e.target.value})} placeholder="Optional"/></label><label>Notes<input value={preferences.notes} onChange={e=>setPreferences({...preferences,notes:e.target.value})} placeholder="Optional"/></label></div></details></div>
        <button className="sendBtn" onClick={analyze} disabled={busy||(billing?.generationsUsed||0)>=70||!resume||(!jdText.trim()&&!jdFile)}>{busy?"…":"↑"}</button>
       </div></div><small className="composerHint">PDF / DOCX / TXT · Your original CV stays unchanged · No generation before approval</small></div>}
      {status&&<div className="statusLine">{status}</div>}
      <div className="chatFooter">Create up to 70 tailored resumes under your one-time plan · Saved versions can be downloaded again without using another generation.</div>
     </div>}
    {status&&!paid&&<div className="globalStatus">{status}</div>}
   </div>
  </section>
 </main>
}