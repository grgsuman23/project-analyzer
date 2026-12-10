// /api/library — shared team library stored in Netlify Blobs (no database to set up).
// Protected by a team key: set TEAM_KEY in Netlify environment variables and share it with the team.
//   GET               -> { items: [...] }
//   POST {record}     -> { ok, id }
//   DELETE ?id=...    -> { ok }
import { getStore } from "@netlify/blobs";

export const config = { path: "/api/library" };

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export default async (req) => {
  const key = process.env.TEAM_KEY;
  if (!key) return json({ error: "Team library is not set up. Add TEAM_KEY in Netlify environment variables." }, 503);
  if (req.headers.get("x-team-key") !== key) return json({ error: "Wrong team key." }, 401);
  const store = getStore({ name: "hydro-projects", consistency: "strong" });

  if (req.method === "GET") {
    const { blobs } = await store.list();
    const items = (await Promise.all(blobs.map((b) => store.get(b.key, { type: "json" })))).filter(Boolean);
    items.sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt)));
    return json({ items });
  }
  if (req.method === "POST") {
    let rec;
    try { rec = (await req.json()).record; } catch { return json({ error: "Bad request" }, 400); }
    if (!rec || !rec.id || !/^[a-z0-9-]{6,64}$/i.test(rec.id)) return json({ error: "Record needs an id." }, 400);
    const size = JSON.stringify(rec).length;
    if (size > 2_000_000) return json({ error: "Record too large." }, 413);
    await store.setJSON(rec.id, { ...rec, savedAt: new Date().toISOString() });
    return json({ ok: true, id: rec.id });
  }
  if (req.method === "DELETE") {
    const id = new URL(req.url).searchParams.get("id");
    if (!id) return json({ error: "Missing id" }, 400);
    await store.delete(id);
    return json({ ok: true });
  }
  return json({ error: "Method not allowed" }, 405);
};
