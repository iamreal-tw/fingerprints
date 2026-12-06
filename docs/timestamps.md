# 指紋的時間戳記

OpenTimestamps 證明可用來核對某天的指紋在比特幣區塊形成前就已存在。每份證明對應指紋檔的一整行，包含結尾的換行。這一行的指紋代表截至當時的證明紀錄及其順序。

## 核對已升級的時間戳記

準備要核對的日期在 `fingerprints.jsonl` 的那一行、`timestamps/DATE.jsonl.ots`，以及已同步的本機 Bitcoin Core 節點。節點根據驗證過的比特幣主網鏈提供區塊頭。兩個檔案應從同一個分支取得，試跑資料使用 `ots-trial`。

在這個程式庫中用 Python 3.12 和 uv 執行以下指令。將 `2026-12-06` 換成要核對的日期。

```sh
day=2026-12-06
sed -n '/^{"date":"'"$day"'",/p' fingerprints.jsonl > "$day.jsonl"
uv sync --locked --no-build --python 3.12
uv run --no-sync ots --no-cache --no-default-whitelist verify \
  -f "$day.jsonl" "timestamps/$day.jsonl.ots"
```

驗證通過時，工具會列出區塊和時間。區塊時間是指紋已經存在的約略最晚時間，精度約為數小時。證明只核對這一行是否已存在，無法判定由誰發布，也無法排除同一天有不同的指紋取得時間戳記。你可以保存公開指紋檔的版本，以便檢查同一天的內容是否不同。[指紋檔規格](https://github.com/iamreal-tw/iamreal/blob/main/spec/record.md#timestamping-a-fingerprint-line)

## 執行排程

在 GitHub Actions 開啟 **Copy fingerprints**，選擇 `main` 後執行 `trial`，即可手動跑一次試跑排程。選擇 `trial-upgrade-example` 可對 OpenTimestamps 官方的公開範例執行升級，結果留在工作流程的執行紀錄。試跑驗收後，移除 `copy-fingerprints.yml` 中試跑的 cron，再啟用正式的 cron。正式排程會在台灣時間 00:23 執行。

日曆伺服器只會收到加過亂數的雜湊，升級完成後可以離線核對。如果蓋戳、升級或下載失敗，工作流程會公開失敗，該次不提交。之後的排程會繼續複製漏掉的指紋行，但只替執行當天的指紋加上時間戳記。尚未升級的戳仍依賴日曆伺服器。

在本機執行測試時，用以下指令核對指紋行的原始位元組，以及蓋戳與升級失敗時的結束代碼。測試不會連線至日曆伺服器。

```sh
python3 -m unittest -v test_timestamp_fingerprints.py
```
