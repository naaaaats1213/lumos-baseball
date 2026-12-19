// Supabase の接続先（公開してよい値だけを書く）
// url：Supabase の Project URL、key：Publishable key（sb_publishable_…）
// Secret key（sb_secret_…）・service_role key・データベースのパスワードは、絶対にここに書かない
// デモ（GitHub Pages：*.github.io）で開いたときは、本番とは別のデモ専用の環境につなぐ
(function () {
  const PROD = { url: 'https://biqdgklwcoyxvvuzvyyj.supabase.co', key: 'sb_publishable_6mKsJxkBFfEy37wSfrDmHQ_avNG4Bzy' };
  const DEMO = { url: 'https://auiycpovwmmjztpabrff.supabase.co', key: 'sb_publishable_0sZmHMWduQ-shEZWYaGbEw_8w3VT8zx', demo: true };
  const isDemo = /\.github\.io$/.test(location.hostname) || (location.hostname === 'localhost' && /[?&]demo=/.test(location.search + ';' + (sessionStorage.getItem('lz_demo_local') || '')));
  window.LUMOS_CONFIG = isDemo ? DEMO : PROD;
})();
