# デモ環境（GitHub Pages 用）

- 画面：https://naaaaats1213.github.io/lumos-baseball/ （`*.github.io` で開くと、`js/config.js` がデモ専用の Supabase につなぐ）
- Supabase：lumos-baseball-demo（本番とは別。架空のデータだけ）
- URLを開くだけで入れる：`?demo=player`（選手A）・`?demo=supporter`（応援者B）・`?demo=store`（店舗担当者C）
  - Edge Function `demo-login`（デモ環境だけに置く。決まった3人のアドレス以外は何もしない）
- 毎日 0:05（日本時間）に `demo_reset()` で、試合の日付・クーポン・練習試合・名前などを初めの状態に戻す（pg_cron）
