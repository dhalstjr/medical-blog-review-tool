const $ = (id) => document.getElementById(id);

let currentFindings = [];

function setStatus(message) {
  $("status").textContent = message || "";
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function keywords() {
  return $("keywordsInput").value.split(",").map((item) => item.trim()).filter(Boolean);
}

function splitPrompts() {
  return $("imagePrompts").value
    .split(/\n\s*\n|\n(?=\d+[\.\)]\s*)/g)
    .map((item) => item.replace(/^\d+[\.\)]\s*/, "").trim())
    .filter(Boolean);
}

function parseImageItems() {
  return $("imageItems").value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [src, ...captionParts] = line.split("|");
      return {
        src: src.trim(),
        caption: captionParts.join("|").trim(),
      };
    })
    .filter((item) => item.src);
}

function imageItemsToText(items) {
  return (items || []).map((item) => `${item.src || ""}${item.caption ? " | " + item.caption : ""}`).join("\n");
}

function bodyBlocks(body) {
  return body
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);
}

function blockToHtml(block) {
  const clean = block.replace(/^#+\s*/, "");
  if (/^\*\*.+\*\*$/.test(clean) || /^#{1,3}\s*/.test(block)) {
    return `<h2>${escapeHtml(clean.replace(/^\*\*|\*\*$/g, ""))}</h2>`;
  }
  if (block.includes("\n- ") || block.startsWith("- ")) {
    const items = block.split("\n").map((line) => line.replace(/^-\s*/, "").trim()).filter(Boolean);
    return `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`;
  }
  return `<p>${escapeHtml(block).replaceAll("\n", "<br>")}</p>`;
}

function imageFigure(item, idx) {
  return `
    <figure>
      <img src="${escapeHtml(item.src)}" alt="${escapeHtml(item.caption || `블로그 이미지 ${idx + 1}`)}">
      ${item.caption ? `<figcaption>${escapeHtml(item.caption)}</figcaption>` : ""}
    </figure>`;
}

function renderBodyWithImages(body, images) {
  const blocks = bodyBlocks(body);
  if (!blocks.length) {
    return {
      html: "<p>본문을 입력하면 블로그 형식으로 표시됩니다.</p>",
      used: 0,
    };
  }
  const interval = images.length ? Math.max(1, Math.ceil(blocks.length / images.length)) : blocks.length + 1;
  let used = 0;
  const html = [];
  blocks.forEach((block, idx) => {
    html.push(blockToHtml(block));
    if (images.length && used < images.length && ((idx + 1) % interval === 0 || idx === 0)) {
      html.push(imageFigure(images[used], used));
      used += 1;
    }
  });
  while (used < images.length) {
    html.push(imageFigure(images[used], used));
    used += 1;
  }
  return { html: html.join("\n"), used };
}

function renderPreview() {
  const title = $("title").value.trim() || "제목을 입력하세요";
  const topic = $("topic").value.trim();
  const keyList = keywords();
  const images = parseImageItems();
  const rendered = renderBodyWithImages($("body").value, images);
  const placeholder = images.length ? "" : `<div class="placeholder-images">
    <strong>이미지 미리보기 자리</strong>
    <span>이미지를 업로드하거나 경로를 입력하면 본문 사이에 자동 배치됩니다.</span>
  </div>`;

  $("blogPreview").innerHTML = `
    <article>
      ${topic ? `<div class="eyebrow">${escapeHtml(topic)}</div>` : ""}
      <h1>${escapeHtml(title)}</h1>
      ${keyList.length ? `<div class="preview-chips">${keyList.map((k) => `<span>${escapeHtml(k)}</span>`).join("")}</div>` : ""}
      ${placeholder}
      <div class="content">${rendered.html}</div>
      <div class="internal-note">
        본 도구는 정보성 블로그 작성을 돕기 위한 내부 검토용 도구입니다.<br>
        최종 게시 전 의료광고 관련 표현을 반드시 사람이 검토해야 합니다.
      </div>
    </article>`;
}

async function uploadImages(files) {
  if (!files.length) return;
  setStatus("이미지를 업로드하는 중입니다...");
  const form = new FormData();
  Array.from(files).forEach((file) => form.append("files", file));
  const res = await fetch("/api/upload-images", { method: "POST", body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || "이미지 업로드 중 오류가 발생했습니다.");
  }
  const existing = $("imageItems").value.trim();
  const added = data.images.map((item) => `${item.src} | ${item.caption}`).join("\n");
  $("imageItems").value = [existing, added].filter(Boolean).join("\n");
  renderPreview();
  setStatus(`이미지 ${data.images.length}개를 업로드하고 자동 배치했습니다.`);
}

function renderFindings(findings) {
  currentFindings = findings || [];
  const root = $("findings");
  root.innerHTML = "";
  $("reviewBadge").textContent = currentFindings.length ? `검토 필요 ${currentFindings.length}` : "검토 완료";
  $("reviewBadge").className = currentFindings.length ? "badge danger" : "badge ok";
  if (!currentFindings.length) {
    const clear = document.createElement("div");
    clear.className = "clear";
    clear.textContent = "현재 configured 검사 기준에서 위험 문구가 발견되지 않았습니다. 그래도 최종 게시 전 사람 검토는 필요합니다.";
    root.appendChild(clear);
    return;
  }
  currentFindings.forEach((finding) => {
    const item = document.createElement("div");
    item.className = "finding";
    item.innerHTML = `<strong>${escapeHtml(finding.phrase)}</strong><br>위험 사유: ${escapeHtml(finding.reason)}<br>권장 대체 방향: ${escapeHtml(finding.suggestion)}`;
    root.appendChild(item);
  });
}

async function requestJson(url, payload) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || "요청 처리 중 오류가 발생했습니다.");
  }
  return data;
}

