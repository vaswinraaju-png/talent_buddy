import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
export async function GET(){
 const supabase=await createClient(),{data:{user}}=await supabase.auth.getUser();
 if(!user)return NextResponse.json({error:"Sign in."},{status:401});
 const {data,error}=await supabase.from("tailored_resumes").select("id,filename,company,role,created_at").eq("user_id",user.id).order("created_at",{ascending:false});
 if(error)return NextResponse.json({error:error.message},{status:500});
 return NextResponse.json({resumes:data||[]});
}