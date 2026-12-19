// メールアドレス＋4桁のパスワードでログインする（LUMOS 野球アプリ）
// 1. pin_verify（データベースの関数）でパスワードを照合する。まちがいの回数制限もここで行う
// 2. 合っていれば、ログイン用の使い捨てトークンを作って返す（メールは送らない）
// 3. アプリは返ってきたトークンで verifyOtp を呼び、ログインする
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

function serverKey(): string {
  const keys = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (keys) {
    try {
      const k = JSON.parse(keys);
      if (k && k.default) return k.default;
    } catch (_) { /* 下へ */ }
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ result: 'bad_request' }, 405);
  let body: { email?: unknown; pin?: unknown };
  try { body = await req.json(); } catch (_) { return json({ result: 'bad_request' }, 400); }
  const email = String(body.email ?? '').trim().toLowerCase();
  const pin = String(body.pin ?? '');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !/^[0-9]{4}$/.test(pin)) return json({ result: 'bad_request' }, 400);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, serverKey(), { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: r, error } = await admin.rpc('pin_verify', { p_email: email, p_pin: pin });
  if (error) { console.error('pin_verify', error.message); return json({ result: 'server' }, 500); }
  if (!r || r.result !== 'ok') return json({ result: r ? r.result : 'ng', until: r && r.until });

  const { data: link, error: e2 } = await admin.auth.admin.generateLink({ type: 'magiclink', email });
  if (e2 || !link?.properties?.hashed_token) { console.error('generateLink', e2 && e2.message); return json({ result: 'server' }, 500); }
  return json({ result: 'ok', token_hash: link.properties.hashed_token });
});
