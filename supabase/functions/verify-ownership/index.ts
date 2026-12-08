// Man Studio Store — studio step 3: proof that the studio owns its itch.io / GitHub profile.
// The studio puts its personal code (e.g. MSS-7F3KQ2) in the profile's bio / about text, then presses "Check".
// This function opens that public profile page and looks for the code. Only itch.io and github.com profiles.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, apikey, content-type, x-client-info" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json", ...cors } });

// https://NAME.itch.io  or  https://github.com/NAME  (profile pages only)
function profileUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:") return null;
    if (/^[a-z0-9-]+\.itch\.io$/i.test(u.hostname) && u.hostname.toLowerCase() !== "www.itch.io") return `https://${u.hostname.toLowerCase()}/`;
    if (u.hostname.toLowerCase() === "github.com") {
      const name = u.pathname.split("/").filter(Boolean)[0];
      if (name && /^[a-z0-9-]{1,39}$/i.test(name)) return `https://github.com/${name}`;
    }
  } catch (_) { /* not a URL */ }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return json({});
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u } = await admin.auth.getUser(token);
  if (!u?.user) return json({ error: "NOT_SIGNED_IN" }, 401);
  const { data: s } = await admin.from("studios").select("id,own_url,own_code,own_verified_at").eq("owner", u.user.id).maybeSingle();
  if (!s) return json({ error: "NO_STUDIO" }, 404);
  if (s.own_verified_at) return json({ ok: true, already: true });
  if (!s.own_code) return json({ error: "NO_CODE" }, 400);
  const url = profileUrl(s.own_url || "");
  if (!url) return json({ error: "BAD_PROFILE_URL" }, 400);

  let html = "";
  try {
    const r = await fetch(url, { headers: { "user-agent": "ManStudioStore-OwnershipCheck/1.0" }, redirect: "follow", signal: AbortSignal.timeout(15000) });
    if (!r.ok) return json({ error: "PROFILE_NOT_REACHABLE", status: r.status }, 200);
    html = (await r.text()).slice(0, 3_000_000);
  } catch (_) { return json({ error: "PROFILE_NOT_REACHABLE" }, 200); }

  if (!html.toUpperCase().includes(String(s.own_code).toUpperCase())) return json({ error: "CODE_NOT_FOUND" }, 200);
  await admin.from("studios").update({ own_verified_at: new Date().toISOString(), own_url: url }).eq("id", s.id);
  return json({ ok: true });
});
