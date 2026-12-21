"use server";

import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { safeAuthNext, validConfirmationHash } from "@/lib/auth/confirmation";

export async function confirmSignupEmail(formData:FormData) {
  const tokenHash=String(formData.get("token_hash")||"");
  const next=safeAuthNext(String(formData.get("next")||""));
  const invalid="/login?error=link_invalido&next="+encodeURIComponent(next);
  if(!validConfirmationHash(tokenHash)) redirect(invalid);
  const supabase=await createSupabaseServerClient();
  // Verify only the email confirmation token, using the Auth service. A
  // deliberate POST, rather than an email scanner's GET, consumes the token.
  const {error}=await supabase.auth.verifyOtp({token_hash:tokenHash,type:"email"});
  if(error) redirect(invalid);
  redirect(next);
}
