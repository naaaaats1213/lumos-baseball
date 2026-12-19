// LUMOS 野球アプリ（デモ環境専用）：URLを開くだけで、デモの3人のどれかとしてログインする
// 本番の環境には置かない。デモの3人以外のアドレスでは何もしない
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const PERSONAS: Record<string, string> = {
  player: 'player-a@demo.lumos-baseball.example',
  supporter: 'supporter-b@demo.lumos-baseball.example',
  store: 'store-c@demo.lumos-baseball.example',
};
function serverKey(): string {
  const keys = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (keys) { try { const k = JSON.parse(keys); if (k && k.default) return k.default; } catch (_) { /* 下へ */ } }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
}
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  let body: { persona?: unknown } = {};
  try { body = await req.json(); } catch (_) { /* 空 */ }
  const email = PERSONAS[String(body.persona ?? '')];
  if (!email) return json({ result: 'bad_request' }, 400);
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, serverKey(), { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email });
  if (error || !data?.properties?.hashed_token) { console.error('generateLink', error && error.message); return json({ result: 'server' }, 500); }
  return json({ result: 'ok', token_hash: data.properties.hashed_token });
});
