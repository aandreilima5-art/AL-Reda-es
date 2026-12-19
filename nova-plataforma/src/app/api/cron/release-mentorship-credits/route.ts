import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization");
  if (!secret || authorization !== "Bearer " + secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.rpc("release_due_mentorship_credits");
  if (error) {
    console.error("[Mentorship credit release]", error);
    return NextResponse.json({ error: "Could not release scheduled mentorship credits" }, { status: 500 });
  }
  return NextResponse.json({ success: true, released: Number(data || 0) });
}
