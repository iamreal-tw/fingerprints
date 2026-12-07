# 測試指紋檔交接手冊

由指紋庫維護者執行 GitHub 步驟，由島民證明維護者切換測試網站。兩邊先約定清空測試證明紀錄的台灣日期。清空後第一次公布預計在部署後的第一個台灣午夜。以測試資料網域實際公布的第一行日期為準，將清空日期、第一行日期、封存分支和起始提交記在交接 PR。配合 [iamreal #1279](https://github.com/iamreal-tw/iamreal/pull/1279) 和 [#1285](https://github.com/iamreal-tw/iamreal/pull/1285)。

以下指令在 `iamreal-tw/fingerprints` 的工作副本執行。使用同一個 shell，遇到檢查失敗先停止交接。請在正式排程啟用前安排這次交接。

## 1. 暫停試跑並封存現有資料

指紋庫維護者先停用 `Copy fingerprints`，等執行中的工作全部結束，並告知其他維護者暫停手動執行。確認工作流程顯示 `disabled_manually`，近期執行都顯示 `completed`，才擷取 `ots-trial` 的最新提交。

```sh
repo=iamreal-tw/fingerprints
gh workflow disable copy-fingerprints.yml -R "$repo"
gh api "repos/$repo/actions/workflows/copy-fingerprints.yml" --jq .state
gh run list -R "$repo" --workflow copy-fingerprints.yml \
  --json databaseId,status,conclusion,url
```

輸入已約定的清空日期（`YYYY-MM-DD`），以舊分支當下的提交建立封存分支。確認封存分支指向同一個提交。該提交保留 `fingerprints.jsonl`、`timestamps/` 下的原始行和 `.ots` 憑證，以及可讀取三欄格式的檢查器。當時尚未升級的憑證仍可能需要日曆伺服器才能升級。

```sh
read -r cutover_date
archive="archive/ots-trial-before-$cutover_date"
git fetch origin
old_tip=$(git rev-parse origin/ots-trial)
git ls-tree -r --name-only "$old_tip" -- fingerprints.jsonl timestamps/
git push origin "${old_tip}:refs/heads/$archive"
git fetch origin
test "$(git rev-parse "origin/$archive")" = "$old_tip"
```

## 2. 準備新分支和排程

指紋庫維護者核准並合併五欄檢查器及抄錄遮蔽紀錄的 PR。確認 `main` 的 `fingerprints.jsonl` 和 `redactions.jsonl` 都是空檔，且樹中沒有 `timestamps/`，以該提交為 `ots-trial-redactions` 的起點。

```sh
git fetch origin
baseline=$(git rev-parse origin/main)
test "$(git cat-file -s "${baseline}:fingerprints.jsonl")" = 0
test "$(git cat-file -s "${baseline}:redactions.jsonl")" = 0
test -z "$(git ls-tree -r --name-only "$baseline" -- timestamps/)"
git push origin "${baseline}:refs/heads/ots-trial-redactions"
git fetch origin
test "$(git rev-parse origin/ots-trial-redactions)" = "$baseline"
```

由指紋庫維護者另開並合併排程接線的 PR。在 `.github/workflows/copy-fingerprints.yml` 中，將 `DATA_BRANCH` 給試跑使用的 `ots-trial` 改成 `ots-trial-redactions`，並將下載分流的 `trial:ots-trial)` 改成 `trial:ots-trial-redactions)`，同步更新試跑 cron 的註解。保留 `27 16 * * *`、測試資料網域、`production:main` 和檢查器所用的 `data/fingerprints.jsonl`、`data/redactions.jsonl`。確認 `main` 上的工作流程只有試跑模式會選新分支，工作流程此時仍停用。

## 3. 驗證新版基線並恢復試跑

島民證明維護者依[清空測試的證明紀錄](https://github.com/iamreal-tw/iamreal/blob/main/worker/docs/clear-test-proof-log.md)部署並核對測試資料。第一個台灣午夜過後，確認測試資料網域的指紋檔只有一行，日期及筆數對上清空後的新紀錄，並依該手冊完成獨立驗證。正式資料網域繼續使用自己的證明紀錄及指紋檔。

指紋庫維護者把已核對的第一行日期填入下列指令，在本機用新分支的空檔進行試跑檢查，再用舊分支的指紋檔確認它會被前綴檢查擋下。第二次檢查預期以 `Download changed or removed saved lines.` 結束。若新檔未通過第一個檢查、日期不符，或仍能接在舊檔後面，先保留暫停狀態並查明原因。

```sh
read -r first_date
scratch=$(mktemp -d)
git fetch origin
git show origin/main:check-fingerprints.mjs > "$scratch/check-fingerprints.mjs"
git show "${copied}:fingerprints.jsonl" > "$scratch/new-saved.jsonl"
git show "origin/${archive}:fingerprints.jsonl" > "$scratch/old-saved.jsonl"
curl --disable --fail --silent --show-error --proto '=https' --max-time 60 \
  --output "$scratch/downloaded.jsonl" \
  https://test-data.iamreal.tw/proof-log/fingerprints.jsonl
node "$scratch/check-fingerprints.mjs" "$scratch/new-saved.jsonl" "$scratch/downloaded.jsonl"
test "$(wc -l < "$scratch/downloaded.jsonl" | tr -d '[:space:]')" = 1
grep -q "^{\"date\":\"$first_date\"," "$scratch/downloaded.jsonl"
node "$scratch/check-fingerprints.mjs" "$scratch/old-saved.jsonl" "$scratch/downloaded.jsonl"
```

核對後，指紋庫維護者用 `gh workflow enable copy-fingerprints.yml -R "$repo"` 恢復試跑，確認狀態為 `active`，再等待 00:27 的排程。若已錯過當天的排程，下次成功執行仍會複製缺少的指紋行。時間戳記只會蓋在實際執行的台灣日期那一行，較早的行因此可能沒有時間戳記。

## 4. 核對首跑

指紋庫維護者用 `gh run list -R "$repo" --workflow copy-fingerprints.yml --event schedule` 確認首跑成功。填入成功執行所用的台灣日期，核對 `ots-trial-redactions` 的新提交、完整的新指紋檔、已固定的遮蔽紀錄和該日的 `.ots`。用同一提交的指紋檔逐日核對遮蔽紀錄的雜湊，並確認檔案只有最新指紋行固定的前 N 行。N 為零時應是空檔。當日原始行須與新版指紋檔中的對應行相同。剛產生的 `.ots` 可能尚待升級，升級後可依[時間戳記核對方式](timestamps.md#核對已升級的時間戳記)驗證。

```sh
read -r stamped_date
git fetch origin
copied=$(git rev-parse origin/ots-trial-redactions)
git log --oneline "$baseline..$copied"
git show origin/main:check-redactions.mjs > "$scratch/check-redactions.mjs"
git show "${copied}:fingerprints.jsonl" > "$scratch/copied.jsonl"
node "$scratch/check-fingerprints.mjs" "$scratch/downloaded.jsonl" "$scratch/copied.jsonl"
git show "${copied}:redactions.jsonl" > "$scratch/copied-redactions.jsonl"
git show "${baseline}:redactions.jsonl" > "$scratch/empty-redactions.jsonl"
node "$scratch/check-redactions.mjs" "$scratch/empty-redactions.jsonl" "$scratch/copied-redactions.jsonl" \
  "$scratch/copied.jsonl" "$scratch/checked-redactions.jsonl"
cmp "$scratch/copied-redactions.jsonl" "$scratch/checked-redactions.jsonl"
grep "^{\"date\":\"$stamped_date\"," "$scratch/copied.jsonl" > "$scratch/copied-line.jsonl"
git show "${copied}:timestamps/$stamped_date.jsonl" > "$scratch/stamped-line.jsonl"
cmp "$scratch/copied-line.jsonl" "$scratch/stamped-line.jsonl"
git cat-file -e "${copied}:timestamps/$stamped_date.jsonl.ots"
test "$(git rev-parse "origin/$archive")" = "$old_tip"
test "$(git rev-parse origin/ots-trial)" = "$old_tip"
git diff --exit-code "$baseline" origin/main -- fingerprints.jsonl redactions.jsonl timestamps/
```

若首跑失敗，從 GitHub Actions 執行紀錄確認是下載、格式、遮蔽紀錄雜湊、前綴檢查或時間戳記出錯。維護者可暫停試跑，保留封存分支和新分支已接收的資料，修正來源或排程後再驗證。正式排程啟用時，以 `main` 的指紋檔和遮蔽紀錄開始做位元組前綴檢查。