function collectPayload() {
  return {
    id: $("postId").value || null,
    topic: $("topic").value.trim(),
    keywords: keywords(),
    title: $("title").value.trim(),
    body: $("body").value.trim(),
    image_items: parseImageItems(),
    image_prompts: splitPrompts(),
    review_findings: currentFindings,
    human_review_required: $("humanReview").checked,
    status: "draft",
  };
}

function articleText() {
  return `제목:\n${$("title").value}\n\n본문:\n${$("body").value}`;
}

function fullCopyText() {
  const findings = currentFindings.length
    ? currentFindings.map((f, i) => `${i + 1}. ${f.phrase} / ${f.reason} / ${f.suggestion}`).join("\n")
    : "검사 기준에서 위험 문구가 발견되지 않았습니다.";
  return [
    `주제:\n${$("topic").value}`,
    `키워드:\n- ${keywords().join("\n- ")}`,
    articleText(),
    `이미지:\n${$("imageItems").value}`,
    `이미지 프롬프트:\n${$("imagePrompts").value}`,
    `의료광고 표현 검토:\n${findings}`,
    "본 도구는 정보성 블로그 작성을 돕기 위한 내부 검토용 도구입니다.",
    "최종 게시 전 의료광고 관련 표현을 반드시 사람이 검토해야 합니다.",
  ].join("\n\n");
}

$("renderBtn").addEventListener("click", () => {
  renderPreview();
  setStatus("미리보기를 반영했습니다.");
});

$("imageUpload").addEventListener("change", async (event) => {
  try {
    await uploadImages(event.target.files);
    event.target.value = "";
  } catch (err) {
    setStatus(err.message);
  }
});

$("reviewBtn").addEventListener("click", async () => {
  setStatus("의료광고 표현을 검토하는 중입니다...");
  renderPreview();
  try {
    const data = await requestJson("/api/review", collectPayload());
    renderFindings(data.review_findings);
    $("humanReview").checked = false;
    setStatus("검토 완료.");
  } catch (err) {
    setStatus(err.message);
  }
});

$("saveBtn").addEventListener("click", async () => {
  if (currentFindings.length && !$("humanReview").checked) {
    setStatus("검토 필요 항목이 있습니다. 사람 검토 확인 체크 후 저장하세요.");
    return;
  }
  setStatus("저장 중입니다...");
  try {
    const data = await requestJson("/api/save", collectPayload());
    $("postId").value = data.id;
    renderFindings(data.review_findings);
    setStatus("저장 완료.");
  } catch (err) {
    setStatus(err.message);
  }
});

$("copyArticleBtn").addEventListener("click", async () => {
  await navigator.clipboard.writeText(articleText());
  setStatus("제목+본문을 복사했습니다.");
});

$("copyHtmlBtn").addEventListener("click", async () => {
  renderPreview();
  await navigator.clipboard.writeText($("blogPreview").innerHTML);
  setStatus("블로그 HTML을 복사했습니다.");
});

$("copyAllBtn").addEventListener("click", async () => {
  if (currentFindings.length && !$("humanReview").checked) {
    setStatus("검토 필요 항목이 있습니다. 사람 검토 확인 체크 후 복사하세요.");
    return;
  }
  await navigator.clipboard.writeText(fullCopyText());
  setStatus("전체 내용을 복사했습니다.");
});

if (window.loadedPost) {
  if (window.loadedPost.image_items && !$("imageItems").value) {
    $("imageItems").value = imageItemsToText(window.loadedPost.image_items);
  }
  renderFindings(window.loadedPost.review_findings || []);
  $("humanReview").checked = Boolean(window.loadedPost.human_review_required);
}
renderPreview();
