const $ = (id) => document.getElementById(id);
const STORAGE_KEY = "medicalBlogTool.posts.v1";

const RULES = [
  [/[\uac00-\ud7a3A-Za-z0-9·-]{2,}\s*(?:의원|병원|클리닉|한의원|피부과|성형외과)/gi, "병원명/의료기관명 노출 위험", "병원명 없이 시술명·고민 중심으로 작성"],
  [/(?:본원|당원|저희\s*병원|저희\s*의원|저희\s*클리닉|우리\s*병원|우리\s*의원)/gi, "의료기관 지칭 표현", "의료기관 주체를 드러내지 않는 중립 표현"],
  [/(?:대표원장|원장님|원장|의료진|전문의)\s*[\uac00-\ud7a3A-Za-z]{2,}/gi, "의사/원장명 또는 의료진 식별 표현", "개인명과 직함 삭제"],
  [/[\uac00-\ud7a3A-Za-z0-9]+점|본점|분점|지점/gi, "지점/branch 표현 위험", "지역 또는 지점명 없이 작성"],
  [/이별|해소|해방|완치|해결|졸업|해답|이제\s*그만|정답/gi, "치료효과 보장/과장으로 보일 수 있음", "도움, 관리, 진료 등 중립 표현"],
  [/최고|명가|명의|전통|명문|명품/gi, "우월성/소비자 현혹 표현", "객관적 사실 또는 삭제"],
  [/전문|특화/gi, "전문병원 오인 소지", "집중 진료, 주요 진료"],
  [/근본|근원|뿌리|제거/gi, "근본적 치료 보장처럼 보일 수 있음", "원인별 치료 등 사실 범위 표현"],
  [/한방에|한번에|빠른\s*치료|빠른\s*회복|즉각\s*효과/gi, "효과 보장/과장 표현", "개인별 상태에 따라 달라질 수 있음을 전제로 완화"],
  [/경험|체험|치료\s*전\s*후|전\s*후|치료사례|다수의\s*치료사례/gi, "체험/사례 또는 전후 비교 기반 의료광고 위험", "삭제 또는 객관 정보로 대체"],
  [/합리적\s*가격|합리적\s*비용|본인부담금\s*없이|실비|선착순|기간제한\s*없음/gi, "환자 유인/비용 광고 위험", "명확한 기간과 조건, 비용 유인 표현 삭제"],
  [/통증\s*없는/gi, "무통 보장 표현", "통증 줄인, 통증 적은"],
  [/내성\s*없는/gi, "내성 없음 보장 표현", "내성 줄인, 내성 적은"],
  [/무제한/gi, "과장/무제한 표현", "대용량"],
  [/다이어트/gi, "미용·감량 표현 위험", "비만치료, 체중관리, 체중조절"],
  [/1\s*\+\s*1/gi, "이벤트 표현 직접 표기 위험", "1회 가격에 2회 시술"],
  [/2\s*\+\s*1/gi, "이벤트 표현 직접 표기 위험", "2회 가격에 3회 시술"],
  [/서비스|s\/v/gi, "프로모션 혜택 표현 위험", "혜택"],
  [/증정/gi, "유인성 표현 위험", "포함"],
  [/프리미엄/gi, "우월성 표현 위험", "시그니처"],
  [/신데렐라주사/gi, "비공식 시술명", "티옥트산주사"],
  [/백옥주사/gi, "비공식 시술명", "글루타치온주사"],
  [/마늘주사/gi, "비공식 시술명", "알리마주사"],
  [/아기주사/gi, "비공식 시술명", "성장인자주사"],
  [/연어주사/gi, "비공식 시술명", "PDRN주사"],
  [/감초주사/gi, "비공식 시술명", "히시파겐씨주사"],
  [/샤넬주사/gi, "비공식 시술명", "필로르가주사"],
  [/줄기세포/gi, "치료효과/시술명 오인 소지", "피부재생관리"],
  [/엑소좀|에토좀|ASCE/gi, "시술명 오인 소지", "피부재생관리, 재생관리앰플"],
  [/원인치료/gi, "치료 보장처럼 보일 수 있음", "원인별 치료"],
  [/재발억제|재발방지/gi, "재발 방지 보장 표현", "재발예방"],
  [/암치료/gi, "암 관련 치료/치유 표기 위험", "암진료"],
  [/자연치유/gi, "부적절한 치료 암시", "삭제"],
  [/온라인상담|상담문의|상담안내/gi, "비의료인 상담 가능성", "온라인예약, 상담예약, 예약문의"],
];

