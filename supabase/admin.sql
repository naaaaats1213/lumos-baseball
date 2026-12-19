-- 管理者を指定する（会員登録をしたあとに、SQL Editor で 1 回だけ実行する）
-- 'ここにメールアドレス' を、管理者にする人のメールアドレスに書き換えてから Run する
update members set is_admin = true where email = 'ここにメールアドレス';
select member_no, name, email, is_admin from members where is_admin;
