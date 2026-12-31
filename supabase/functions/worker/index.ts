// Background work called by the database only: Web Push delivery and storage clean-up.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const secret = async (k: string, v?: string) => (await db.rpc("svc_secret", v ? { k, v } : { k })).data as string | null;

async function vapid() {
  let pub = await secret("vapid_public"), priv = await secret("vapid_private");
  if (!pub || !priv) {
    const k = webpush.generateVAPIDKeys();
    priv = await secret("vapid_private", k.privateKey);
    pub = await secret("vapid_public", k.publicKey);
  }
  return { subject: Deno.env.get("SITE_URL") ?? "https://majhoul.vercel.app", publicKey: pub!, privateKey: priv! };
}

type P = { name?: string; post_id?: number; conv_id?: string; code?: string; ar?: string; fr?: string };
const T: Record<string, (n: string) => [string, string]> = {
  like: (n) => [`${n} أُعجب بمشاركتك`, `${n} a aimé votre publication`],
  comment: (n) => [`${n} علّق على منشورك`, `${n} a commenté votre publication`],
  reply: (n) => [`${n} ردّ على تعليقك`, `${n} a répondu à votre commentaire`],
  repost: (n) => [`${n} أعاد نشر منشورك`, `${n} a republié votre publication`],
  follow: (n) => [`${n} بدأ متابعتك`, `${n} s'est abonné à vous`],
  mention: (n) => [`${n} أشار إليك`, `${n} vous a mentionné`],
  message: (n) => [`رسالة جديدة من ${n}`, `Nouveau message de ${n}`],
  message_request: (n) => [`${n} يريد مراسلتك`, `${n} souhaite vous écrire`],
  group_invite: (n) => [`${n} دعاك إلى مجموعة`, `${n} vous invite dans un groupe`],
  join_request: (n) => [`${n} طلب الانضمام إلى مجموعتك`, `${n} demande à rejoindre votre groupe`],
  join_approved: () => ["قُبل طلب انضمامك", "Votre demande d'adhésion est acceptée"],
  ask: () => ["وصلك سؤال مجهول", "Vous avez reçu une question anonyme"],
  answer: (n) => [`${n} أجاب عن سؤالك`, `${n} a répondu à votre question`],
  helpful: () => ["اختير تعليقك كإجابة مفيدة", "Votre commentaire a été jugé utile"],
  admin: () => ["إشعار من إدارة مجهول", "Message de l'équipe Majhoul"],
};

Deno.serve(async (req) => {
  const key = await secret("worker_key");
  if (!key || req.headers.get("x-worker-key") !== key) return new Response("forbidden", { status: 403 });
  const b = await req.json();
  if (b.task === "init") return Response.json({ public: (await vapid()).publicKey });
  if (b.task === "files") {
    const { data } = await db.rpc("svc_trash");
    const rows = (data ?? []) as { id: number; bucket: string; path: string }[];
    for (const bucket of ["media", "chat"]) {
      const mine = rows.filter((r) => r.bucket === bucket);
      if (!mine.length) continue;
      const { error } = await db.storage.from(bucket).remove(mine.map((r) => r.path));
      if (!error) await db.rpc("svc_trash_done", { ids: mine.map((r) => r.id) });
    }
    return Response.json({ files: rows.length });
  }
  if (b.task === "push") {
    const { data } = await db.rpc("svc_push_subs", { p_user: b.user_id });
    const fr = data?.lang === "fr";
    const p = (b.payload ?? {}) as P;
    const body = (T[b.type] ?? T.admin)(p.name ?? (fr ? "Quelqu'un" : "أحدهم"))[fr ? 1 : 0];
    const url = p.conv_id ? `/messages/${p.conv_id}` : p.post_id ? `/post/${p.post_id}` : b.type === "ask" ? "/inbox" : "/notifications";
    const v = await vapid();
    await Promise.all((data?.subs ?? []).map(async (s: webpush.PushSubscription) => {
      const r = webpush.generateRequestDetails(s, JSON.stringify({ title: fr ? "Majhoul" : "مجهول", body, url, tag: p.conv_id ?? b.type }), { vapidDetails: v, TTL: 86400 });
      const res = await fetch(r.endpoint, { method: r.method, headers: r.headers as HeadersInit, body: r.body });
      await res.body?.cancel();
      if (res.status === 404 || res.status === 410) await db.rpc("svc_push_gone", { p_endpoint: s.endpoint });
    }));
    return Response.json({ ok: true });
  }
  return new Response("bad request", { status: 400 });
});