let currentFindings = [];

function setStatus(message) { $("status").textContent = message || ""; }
function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
function keywords() { return $("keywordsInput").value.split(",").map((item) => item.trim()).filter(Boolean); }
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
      return { src: src.trim(), caption: captionParts.join("|").trim() };
    })
    .filter((item) => item.src);
}
function imageItemsToText(items) {
  return (items || []).map((item) => `${item.src || ""}${item.caption ? " | " + item.caption : ""}`).join("\n");
}
function bodyBlocks(body) { return body.split(/\n{2,}/).map((block) => block.trim()).filter(Boolean); }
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
  return `<figure><img src="${escapeHtml(item.src)}" alt="${escapeHtml(item.caption || `블로그 이미지 ${idx + 1}`)}">${item.caption ? `<figcaption>${escapeHtml(item.caption)}</figcaption>` : ""}</figure>`;
}
function renderBodyWithImages(body, images) {
  const blocks = bodyBlocks(body);
  if (!blocks.length) return { html: "<p>본문을 입력하면 블로그 형식으로 표시됩니다.</p>" };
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
  return { html: html.join("\n") };
}
function renderPreview() {
  const title = $("title").value.trim() || "제목을 입력하세요";
  const topic = $("topic").value.trim();
  const keyList = keywords();
  const images = parseImageItems();
  const rendered = renderBodyWithImages($("body").value, images);
  const placeholder = images.length ? "" : `<div class="placeholder-images"><strong>이미지 미리보기 자리</strong><span>이미지를 업로드하면 본문 사이에 자동 배치됩니다.</span></div>`;
  $("blogPreview").innerHTML = `<article>${topic ? `<div class="eyebrow">${escapeHtml(topic)}</div>` : ""}<h1>${escapeHtml(title)}</h1>${keyList.length ? `<div class="preview-chips">${keyList.map((k) => `<span>${escapeHtml(k)}</span>`).join("")}</div>` : ""}${placeholder}<div class="content">${rendered.html}</div><div class="internal-note">본 도구는 정보성 블로그 작성을 돕기 위한 내부 검토용 도구입니다.<br>최종 게시 전 의료광고 관련 표현을 반드시 사람이 검토해야 합니다.</div></article>`;
}
function scanText() {
  const reviewText = [$("title").value, $("body").value, $("imagePrompts").value, parseImageItems().map((item) => item.caption).join("\n")].join("\n");
  const findings = [];
  RULES.forEach(([regex, reason, suggestion]) => {
    regex.lastIndex = 0;
    let match;
    while ((match = regex.exec(reviewText)) !== null) {
      findings.push({ phrase: match[0], reason, suggestion });
      if (match.index === regex.lastIndex) regex.lastIndex += 1;
    }
  });
  return findings;
}
function renderFindings(findings) {
  currentFindings = findings || [];
  const root = $("findings");
  root.innerHTML = "";
  $("reviewBadge").textContent = currentFindings.length ? `검토 필요 ${currentFindings.length}` : "검토 완료";
  $("reviewBadge").className = currentFindings.length ? "badge danger" : "badge ok";
  if (!currentFindings.length) {
    root.innerHTML = `<div class="clear">현재 검사 기준에서 위험 문구가 발견되지 않았습니다. 그래도 최종 게시 전 사람 검토는 필요합니다.</div>`;
    return;
  }
  currentFindings.forEach((finding) => {
    const item = document.createElement("div");
    item.className = "finding";
    item.innerHTML = `<strong>${escapeHtml(finding.phrase)}</strong><br>위험 사유: ${escapeHtml(finding.reason)}<br>권장 대체 방향: ${escapeHtml(finding.suggestion)}`;
    root.appendChild(item);
  });
}
function collectPost() {
  return {
    id: $("postId").value || crypto.randomUUID(),
    updated_at: new Date().toISOString(),
    topic: $("topic").value.trim(),
    keywords: keywords(),
    title: $("title").value.trim(),
    body: $("body").value.trim(),
    image_items: parseImageItems(),
    image_prompts: splitPrompts(),
    review_findings: currentFindings,
    human_review_required: $("humanReview").checked,
    status: currentFindings.length ? "review_required" : "draft",
  };
}
function loadPosts() { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]"); }
function savePosts(posts) { localStorage.setItem(STORAGE_KEY, JSON.stringify(posts)); }
function refreshSavedPosts() {
  const posts = loadPosts();
  $("savedPosts").innerHTML = `<option value="">저장된 글 선택</option>` + posts.map((post) => `<option value="${escapeHtml(post.id)}">${escapeHtml(post.title || "제목 없음")}</option>`).join("");
}
function applyPost(post) {
  $("postId").value = post.id || "";
  $("topic").value = post.topic || "";
  $("keywordsInput").value = (post.keywords || []).join(", ");
  $("title").value = post.title || "";
  $("body").value = post.body || "";
  $("imageItems").value = imageItemsToText(post.image_items || []);
  $("imagePrompts").value = (post.image_prompts || []).join("\n\n");
  renderFindings(post.review_findings || []);
  $("humanReview").checked = Boolean(post.human_review_required);
  renderPreview();
}
async function uploadImages(files) {
  if (!files.length) return;
  const rows = [];
  for (const file of files) {
    if (!file.type.startsWith("image/")) continue;
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    rows.push(`${dataUrl} | ${file.name.replace(/\.[^.]+$/, "")}`);
  }
  const existing = $("imageItems").value.trim();
  $("imageItems").value = [existing, rows.join("\n")].filter(Boolean).join("\n");
  renderPreview();
  setStatus(`이미지 ${rows.length}개를 업로드하고 자동 배치했습니다.`);
}
function articleText() { return `제목:\n${$("title").value}\n\n본문:\n${$("body").value}`; }
function fullCopyText() {
  const findings = currentFindings.length ? currentFindings.map((f, i) => `${i + 1}. ${f.phrase} / ${f.reason} / ${f.suggestion}`).join("\n") : "검사 기준에서 위험 문구가 발견되지 않았습니다.";
  return [`주제:\n${$("topic").value}`, `키워드:\n- ${keywords().join("\n- ")}`, articleText(), `이미지:\n${$("imageItems").value}`, `이미지 프롬프트:\n${$("imagePrompts").value}`, `의료광고 표현 검토:\n${findings}`, "본 도구는 정보성 블로그 작성을 돕기 위한 내부 검토용 도구입니다.", "최종 게시 전 의료광고 관련 표현을 반드시 사람이 검토해야 합니다."].join("\n\n");
}
$("renderBtn").addEventListener("click", () => { renderPreview(); setStatus("미리보기를 반영했습니다."); });
$("imageUpload").addEventListener("change", async (event) => {
  try {
    await uploadImages(event.target.files);
    event.target.value = "";
  } catch (err) {
    setStatus(err.message);
  }
});
$("reviewBtn").addEventListener("click", () => {
  renderPreview();
  renderFindings(scanText());
  $("humanReview").checked = false;
  setStatus("검토 완료.");
});
$("saveBtn").addEventListener("click", () => {
  if (currentFindings.length && !$("humanReview").checked) {
    setStatus("검토 필요 항목이 있습니다. 사람 검토 확인 체크 후 저장하세요.");
    return;
  }
  const post = collectPost();
  const posts = loadPosts().filter((item) => item.id !== post.id);
  posts.unshift(post);
  savePosts(posts);
  $("postId").value = post.id;
  refreshSavedPosts();
  setStatus("이 브라우저에 저장했습니다.");
});
$("downloadBtn").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(collectPost(), null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${$("title").value.trim() || "medical-blog-draft"}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
});
$("copyArticleBtn").addEventListener("click", async () => { await navigator.clipboard.writeText(articleText()); setStatus("제목+본문을 복사했습니다."); });
$("copyHtmlBtn").addEventListener("click", async () => { renderPreview(); await navigator.clipboard.writeText($("blogPreview").innerHTML); setStatus("블로그 HTML을 복사했습니다."); });
$("copyAllBtn").addEventListener("click", async () => {
  if (currentFindings.length && !$("humanReview").checked) {
    setStatus("검토 필요 항목이 있습니다. 사람 검토 확인 체크 후 복사하세요.");
    return;
  }
  await navigator.clipboard.writeText(fullCopyText());
  setStatus("전체 내용을 복사했습니다.");
});
$("savedPosts").addEventListener("change", () => {
  const post = loadPosts().find((item) => item.id === $("savedPosts").value);
  if (post) applyPost(post);
});
$("newBtn").addEventListener("click", () => {
  ["postId", "topic", "keywordsInput", "title", "body", "imageItems", "imagePrompts"].forEach((id) => { $(id).value = ""; });
  $("humanReview").checked = false;
  renderFindings([]);
  renderPreview();
});
refreshSavedPosts();
renderPreview();
