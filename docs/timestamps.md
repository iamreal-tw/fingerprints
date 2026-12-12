# 指紋的時間戳記

OpenTimestamps 證明可用來核對某天的指紋在比特幣區塊形成前就已存在。每份證明對應指紋檔的一整行，包含結尾的換行。這一行的指紋代表截至當時的證明紀錄及其順序。

## 核對已升級的時間戳記

從同一個分支取得 `fingerprints.jsonl` 和指定日期的時間戳記 `timestamps/DATE.jsonl.ots`。核對試跑資料時，請依[測試指紋檔的格式交接](../README.md#測試指紋檔的格式交接)選擇分支。核對時也需要已同步的本機 Bitcoin Core 節點，以取得經驗證的比特幣主網區塊頭。

在這個程式庫中用 Python 3.12 和 uv 執行以下指令。將 `2026-12-06` 換成要核對的日期。

```sh
day=2026-12-06
sed -n '/^{"date":"'"$day"'",/p' fingerprints.jsonl > "$day.jsonl"
uv sync --locked --no-build --python 3.12
uv run --no-sync ots --no-cache --no-default-whitelist verify \
  -f "$day.jsonl" "timestamps/$day.jsonl.ots"
```

驗證通過時，工具會列出區塊高度和日期。若要查區塊頭的時間，將 `HEIGHT` 換成工具列出的高度，執行 `bitcoin-cli getblockheader "$(bitcoin-cli getblockhash HEIGHT)"` 並查看 `time` 欄位。區塊時間是指紋已經存在的約略最晚時間，精度約為數小時。證明只核對這一行是否已存在，無法判定由誰發布，也無法排除同一天有不同的指紋取得時間戳記。你可以保存公開指紋檔的版本，以便檢查同一天的內容是否不同。[指紋檔規格](https://github.com/iamreal-tw/iamreal/blob/main/spec/record.md#timestamping-a-fingerprint-line)

## 執行排程

在 GitHub Actions 開啟 **Copy fingerprints**，選擇 `main` 後執行 `trial`，即可手動執行一次試跑。選擇 `trial-upgrade-example` 可對 OpenTimestamps 官方的公開範例執行升級，結果留在工作流程的執行紀錄。試跑驗收後，移除 `copy-fingerprints.yml` 中試跑的 cron，再啟用正式的 cron。正式排程會在台灣時間 00:23 執行。

工作流程傳送至日曆伺服器的指紋資料，只有加上亂數後計算的雜湊值。時間戳記升級完成後，可以離線核對。如果加上時間戳記、升級或下載失敗，公開執行紀錄會顯示失敗，工作流程也不會提交這次更新。下一次成功執行時，工作流程仍會複製先前未提交的指紋行，但只會為執行當天的指紋加上時間戳記。尚未升級的時間戳記仍依賴日曆伺服器。

在本機執行測試時，用以下指令核對指紋行的原始位元組，以及蓋戳與升級失敗時的結束代碼。測試不會連線至日曆伺服器。

```sh
python3 -m unittest -v test_timestamp_fingerprints.py
```
