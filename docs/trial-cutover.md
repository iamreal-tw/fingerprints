# 測試指紋檔交接手冊

由指紋庫維護者執行 GitHub 步驟，由島民證明維護者切換測試網站。兩邊先約定清空測試證明紀錄的台灣日期。清空後第一次公布預計在部署後的第一個台灣午夜。以測試資料網域實際公布的第一行日期為準，將清空日期、第一行日期、封存分支和起始提交記在交接 PR。配合 [iamreal #1279](https://github.com/iamreal-tw/iamreal/pull/1279) 和 [#1285](https://github.com/iamreal-tw/iamreal/pull/1285)。

請在正式排程啟用前安排這次交接。在 `iamreal-tw/fingerprints` 的工作副本另開 Bash（`bash --noprofile --norc`），在同一個 Bash 內逐段執行。如果檢查失敗，Bash 會結束。先查明原因，再從已核對的狀態接續交接。

## 1. 暫停試跑並封存現有資料

指紋庫維護者先停用 `Copy fingerprints`。島民證明維護者依[測試指紋換代](https://github.com/iamreal-tw/iamreal/blob/main/worker/docs/offsite-copy.md#測試指紋換代)暫停測試副本排程。告知其他維護者暫停手動執行，等兩邊在途工作都結束，才擷取 `ots-trial` 的最新提交。下面的查詢會列出尚未完成的指紋庫工作。清單為空才繼續。

```sh
set -euo pipefail
repo=iamreal-tw/fingerprints
origin_pattern='^(https://github\.com/|git@github\.com:|ssh://git@github\.com/)iamreal-tw/fingerprints(\.git)?$'
date_pattern='^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
fetch_urls=$(git remote get-url --all origin)
push_urls=$(git remote get-url --push --all origin)
if ! [[ "$fetch_urls" =~ $origin_pattern && "$push_urls" =~ $origin_pattern ]]; then
  printf '%s\n' 'origin 的擷取和推送網址都須指向 iamreal-tw/fingerprints。' >&2
  exit 1
fi
gh workflow disable copy-fingerprints.yml -R "github.com/$repo"
state=$(gh api --hostname github.com "repos/$repo/actions/workflows/copy-fingerprints.yml" --jq .state)
test "$state" = disabled_manually
pending_runs=$(gh api --hostname github.com --paginate \
  "repos/$repo/actions/workflows/copy-fingerprints.yml/runs?per_page=100" \
  --jq '.workflow_runs[] | select(.status != "completed") | {id,status,html_url}')
printf '%s\n' "$pending_runs"
test -z "$pending_runs"
```

輸入已約定的清空日期（`YYYY-MM-DD`），以舊分支當下的提交建立封存分支。確認封存分支指向同一個提交。該提交保留 `fingerprints.jsonl`、`timestamps/` 下的原始行和 `.ots` 憑證，以及可讀取三欄格式的檢查器。當時尚未升級的憑證仍可能需要日曆伺服器才能升級。兩次推送都用空的預期值（`--force-with-lease=<ref>:`），只有分支還不存在才能寫入。

```sh
read -r cutover_date
[[ "$cutover_date" =~ $date_pattern ]] || exit 1
archive="archive/ots-trial-before-$cutover_date"
git fetch origin refs/heads/ots-trial
old_tip=$(git rev-parse --verify 'FETCH_HEAD^{commit}')
old_size=$(git cat-file -s "${old_tip}:fingerprints.jsonl")
test "$old_size" -gt 0
git ls-tree -r --name-only "$old_tip" -- fingerprints.jsonl timestamps/
git push --no-mirror --no-follow-tags --force-with-lease="refs/heads/$archive:" \
  origin "${old_tip}:refs/heads/$archive"
git fetch origin "refs/heads/$archive"
archive_tip=$(git rev-parse --verify 'FETCH_HEAD^{commit}')
test "$archive_tip" = "$old_tip"
```

## 2. 準備新分支和排程

指紋庫維護者核准並合併五欄檢查器的 PR。確認 `main` 的指紋檔是空檔，且樹中沒有 `timestamps/`，以該提交為 `ots-trial-redactions` 的起點。

```sh
git fetch origin refs/heads/main
baseline=$(git rev-parse --verify 'FETCH_HEAD^{commit}')
checker_merge=$(gh pr view 1 -R "github.com/$repo" --json state,mergeCommit \
  --jq 'select(.state == "MERGED") | .mergeCommit.oid')
test -n "$checker_merge"
git merge-base --is-ancestor "$checker_merge" "$baseline"
fingerprint_size=$(git cat-file -s "${baseline}:fingerprints.jsonl")
test "$fingerprint_size" = 0
timestamps_entry=$(git ls-tree "$baseline" -- timestamps)
test -z "$timestamps_entry"
git push --no-mirror --no-follow-tags --force-with-lease=refs/heads/ots-trial-redactions: \
  origin "${baseline}:refs/heads/ots-trial-redactions"
git fetch origin refs/heads/ots-trial-redactions
trial_tip=$(git rev-parse --verify 'FETCH_HEAD^{commit}')
test "$trial_tip" = "$baseline"
```

由指紋庫維護者另開並合併排程接線的 PR。在 `.github/workflows/copy-fingerprints.yml` 中，將 `DATA_BRANCH` 給試跑使用的 `ots-trial` 改成 `ots-trial-redactions`，並將下載分流的 `trial:ots-trial)` 改成 `trial:ots-trial-redactions)`，同步更新試跑 cron 的註解。保留 `27 16 * * *`、測試資料網域、`production:main` 和檢查器所用的 `data/fingerprints.jsonl`。確認 `main` 上的工作流程只有試跑模式會選新分支，工作流程此時仍停用。

## 3. 驗證新版基線並恢復試跑

島民證明維護者依[清空測試的證明紀錄](https://github.com/iamreal-tw/iamreal/blob/main/worker/docs/clear-test-proof-log.md)部署並核對測試資料，並依[測試副本手冊](https://github.com/iamreal-tw/iamreal/blob/main/worker/docs/offsite-copy.md#測試指紋換代)切換測試副本。確認主庫 `offsite-copy.yml` 的 `TEST_FINGERPRINT_BRANCH` 也是 `ots-trial-redactions`。第一個台灣午夜過後，兩邊核對測試資料網域的指紋檔只有一行，日期、筆數及遮蔽前綴都對上清空後的新紀錄，並依清空手冊完成獨立驗證。正式資料網域繼續使用自己的證明紀錄及指紋檔。

指紋庫維護者把已核對的第一行日期填入下列指令，在本機用新分支的空檔進行試跑檢查，再用舊分支的指紋檔確認它會被前綴檢查擋下。第二次檢查預期以 `Download changed or removed saved lines.` 結束。若新檔未通過第一個檢查、日期不符，或仍能接在舊檔後面，先保留暫停狀態並查明原因。

```sh
read -r first_date
[[ "$first_date" =~ $date_pattern ]] || exit 1
scratch=$(mktemp -d)
git fetch origin refs/heads/main refs/heads/ots-trial-redactions "refs/heads/$archive"
git show origin/main:check-fingerprints.mjs > "$scratch/check-fingerprints.mjs"
git show origin/ots-trial-redactions:fingerprints.jsonl > "$scratch/new-saved.jsonl"
git show "origin/${archive}:fingerprints.jsonl" > "$scratch/old-saved.jsonl"
test ! -s "$scratch/new-saved.jsonl"
test -s "$scratch/old-saved.jsonl"
http_status=$(curl --disable --fail --silent --show-error --proto '=https' --max-time 60 \
  --output "$scratch/downloaded.jsonl" --write-out '%{response_code}' \
  https://test-data.iamreal.tw/proof-log/fingerprints.jsonl)
test "$http_status" = 200
node "$scratch/check-fingerprints.mjs" "$scratch/new-saved.jsonl" "$scratch/downloaded.jsonl"
test "$(wc -l < "$scratch/downloaded.jsonl" | tr -d '[:space:]')" = 1
grep -qF "{\"date\":\"$first_date\"," "$scratch/downloaded.jsonl"
if legacy_error=$(node "$scratch/check-fingerprints.mjs" "$scratch/old-saved.jsonl" "$scratch/downloaded.jsonl" 2>&1); then
  printf '%s\n' '舊指紋檔通過了新版的前綴檢查。' >&2
  exit 1
else
  legacy_status=$?
  printf '%s\n' "$legacy_error" >&2
  test "$legacy_status" = 1
  test "$legacy_error" = 'Download changed or removed saved lines.'
fi
```

核對後，指紋庫維護者用 `gh workflow enable copy-fingerprints.yml -R "github.com/$repo"` 恢復試跑，確認狀態為 `active`，再等待 00:27 的排程。島民證明維護者依測試副本手冊恢復排程。若已錯過當天的排程，下次成功執行仍會複製缺少的指紋行。時間戳記只會蓋在實際執行的台灣日期那一行，較早的行因此可能沒有時間戳記。

## 4. 核對首跑

指紋庫維護者用 `gh run list -R "github.com/$repo" --workflow copy-fingerprints.yml --event schedule --branch main` 確認切換後的首跑成功。填入成功執行所用的台灣日期，核對 `ots-trial-redactions` 的新提交、完整的新指紋檔和該日的 `.ots`。當日原始行須與新版指紋檔中的對應行相同。剛產生的 `.ots` 可能尚待升級，升級後可依[時間戳記核對方式](timestamps.md#核對已升級的時間戳記)驗證。兩邊在交接紀錄留下首次成功的提交與副本清單。

```sh
read -r stamped_date
[[ "$stamped_date" =~ $date_pattern ]] || exit 1
git fetch origin refs/heads/main refs/heads/ots-trial-redactions refs/heads/ots-trial "refs/heads/$archive"
copied_tip=$(git rev-parse --verify 'refs/remotes/origin/ots-trial-redactions^{commit}')
test "$copied_tip" != "$baseline"
git merge-base --is-ancestor "$baseline" "$copied_tip"
git log --oneline "$baseline..$copied_tip"
git show "${copied_tip}:fingerprints.jsonl" > "$scratch/copied.jsonl"
node "$scratch/check-fingerprints.mjs" "$scratch/downloaded.jsonl" "$scratch/copied.jsonl"
grep -F "{\"date\":\"$stamped_date\"," "$scratch/copied.jsonl" > "$scratch/copied-line.jsonl"
git show "${copied_tip}:timestamps/$stamped_date.jsonl" > "$scratch/stamped-line.jsonl"
cmp "$scratch/copied-line.jsonl" "$scratch/stamped-line.jsonl"
git cat-file -e "${copied_tip}:timestamps/$stamped_date.jsonl.ots"
test "$(git rev-parse --verify "refs/remotes/origin/$archive")" = "$old_tip"
test "$(git rev-parse --verify refs/remotes/origin/ots-trial)" = "$old_tip"
git diff --exit-code "$baseline" origin/main -- fingerprints.jsonl timestamps/
```

若首跑失敗，從 GitHub Actions 執行紀錄確認是下載、格式、前綴檢查或時間戳記出錯。維護者可暫停試跑，保留封存分支和新分支已接收的資料，修正來源或排程後再驗證。正式排程啟用時仍照 `main` 的現有資料做位元組前綴檢查。
