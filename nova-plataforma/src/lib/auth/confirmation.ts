export function safeAuthNext(value:string|null|undefined,fallback="/planos") {
  return value&&value.startsWith("/")&&!value.startsWith("//")&&!value.includes("\\")&&!/[\u0000-\u0020]/.test(value) ? value : fallback;
}

export function confirmationCallback(origin:string,next:string|null|undefined) {
  return origin+"/auth/callback?next="+encodeURIComponent(safeAuthNext(next));
}

export function confirmationNext(redirectTo:string|null|undefined) {
  // Templates provide the signup redirect, not a trusted destination. Only
  // recover a same-platform local path from the existing auth callback.
  try {
    if(!redirectTo) return "/planos";
    const url=new URL(redirectTo);
    if(url.protocol!=="https:"||!["redacaosa.com.br","www.redacaosa.com.br"].includes(url.hostname)||url.port||url.username||url.password||url.pathname!=="/auth/callback") return "/planos";
    return safeAuthNext(url.searchParams.get("next"));
  } catch {return "/planos";}
}

export function validConfirmationHash(hash:string) {
  return /^[A-Za-z0-9_-]{20,200}$/.test(hash);
}

export function signupErrorMessage(code:string|undefined,message:string) {
  if(code==="over_email_send_rate_limit"||code==="over_request_rate_limit"||/rate limit/i.test(message)) return "O limite momentâneo de envio foi atingido. Aguarde um pouco e tente novamente.";
  if(code==="email_address_not_authorized") return "O serviço de envio ainda não está configurado para este endereço. Entre em contato com o suporte.";
  if(code==="email_not_confirmed") return "Confirme o seu e-mail antes de entrar. Você pode solicitar um novo link abaixo.";
  return null;
}
