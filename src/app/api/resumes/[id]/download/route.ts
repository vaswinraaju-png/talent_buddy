import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
export async function GET(_req:Request,{params}:{params:Promise<{id:string}>}){
 const {id}=await params,supabase=await createClient(),{data:{user}}=await supabase.auth.getUser();
 if(!user)return NextResponse.json({error:"Sign in."},{status:401});
 const {data:row,error}=await supabase.from("tailored_resumes").select("filename,storage_path").eq("id",id).eq("user_id",user.id).single();
 if(error||!row)return NextResponse.json({error:"Resume not found."},{status:404});
 const {data,error:downloadError}=await supabase.storage.from("tailored-resumes").download(row.storage_path);
 if(downloadError||!data)return NextResponse.json({error:"Could not download resume."},{status:500});
 return new Response(data,{headers:{"Content-Type":"application/vnd.openxmlformats-officedocument.wordprocessingml.document","Content-Disposition":`attachment; filename="${row.filename}"`,"Cache-Control":"private, no-store"}});
}