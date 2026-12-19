# LUMOS 野球アプリ

大分県の社会人野球チームの会員アプリです。BASELINE（三和酒類 野球部のチーム運営アプリ）のスコア記録・集計を引き継ぎ、複数のチームで使えるようにしています。

- 本番：https://lumos-baseball.pages.dev （Cloudflare Pages。main に入れると自動で反映）
- デモ：https://naaaaats1213.github.io/lumos-baseball/ （GitHub Pages）
- 画面はこのリポジトリのファイルをそのまま公開（ビルドなし）
- ログイン・データ：Supabase（メールアドレス＋数字4桁のパスワード。メールでの確認は新規登録とパスワードの再設定のときだけ）

## できること

| 画面 | 内容 |
| --- | --- |
| 会員登録 | メールアドレスの確認（コード）→ チーム（LUMOSの管理者が登録したもの）→ 名前・読み → 立場（選手（現役）・選手（OB）・応援者）→ 数字4桁のパスワード。名簿に同じ名前の選手がひとりだけいれば自動で紐付け |
| ログイン | メールアドレス＋数字4桁。5回まちがえると15分、続けて10回でメールでの再設定まで止まる。照合はサーバー（Edge Function `pin-login`）だけが行う |
| マイページ | パスワードの変更、名簿の選手との紐付けの選び直し、非公開設定 |
| 会員証 | 会員番号・名前・チーム・立場。店でクーポンを使うときに見せる |
| 試合 | BASELINE のスコア記録・試合の経過・集計・レポート（PDF・Excel）。チームごとにデータを分けて保存 |
| クーポン | 試合を確定すると、条件（勝利・本塁打など）に合った会員にクーポンが届く。店で「使用済み」にする |
| 練習試合 | 募集を出す → 他チームが申し込む → 受けると成立（成立クーポンも出せる） |
| グラウンド・練習場所 | 場所の登録と、日ごとの予約済み・空きあり・使いたいの情報 |
| 非公開設定 | チームごとに「試合のスコア」「選手名・背番号」を他チームに見せるかどうか。LUMOSの管理者は常にすべて見られる |
| LUMOS 管理 | チーム・会員・クーポンの出し方・店舗・発行したクーポンの管理 |
| 店舗 | 会員番号でクーポンを確認し、使用済みにする。お客さまに送るメールの差出人の変更を依頼する |
| 開発者メニュー（Halo） | 差出人の変更依頼の対応（受付 → 設定 → デモで確認 → 連絡）、店舗に出す連絡先の設定 |

## 立場と権限

| 立場 | できること |
| --- | --- |
| LUMOSの管理者 | すべて（チーム・会員・クーポンの出し方・店舗の設定、全チームの記録の閲覧） |
| チームの代表 | 自チームのスコアの確定・修正、クーポンの発行、非公開設定 |
| 選手（現役・OB） | 自チームの記録の入力、練習試合の募集・申し込み |
| 応援者 | 自チームの記録を見る（変更はできない）、応援者向けクーポンを受け取る |
| 店舗スタッフ | クーポンを使用済みにする、差出人の変更を依頼する |
| Halo担当者 | 差出人の変更依頼への対応。SQLでのみ指定（`is_developer`） |

権限は Supabase の行ごとの権限（RLS）と関数で守っており、画面を経由しない操作でも同じ制限がかかります。

## 初めて公開するときの手順

### 1. Supabase

1. プロジェクトを作る（地域は Tokyo）
2. 「SQL Editor」で `supabase/schema.sql` の全文を貼り付けて Run する（何度実行しても同じ状態になります）
3. 「Authentication › Sign In / Providers › Email」で Email を有効にする
4. 「Authentication › Emails › SMTP Settings」で送信元を設定する（今は nats1natts@gmail.com・smtp.gmail.com・465・Gmailのアプリパスワード）。ひな形の編集にはこれが必要
5. 「Authentication › Emails › Templates」の **Magic link** と **Confirm sign up** を、件名「LUMOS 確認コード」、本文にコード `{{ .Token }}` を入れたものにする
6. 「Authentication › Rate Limits」でメールの送信上限を 100通／時 にする
7. Edge Function `pin-login`（`supabase/functions/pin-login/index.ts`）を、JWTの確認なし（verify_jwt=false）で公開する。サーバーの鍵は自動で入るので設定は不要
8. 「Authentication › URL Configuration」の Site URL に GitHub Pages のURLを入れる
9. 「Project Settings › API」の Project URL と anon（publishable）key を `js/config.js` に書く

### 2. GitHub Pages

1. このリポジトリを Public にする
2. 「Settings › Pages」で Branch を `main`、フォルダを `/ (root)` にして保存

### 3. 最初の管理者

1. 公開したアプリで会員登録をする
2. Supabase の「SQL Editor」で `supabase/admin.sql` のメールアドレスを書き換えて Run する
3. アプリを開き直すと、マイページに「LUMOS 管理」が出る

### 4. 管理者がすること

1. LUMOS 管理 › チームを追加（会員登録の画面に出るチーム）
2. 会員の「編集」で、各チームの代表と店舗スタッフを指定
3. クーポンの出し方を追加（条件・受け取る人・内容・期限・使える店）

## ファイル

| ファイル | 内容 |
| --- | --- |
| `index.html` | 画面の入口 |
| `js/config.js` | Supabase の接続先（公開してよい値だけ） |
| `js/sb.js` | BASELINE の通信（/api/...）を Supabase に置き換える部分 |
| `js/lumos.js` | LUMOS の画面（ログイン・会員登録・会員証・クーポン・練習試合・グラウンド・マイページ・管理・店舗） |
| `js/engine.js` ほか `js/v-*.js` | BASELINE から引き継いだスコア記録・集計の画面 |
| `supabase/schema.sql` | テーブル・権限・関数 |
| `supabase/admin.sql` | 管理者の指定 |
| `supabase/functions/pin-login/index.ts` | 4桁パスワードの照合とログイン用トークンの発行（Edge Function） |
| `supabase/test_*.sql` | 権限のテスト（ローカルの PostgreSQL で実行） |

## 注意

- Gmailのアプリパスワード・`service_role` key・Secret key とデータベースのパスワードは、`js/config.js` を含め、このリポジトリに絶対に書かないこと
- Supabase の無料プランの標準メールは、1時間に送れる数が少ない。会員が増えたら、メール送信サービス（SMTP）の設定が必要［要確認］
