# 證明紀錄指紋檔

這個程式庫保存島民證明正式網站公布的指紋檔，以及指紋檔已固定的遮蔽紀錄，供讀者比對指紋及取回遮蔽紀錄。指紋代表從第 1 筆到公布時最後一筆的證明紀錄，也涵蓋這些紀錄的順序。指紋檔每天最多新增一行，依序寫入台灣日期、紀錄筆數、指紋，以及當天固定的遮蔽紀錄行數和雜湊。

GitHub Actions 會在台灣時間午夜過後下載正式指紋檔，檢查檔案格式，並確認已保存的每一行都原樣保留在檔案開頭。接著，工作流程會核對遮蔽紀錄已固定的前綴。工作流程會為當天的指紋行加上 OpenTimestamps 時間戳記，若已有前一天的時間戳記，也會升級它。加上時間戳記或升級失敗時，排程會失敗，不提交這次更新。這些步驟成功後，工作流程會一併提交指紋檔、遮蔽紀錄及時間戳記。證明紀錄的獨立驗證另行執行。

正式排程自 2026-12-25 起啟用，排定每天台灣時間 00:23 執行，結果寫入 `main`。2026-12-17 至 2026-12-24 的指紋行在排程啟用前公布，筆數都是零，沒有時間戳記。[時間戳記的核對方式與排程說明](docs/timestamps.md)

[`ots-trial`](https://github.com/iamreal-tw/fingerprints/tree/ots-trial) 保存測試網站公布的舊格式指紋檔，以及工作流程產生的時間戳記。

## 如何比對你保存的指紋

1. 在你保存的指紋檔中，找到要檢查的日期。
2. 在這個程式庫的 [`fingerprints.jsonl`](fingerprints.jsonl) 找到同一天，逐字比對整行。若程式庫尚未收錄當天的指紋，請先確認複製工作是否已完成。
3. 如果同一天的內容不同，或 GitHub 的檔案缺少你保存的某一天，請保留你先前保存的版本，並記下兩份檔案的來源。若要用自己保存的指紋核對現在公布的證明紀錄，請依[獨立驗證說明](https://github.com/iamreal-tw/iamreal/blob/main/cmd/iamreal-verify/README.md#紀錄目錄)下載紀錄目錄，以你保存的指紋檔替換下載的 `fingerprints.jsonl`，再對本機的紀錄目錄執行驗證。請查看指紋檔的檢查結果。較早日期的卡片狀態檔可能已下架，工具會另外回報。

你可以另存指紋檔，或複製這個 Git 程式庫來保留你取得時的版本。每天公布的指紋檔可從[正式資料網域](https://data.iamreal.tw/proof-log/fingerprints.jsonl)下載。

## 指紋檔的 GitHub 版本能查出哪些變動

如果 Cloudflare 上已公布的指紋被修改或移除，GitHub 上保留的版本可以用來比對。你也可以從第 1 筆開始，取到保存的指紋所列的筆數，重新計算指紋並與保存的值比對。如果指紋不同，這段證明紀錄的內容或順序就有差異。當天尚未公布的紀錄還沒有納入指紋。

指紋檔的 GitHub 版本仍在維護者的 GitHub 組織內。維護者可以改寫 GitHub 上的提交歷史。如果 Cloudflare 與 GitHub 的指紋檔都遭到改寫，改寫後的內容仍會和其他人先前保存的版本不一致。若沒有人保存舊的指紋，維護者仍可以重新計算整份指紋檔並更新這兩處的檔案，讀者便無法從這兩份檔案查出先前的指紋。詳見 [ADR-0027](https://github.com/iamreal-tw/iamreal/blob/main/docs/adr/0027-public-files-on-data-subdomain.md)。

## 核對與復原遮蔽紀錄

這個程式庫保存遮蔽紀錄的前 N 行。N 是最新指紋行的 `redactions` 所列的行數。每行列出日期、遮蔽或恢復動作、紀錄序號、平台及原因，遮蔽行還列出事件種類。檔案不含帳號名稱或匿名編號。N 為零時，工作流程直接保存空檔。N 大於零時，工作流程會從同一資料網域下載完整的遮蔽紀錄，再核對並截取前 N 行。下載上限為 64 MiB，與獨立驗證工具相同。 [遮蔽紀錄](redactions.jsonl)

要核對某一天的遮蔽紀錄，請以你信任的指紋行為準。從該行讀取 `redactions` 所列的行數 N，取遮蔽紀錄的前 N 行，連同每行結尾的 LF 計算 SHA-256，與該行的 `redactions_hash` 比對。行數不足或雜湊不同都表示資料與該指紋行不符。超過 N 的行要等往後的指紋行納入後，才能用同樣的方法核對。若要一次核對指紋檔中的每一天，請從同一個提交取得 `fingerprints.jsonl` 和 `redactions.jsonl`，使用 Node.js 22 執行下列指令。

```sh
scratch=$(mktemp -d)
touch "$scratch/empty.jsonl"
node check-redactions.mjs "$scratch/empty.jsonl" redactions.jsonl fingerprints.jsonl "$scratch/checked.jsonl"
cmp redactions.jsonl "$scratch/checked.jsonl"
```

若資料網域和 Cloudflare 以外的副本上的遮蔽紀錄都缺少已固定的行，可以用上述方法核對這個程式庫的資料，再把原始位元組補回去。副本仍有部分前綴時，請先把指令的第一個參數換成副本的遮蔽紀錄，確認已有的位元組與要補回的前綴一致。請保留從這個程式庫取得的遮蔽紀錄供核對，並依〈帳號拿不回來〉手冊確認對應的證明紀錄，以及可能尚未固定的遮蔽。 [指紋檔與遮蔽紀錄規格](https://github.com/iamreal-tw/iamreal/blob/main/spec/record.md#the-published-proof-log) · [帳號拿不回來](https://github.com/iamreal-tw/iamreal/blob/main/docs/playbooks/recover-lost-account.md)

## 在本機檢查指紋檔

下載另一份指紋檔，將它存為 `downloaded.jsonl`。在這個程式庫的目錄，用 Node.js 22 執行以下指令即可檢查檔案格式及舊行是否原樣保留。

```sh
node check-fingerprints.mjs fingerprints.jsonl downloaded.jsonl
node --test check-fingerprints.test.mjs check-redactions.test.mjs
```

## 測試指紋檔的格式交接

測試網站清空證明紀錄後，`ots-trial` 保存的三欄指紋行會和新檔對不上。交接時會用帶日期的分支封存舊指紋檔、每日原始行和 OpenTimestamps 憑證。核對舊檔時，請使用封存分支內的檢查器和時間戳記。

新的試跑分支 `ots-trial-redactions` 從空的指紋檔開始，第一行是清空後首次公布的台灣日期。台灣時間 00:27 的試跑排程寫入這個分支，到正式排程啟用時停止。之後只有手動執行 `trial` 才會寫入這個分支。這個分支建立時還沒有保存遮蔽紀錄，工作流程第一次在這個分支保存遮蔽紀錄時，會從空檔開始核對。正式排程以 `main` 已保存的指紋檔和遮蔽紀錄核對位元組前綴。[維護者交接步驟](docs/trial-cutover.md)
