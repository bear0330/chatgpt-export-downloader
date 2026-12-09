(() => {
  "use strict";

  // 執行時輸入下載網址，不將私人簽章寫入原始碼。
  const raw = window.prompt("請貼上完整的 ChatGPT ZIP 下載網址：");
  if (raw === null || !raw.trim()) return;

  let DOWNLOAD_URL;
  try {
    const url = new URL(raw.trim());
    if (
      url.origin !== "https://chatgpt.com" ||
      url.pathname !== "/backend-api/estuary/content" ||
      !url.searchParams.get("id") ||
      url.username || url.password
    ) {
      throw new Error("無效的下載網址");
    }
    DOWNLOAD_URL = url.href;
  } catch (_) {
    window.alert("請貼上有效的 ChatGPT ZIP 完整下載網址。");
    return;
  }

  const CHUNK_SIZE = 32 * 1024 * 1024;
  const MAX_RETRIES = 5;
  const RETRY_DELAY = 3000;

  const sleep = ms =>
    new Promise(resolve => setTimeout(resolve, ms));

  const MiB = bytes =>
    (bytes / 1048576).toFixed(2);

  const existing = document.getElementById(
    "chatgpt-export-downloader"
  );
  if (existing) existing.remove();

  const panel = document.createElement("div");
  panel.id = "chatgpt-export-downloader";

  Object.assign(panel.style, {
    position: "fixed",
    top: "80px",
    right: "20px",
    zIndex: "2147483647",
    width: "320px",
    padding: "16px",
    borderRadius: "12px",
    background: "#202123",
    color: "#ffffff",
    fontFamily: "Arial, sans-serif",
    fontSize: "13px",
    boxShadow: "0 5px 25px #0008"
  });

  const heading = document.createElement("div");
  heading.textContent = "ChatGPT ZIP 下載器";
  heading.style.fontWeight = "bold";
  heading.style.fontSize = "16px";
  heading.style.marginBottom = "12px";

  const status = document.createElement("div");
  status.textContent = "準備就緒";
  status.style.whiteSpace = "pre-wrap";
  status.style.lineHeight = "1.6";
  status.style.marginBottom = "12px";

  const progress = document.createElement("progress");
  progress.max = 100;
  progress.value = 0;
  progress.style.width = "100%";
  progress.style.marginBottom = "12px";

  const button = document.createElement("button");
  button.textContent = "開始下載 / 選擇檔案續傳";

  Object.assign(button.style, {
    width: "100%",
    padding: "12px",
    background: "#10a37f",
    color: "#fff",
    border: "0",
    borderRadius: "8px",
    fontSize: "14px",
    cursor: "pointer"
  });

  panel.append(heading, status, progress, button);
  document.body.appendChild(panel);

  function update(message) {
    status.textContent = message;
    console.log("[ZIP Downloader]", message);
  }

  function getURL() {
    return DOWNLOAD_URL;
  }

  function parseRange(header) {
    const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(
      header || ""
    );
    if (!match) return null;

    return {
      start: Number(match[1]),
      end: Number(match[2]),
      total: Number(match[3])
    };
  }

  // 一次要求小區塊，避免單一長連線下載數 GB
  async function fetchChunk(url, start, end, totalExpected) {
    const response = await fetch(url, {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      headers: {
        Range: `bytes=${start}-${end}`
      }
    });

    if (response.status !== 206) {
      await response.body?.cancel();

      throw new Error(
        `HTTP ${response.status}：伺服器未正確支援分段下載`
      );
    }

    const range = parseRange(
      response.headers.get("Content-Range")
    );

    if (
      !range ||
      range.start !== start ||
      range.end !== end ||
      range.total !== totalExpected
    ) {
      await response.body?.cancel();
      throw new Error("Content-Range 不符，停止避免 ZIP 損壞");
    }

    const expectedBytes = end - start + 1;
    const reader = response.body.getReader();
    const chunks = [];
    let received = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      chunks.push(value);
      received += value.byteLength;

      if (received > expectedBytes) {
        throw new Error("伺服器回傳過多資料");
      }
    }

    if (received !== expectedBytes) {
      throw new Error(
        `區塊不完整：${received}/${expectedBytes}`
      );
    }

    return new Blob(chunks);
  }

  // 先使用 1 byte 請求確認 Range 與檔案大小
  async function probe(url) {
    const response = await fetch(url, {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      headers: { Range: "bytes=0-0" }
    });

    if (response.status !== 206) {
      await response.body?.cancel();
      throw new Error(
        `HTTP ${response.status}：無法使用 Range 分塊下載。` +
        "可能是連結過期或伺服器不支援。"
      );
    }

    const range = parseRange(
      response.headers.get("Content-Range")
    );

    if (
      !range ||
      range.start !== 0 ||
      range.end !== 0 ||
      !Number.isSafeInteger(range.total) ||
      range.total <= 0
    ) {
      await response.body?.cancel();
      throw new Error("無法取得有效的 ZIP 總大小");
    }

    await response.body?.cancel();
    return range.total;
  }

  button.onclick = async () => {
    button.disabled = true;
    button.textContent = "下載中...";

    let handle;
    try {
      // 檔案選擇器必須直接由 click 觸發。
      handle = await showSaveFilePicker({
        suggestedName: "chatgpt-export.zip",
        types: [{
          description: "ZIP Archive",
          accept: {
            "application/zip": [".zip"]
          }
        }]
      });
    } catch (error) {
      update("無法選擇檔案：" + error.message);
      button.disabled = false;
      button.textContent = "重新選擇檔案";
      return;
    }

    try {
      const url = getURL();
      const total = await probe(url);

      let file = await handle.getFile();
      let offset = file.size;

      if (offset > total) {
        throw new Error("現有檔案比伺服器檔案更大");
      }

      // 32 MiB 對齊：恢復時重抓最後一塊
      if (offset !== total) {
        offset = Math.floor(offset / CHUNK_SIZE) * CHUNK_SIZE;
      }

      if (offset === total) {
        update(
          `檔案大小已相符：${MiB(total)} MiB\n` +
          "請另外驗證 ZIP 是否完整。"
        );
        progress.value = 100;
        return;
      }

      update(
        `ZIP 總大小：${MiB(total)} MiB\n` +
        `從：${MiB(offset)} MiB 開始`
      );

      let retry = 0;

      while (offset < total) {
        const end = Math.min(
          offset + CHUNK_SIZE - 1,
          total - 1
        );

        try {
          const chunk = await fetchChunk(
            url, offset, end, total
          );

          // 每個成功區塊都獨立提交到硬碟
          const writable = await handle.createWritable({
            keepExistingData: true
          });

          try {
            await writable.seek(offset);
            await writable.write(chunk);
            await writable.truncate(end + 1);
            await writable.close();
          } catch (writeError) {
            try {
              await writable.abort();
            } catch (_) {}
            throw writeError;
          }

          offset = end + 1;
          retry = 0;

          progress.value = (offset / total) * 100;

          update(
            `下載中：${MiB(offset)} / ${MiB(total)} MiB\n` +
            `進度：${progress.value.toFixed(2)}%\n` +
            `已保存區塊至硬碟`
          );

        } catch (error) {
          retry++;

          if (retry > MAX_RETRIES) {
            throw new Error(
              `重試 ${MAX_RETRIES} 次仍失敗：${error.message}`
            );
          }

          update(
            `下載中斷：${error.message}\n` +
            `已保存：${MiB(offset)} MiB\n` +
            `準備重試 ${retry}/${MAX_RETRIES}`
          );

          await sleep(RETRY_DELAY * retry);
        }
      }

      progress.value = 100;

      update(
        `下載完成！\n` +
        `總大小：${MiB(total)} MiB\n` +
        "請使用解壓縮軟體測試 ZIP 完整性。"
      );

    } catch (error) {
      console.error(error);

      update(
        "下載停止：" + error.message +
        "\n已成功提交的區塊會保留在硬碟。"
      );
    } finally {
      button.disabled = false;
      button.textContent = "開始下載 / 選擇檔案續傳";
    }
  };

  console.log("下載器已建立，請點擊網頁右上角按鈕。");
})();
