/**
 * pages.js — 教材插画、百变小猿、总任务、设置 页面逻辑
 * 依赖 script.js 中的 Supabase auth、showView、showToast、loadGalleryFromServer
 */

// ─── 重写 showImagePreview 支持翻页导航 ─────────────────────────────────────
// 使用 window 赋值（非声明式），避免 hoisting 影响 script.js 的版本
let _previewUrls = [];
let _previewIndex = 0;

window.showImagePreview = function showImagePreview(url) {
    const modal = document.getElementById('imagePreviewModal');
    const img = document.getElementById('imagePreviewModalImg');

    const progressContainer = document.getElementById('progressContainer');
    const viewProgress = document.getElementById('view-progress');
    const xyProgContainer = document.getElementById('xy-prog-container');
    const viewXyProgress = document.getElementById('view-xy-progress');
    let _collected = false;
    if (progressContainer && viewProgress && !viewProgress.classList.contains('hidden')) {
        const allImgs = Array.from(progressContainer.querySelectorAll('img.opacity-100')).map(el => el.dataset.imgSrc || el.getAttribute('src')).filter(s => s && !s.endsWith('#') && s !== '');
        if (allImgs.length > 0) {
            _previewUrls = allImgs;
            const idx = allImgs.indexOf(url);
            _previewIndex = idx >= 0 ? idx : 0;
            _collected = true;
        }
    } else if (xyProgContainer && viewXyProgress && !viewXyProgress.classList.contains('hidden')) {
        const allImgs = Array.from(xyProgContainer.querySelectorAll('img.opacity-100')).map(el => el.dataset.imgSrc || el.getAttribute('src')).filter(s => s && !s.endsWith('#') && s !== '');
        if (allImgs.length > 0) {
            _previewUrls = allImgs;
            const idx = allImgs.indexOf(url);
            _previewIndex = idx >= 0 ? idx : 0;
            _collected = true;
        }
    }
    if (!_collected) {
        // 图库页：使用 renderGallery 缓存的当前页 URL 列表（避免 img.src 绝对路径不匹配）
        const galleryView = document.getElementById('view-gallery');
        if (galleryView && !galleryView.classList.contains('hidden')) {
            const galleryUrls = window._galleryRenderedUrls || [];
            if (galleryUrls.length > 0) {
                _previewUrls = galleryUrls;
                const idx = galleryUrls.indexOf(url);
                _previewIndex = idx >= 0 ? idx : 0;
                _collected = true;
            }
        }
    }
    if (!_collected) {
        _previewUrls = [url];
        _previewIndex = 0;
    }

    img.src = _previewUrls[_previewIndex];
    modal.classList.remove('hidden');
}

window.closeImagePreview = function closeImagePreview() {
    const modal = document.getElementById('imagePreviewModal');
    modal.classList.add('hidden');
    _previewUrls = [];
}

window._previewNav = function _previewNav(dir) {
    if (_previewUrls.length <= 1) return;
    _previewIndex = (_previewIndex + dir + _previewUrls.length) % _previewUrls.length;
    document.getElementById('imagePreviewModalImg').src = _previewUrls[_previewIndex];
}

document.addEventListener('keydown', function(e) {
    const modal = document.getElementById('imagePreviewModal');
    if (!modal || modal.classList.contains('hidden')) return;
    if (e.key === 'Escape') closeImagePreview();
    if (e.key === 'ArrowLeft') _previewNav(-1);
    if (e.key === 'ArrowRight') _previewNav(1);
});

// ─── 扩展 showView 支持底部批量下载栏 ───────────────────────────────────────
// 使用 IIFE 捕获 script.js 的原始 showView，避免 function 声明 hoisting 问题
(function() {
    var _origSV = window.showView;
    window.showView = function(viewId) {
        if (_origSV) _origSV(viewId);
        var jcBottomBar = document.getElementById('jc-bottom-bar');
        var xyBottomBar = document.getElementById('xy-bottom-bar');
        if (jcBottomBar) jcBottomBar.style.display = viewId === 'view-progress' ? 'flex' : 'none';
        if (xyBottomBar) xyBottomBar.style.display = viewId === 'view-xy-progress' ? 'flex' : 'none';
        if (typeof _syncBatchDownloadBar === 'function') _syncBatchDownloadBar();
        isOnTaskOrProgressView = (viewId === 'view-task-list' || viewId === 'view-progress' || viewId === 'view-xy-progress');
        // Initialize 百变小猿 on first visit
        if (viewId === 'view-xiaoyuan') {
            var container = document.getElementById('xy-req-container');
            if (container && container.children.length === 0) xyInit();
        }
    };
})();

let taskCounter = 0;
let jcSelectedCount = 2;  // 教材插画生成数量，默认2张
let pollingInterval = null;
let currentStyleTaskId = null;
let currentCharacterTaskId = null;
let hideCharacterMenuTimeout = null;
let hideStyleMenuTimeout = null;
let pendingSetupTimeouts = [];  // 追踪待处理的DOM设置延时，新建任务时统一取消

// 当前正在生成的批次数据（后端实时数据对应的那批）
let activeGenerationBatch = null;  // { taskNumber, tasks }
let currentGeneratingTaskId = 1;   // 追踪当前正在生成的需求ID（在 activeGenerationBatch 内）
// 等待生成的批次队列（先进先出，01完成后自动开始02）
let pendingBatchQueue = [];  // [{ taskNumber, tasks }, ...]

// 总任务列表
let allTasks = [];  // {taskNumber, tasks, status, category, createdAt, createdAtMs, previewImgs, progressPct, resultSnapshots}
let currentTaskNumber = 0;         // 已创建的批次总数
let currentDetailTaskNumber = null; // 当前详情页展示的任务编号

// 未读完成任务数（用于 badge）
let unreadCompletedCount = 0;
// 从进度页进入编辑页前的任务编号，第一次点「总任务」时返回该进度页
let lastDetailTaskNumberBeforeEdit = null;
// 当前是否在总任务页/进度页
let isOnTaskOrProgressView = false;
// 已自动存入图库的图片URL集合（防止轮询重复写入）
const _galleryAddedUrls = new Set();

// 立即绑定粘贴事件处理
document.addEventListener('paste', handleGlobalPaste, true);

function handleGlobalPaste(event) {
    const isJcPrompt = event.target && event.target.classList.contains('prompt-input');
    const isXyPrompt = event.target && event.target.classList.contains('xy-prompt');
    if (!isJcPrompt && !isXyPrompt) return;

    event.preventDefault();

    const clipboardData = event.clipboardData || window.clipboardData;
    if (!clipboardData) return;

    const htmlData = clipboardData.getData('text/html') || '';
    const plainText = clipboardData.getData('text/plain') || '';

    const binaryImgs = [];
    for (const item of clipboardData.items) {
        if (item.type.indexOf('image') >= 0) {
            const file = item.getAsFile();
            if (file) binaryImgs.push(URL.createObjectURL(file));
        }
    }

    if (!plainText && !binaryImgs.length && !htmlData) return;

    const currentRow = isXyPrompt
        ? event.target.closest('.xy-req-row')
        : event.target.closest('.task-row');
    if (!currentRow) return;

    const previewClass = isXyPrompt ? '.xy-ref-preview' : '.ref-images-preview';

    // ── 解析剪贴板来源 ─────────────────────────────────────────────────────────
    // 优先用 HTML 表格解析（可正确处理单元格内换行符 + 嵌入图片）；
    // 其次用 TSV 解析（含 RFC-4180 引号转义，与 Excel/WPS 导出兼容）；
    // 最后退回纯文本，直接插入光标位置。

    let parsedRows = null; // [{text: string, imageUrl: string}]

    if (htmlData && /<table/i.test(htmlData)) {
        parsedRows = _parseHtmlTableRows(htmlData);
    }
    if (!parsedRows && plainText.includes('\t')) {
        parsedRows = _parseTsvRows(plainText);
    }

    if (parsedRows && parsedRows.length > 0) {
        const hasHtmlImgs = parsedRows.some(r => r.imageUrl);
        const binaryQueue = hasHtmlImgs ? [] : binaryImgs.slice();
        const resolveImg = (row) => {
            if (row.imageUrl) return row.imageUrl;
            return binaryQueue.length > 0 ? binaryQueue.shift() : null;
        };

        const firstRow = parsedRows[0];
        _pasteInsertAtCursor(event.target, firstRow.text);

        const firstImg = resolveImg(firstRow);
        if (firstImg) {
            const preview = currentRow.querySelector(previewClass);
            if (preview) preview.innerHTML = createPreviewThumb(firstImg, 'ref');
        }

        for (let i = 1; i < parsedRows.length; i++) {
            const row = parsedRows[i];
            if (!row.text) continue;
            const img = resolveImg(row);
            const refImages = img ? [img] : [];
            if (isXyPrompt) xyCreateRow(row.text, refImages);
            else createTaskRow(row.text, refImages);
        }
    } else {
        // 纯文本：插入光标位置，不清空原有内容
        if (plainText) _pasteInsertAtCursor(event.target, plainText);
        if (binaryImgs.length > 0) {
            const preview = currentRow.querySelector(previewClass);
            if (preview) preview.innerHTML = createPreviewThumb(binaryImgs[0], 'ref');
        }
    }

    // 更新 AI 解析按钮可见性（粘贴不触发 oninput，需手动刷新）
    const pasteBtn = event.target.parentElement && event.target.parentElement.querySelector('.ai-parse-btn');
    if (pasteBtn) {
        const has = !!event.target.value.trim();
        pasteBtn.classList.toggle('hidden', !has);
        pasteBtn.classList.toggle('flex', has);
    }
    if (!isXyPrompt) checkGenerateButton();
    if (isXyPrompt) checkXyBatchAiBtn(); else checkJcBatchAiBtn();
}

/**
 * 在 textarea 光标位置插入文本，保留光标前后的原有内容。
 * 若有选中区域，选中内容会被替换（与浏览器原生粘贴行为一致）。
 */
function _pasteInsertAtCursor(textarea, text) {
    const start = textarea.selectionStart ?? textarea.value.length;
    const end   = textarea.selectionEnd   ?? textarea.value.length;
    const before = textarea.value.substring(0, start);
    const after  = textarea.value.substring(end);
    textarea.value = before + text + after;
    const newPos = start + text.length;
    textarea.setSelectionRange(newPos, newPos);
}

/**
 * 从 HTML 剪贴板中提取表格行。
 * 每个 <tr> 对应一行，取第一列作为文本（支持 <br> 转换为换行），
 * 从第二列起扫描图片（先尝试提取嵌入图片，再尝试文本 URL）。
 * 返回 [{text, imageUrl}] 或 null（非表格）。
 */
function _parseHtmlTableRows(html) {
    if (!/<table/i.test(html)) return null;
    const div = document.createElement('div');
    div.innerHTML = html;
    const trs = div.querySelectorAll('tr');
    if (trs.length === 0) return null;
    const rows = [];
    trs.forEach(tr => {
        const cells = tr.querySelectorAll('td, th');
        if (cells.length === 0) return;
        const text = _extractCellText(cells[0]);
        let imageUrl = '';
        for (let i = 1; i < cells.length; i++) {
            const imgSrc = _extractCellImageSrc(cells[i]);
            if (imgSrc) { imageUrl = imgSrc; break; }
            const cellText = _extractCellText(cells[i]).trim();
            if (cellText && isValidUrl(cellText)) { imageUrl = cellText; break; }
        }
        if (text.trim() || rows.length > 0) rows.push({ text: text.trim(), imageUrl });
    });
    return rows.length > 0 ? rows : null;
}

/**
 * 从表格单元格中提取嵌入图片的 src。
 * 兼容：data URI、http/https 外链、WPS VML v:imagedata、CSS background-image。
 */
function _extractCellImageSrc(cellEl) {
    for (const img of cellEl.querySelectorAll('img')) {
        const src = img.getAttribute('src') || '';
        if (src.startsWith('data:image')) return src;
        if (/^https?:\/\//i.test(src)) return src;
    }
    for (const v of cellEl.querySelectorAll('imagedata, v\\:imagedata')) {
        const src = v.getAttribute('src') || '';
        if (src.startsWith('data:image')) return src;
    }
    for (const el of [cellEl, ...cellEl.querySelectorAll('[style]')]) {
        const style = el.getAttribute('style') || '';
        const m = style.match(/background-image\s*:\s*url\(['"]?(data:image[^'")\s]+)['"]?\)/i);
        if (m) return m[1];
    }
    return '';
}

/**
 * 从 <td>/<th> 元素中提取纯文本，将 <br> 转为 \n（保留单元格内换行）。
 */
function _extractCellText(cellEl) {
    const clone = cellEl.cloneNode(true);
    // 将 <br> 替换为换行占位符
    clone.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
    // 将块级 <p><div> 之间插入换行（连续段落）
    clone.querySelectorAll('p, div').forEach((el, i) => {
        if (i > 0 && el.previousSibling) el.insertAdjacentText('beforebegin', '\n');
    });
    return (clone.textContent || clone.innerText || '').replace(/\r/g, '');
}

/**
 * 解析 text/plain 中的 TSV 内容，兼容 RFC 4180 双引号转义。
 * Excel/WPS 在复制含有内部换行符的单元格时会用 "..." 包裹该字段。
 * 每行取第一列作为文本，第二列作为可选图片 URL。
 * 返回 [{text, imageUrl}] 或 null（无有效内容）。
 */
function _parseTsvRows(tsv) {
    const rows = [];
    let cols = [];
    let cell = '';
    let inQuote = false;

    for (let i = 0; i < tsv.length; i++) {
        const ch = tsv[i];
        if (inQuote) {
            if (ch === '"') {
                // 双引号转义 "" → "
                if (i + 1 < tsv.length && tsv[i + 1] === '"') { cell += '"'; i++; }
                else inQuote = false;
            } else {
                cell += ch;
            }
        } else {
            if (ch === '"' && cell.length === 0) {
                inQuote = true;
            } else if (ch === '\t') {
                cols.push(cell); cell = '';
            } else if (ch === '\n') {
                cols.push(cell); cell = '';
                const t = (cols[0] || '').trim();
                const img = (cols[1] || '').trim();
                if (t || rows.length > 0) rows.push({ text: t, imageUrl: img });
                cols = [];
            } else if (ch === '\r') {
                // 忽略 \r（兼容 \r\n 换行）
            } else {
                cell += ch;
            }
        }
    }
    // 处理末尾没有换行符的最后一行
    if (cols.length > 0 || cell) {
        cols.push(cell);
        const t = (cols[0] || '').trim();
        const img = (cols[1] || '').trim();
        if (t) rows.push({ text: t, imageUrl: img });
    }
    return rows.length > 0 ? rows : null;
}

// ── 图片上传区粘贴支持 ────────────────────────────────────────────────────────
// 跟踪鼠标当前悬停的上传区（[data-drop-zone] 元素）
let _pasteTargetZone = null;

document.addEventListener('mouseover', function(e) {
    const zone = e.target.closest('[data-drop-zone]');
    if (zone) _pasteTargetZone = zone;
});

document.addEventListener('mouseout', function(e) {
    const zone = e.target.closest('[data-drop-zone]');
    if (zone && _pasteTargetZone === zone && !zone.contains(e.relatedTarget)) {
        _pasteTargetZone = null;
    }
});

document.addEventListener('paste', function(event) {
    // 文本输入框内的粘贴交给各自处理，不拦截
    const tag = event.target && event.target.tagName;
    if (tag === 'TEXTAREA' || tag === 'INPUT') return;

    // 必须有激活的上传区才处理
    if (!_pasteTargetZone) return;

    const clipboardData = event.clipboardData;
    if (!clipboardData) return;

    // 在剪贴板中找图片文件
    let imageFile = null;
    for (const item of clipboardData.items) {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
            imageFile = item.getAsFile();
            break;
        }
    }
    if (!imageFile) return;

    event.preventDefault();
    event.stopPropagation();

    const zone = _pasteTargetZone;
    const zoneType = zone.dataset.dropZone;

    const reader = new FileReader();
    reader.onload = function(ev) {
        const imageUrl = ev.target.result;
        if (zoneType === 'xy-ref') {
            // 百变小猿：替换参考图
            const row = zone.closest('[data-xy-req-id]');
            if (!row) return;
            const preview = row.querySelector('.xy-ref-preview');
            if (preview) preview.innerHTML = createPreviewThumb(imageUrl, 'ref');
        } else {
            // 教材插画：走统一的 addPreviewImage 逻辑（含上限检查）
            const row = zone.closest('[data-id]');
            if (!row) return;
            addPreviewImage(row, zoneType, imageUrl);
        }
    };
    reader.readAsDataURL(imageFile);
}, true);

function createNewTask() {
    const allTaskRows = document.querySelectorAll('.task-row');
    const hasContent = Array.from(allTaskRows).some(row => {
        const prompt = row.querySelector('.prompt-input').value.trim();
        const hasRef = row.querySelector('.ref-images-preview .preview-thumb') !== null;
        const hasEdit = row.querySelector('.edit-image-preview .preview-thumb') !== null;
        const hasCharacter = row.querySelector('.character-user-images-preview .preview-thumb') !== null || (row.dataset.characterIps && JSON.parse(row.dataset.characterIps || '[]').length > 0);
        const hasStyleImages = row.querySelector('.style-user-images-preview .preview-thumb') !== null || (row.dataset.styleIps && JSON.parse(row.dataset.styleIps || '[]').length > 0);
        const hasStyleText = row.querySelector('.style-text').value.trim();
        return prompt || hasRef || hasEdit || hasCharacter || hasStyleImages || hasStyleText;
    });

    if (hasContent) {
        saveToDraft();
    }

    // 取消所有待处理的DOM设置延时，防止旧数据写入新建的需求行
    pendingSetupTimeouts.forEach(id => clearTimeout(id));
    pendingSetupTimeouts = [];

    // 切换到编辑页面并清空当前任务
    showView('view-input');
    document.getElementById('taskContainer').innerHTML = '';
    taskCounter = 0;
    addEmptyTask();
}

function saveToDraft() {
    const allTaskRows = document.querySelectorAll('.task-row');
    if (allTaskRows.length === 0) return;

    const taskData = {
        id: Date.now(),
        requirements: [],
        savedTime: new Date().toLocaleString('zh-CN', {month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'})
    };

    allTaskRows.forEach((row, index) => {
        const prompt = row.querySelector('.prompt-input').value.trim();
            const refImages = Array.from(row.querySelectorAll('.ref-images-preview .preview-thumb img')).map(img => img.src);
        const editImages = Array.from(row.querySelectorAll('.edit-image-preview .preview-thumb img')).map(img => img.src);
        const characterImages = Array.from(row.querySelectorAll('.character-user-images-preview .preview-thumb img')).map(img => img.src);
        const styleImages = Array.from(row.querySelectorAll('.style-user-images-preview .preview-thumb img')).map(img => img.src);
        const styleText = row.querySelector('.style-text').value.trim();

        let characterIps = [];
        let styleIps = [];
        try { characterIps = JSON.parse(row.dataset.characterIps || '[]'); } catch(e) {}
        try { styleIps = JSON.parse(row.dataset.styleIps || '[]'); } catch(e) {}

        if (prompt || refImages.length > 0 || editImages.length > 0 || characterIps.length > 0 || styleIps.length > 0 || styleText) {
            taskData.requirements.push({
                prompt: prompt,
                refImages: refImages,
                editImages: editImages,
                characterImages: characterImages,
                styleImages: styleImages,
                styleText: styleText,
                characterIps: characterIps,
                styleIps: styleIps
            });
        }
    });

    if (taskData.requirements.length === 0) return;

    // 使用第一个需求的第一个参考图片作为缩略图
    taskData.thumbImage = taskData.requirements[0].refImages[0] || null;

    let drafts = JSON.parse(localStorage.getItem('aiCoreTaskDrafts') || '[]');
    drafts.unshift(taskData);
    drafts = drafts.slice(0, 20);
    localStorage.setItem('aiCoreTaskDrafts', JSON.stringify(drafts));

    console.log('✅ 任务已保存到草稿箱');
    renderDraftBox();
}

function renderDraftBox() {
    const draftList = document.getElementById('draftList');
    const drafts = JSON.parse(localStorage.getItem('aiCoreTaskDrafts') || '[]');

    if (drafts.length === 0) {
        draftList.innerHTML = '<div class="text-xs text-gray-400 p-2 text-center">暂无草稿</div>';
        return;
    }

    draftList.innerHTML = drafts.map(draft => {
        let thumbImages = [];
        let displayPrompt = '无内容';

        if (draft.requirements && draft.requirements.length > 0) {
            for (let req of draft.requirements) {
                if (req && req.prompt && displayPrompt === '无内容') {
                    displayPrompt = req.prompt.substring(0, 20);
                }
                if (req.refImages) thumbImages.push(...req.refImages);
                if (req.characterImages) thumbImages.push(...req.characterImages);
                if (req.characterIps) req.characterIps.forEach(ip => { const iconUrl = DROPDOWN_ICONS[ip]; if (iconUrl) thumbImages.push(iconUrl); });
                if (req.styleImages) thumbImages.push(...req.styleImages);
                if (req.styleIps) req.styleIps.forEach(ip => { const iconUrl = DROPDOWN_ICONS[ip]; if (iconUrl) thumbImages.push(iconUrl); });
            }
            thumbImages = thumbImages.filter(Boolean).slice(0, 2);
        }

        const thumbsHtml = thumbImages.length > 0
            ? `<div class="flex gap-1 shrink-0">${thumbImages.map(img => `<img src="${img}" class="w-10 h-10 rounded object-cover">`).join('')}</div>`
            : '<div class="w-10 h-10 bg-gray-200 rounded shrink-0"></div>';

        return `
            <div class="border-b border-gray-100 hover:bg-gray-50 p-2 text-xs cursor-pointer group relative" onclick="loadDraft(${draft.id})">
                <div class="flex gap-2 mb-1">
                    ${thumbsHtml}
                    <div class="flex-1 min-w-0">
                        <div class="text-gray-700 truncate font-medium">${displayPrompt}</div>
                        <div class="text-gray-400 text-[10px]">${draft.savedTime}</div>
                    </div>
                </div>
                <button onclick="event.stopPropagation(); confirmDeleteDraft(${draft.id})" class="absolute top-2 right-2 opacity-0 group-hover:opacity-100 text-gray-400 hover:text-red-500 transition text-sm">
                    <i class="fa-solid fa-trash"></i>
                </button>
            </div>
        `;
    }).join('');
}

function loadDraft(draftId) {
    const drafts = JSON.parse(localStorage.getItem('aiCoreTaskDrafts') || '[]');
    const draft = drafts.find(d => d.id === draftId);
    if (!draft || !draft.requirements) return;

    // 清空当前任务
    document.getElementById('taskContainer').innerHTML = '';
    taskCounter = 0;

    // 加载所有需求
    draft.requirements.forEach((req, index) => {
        createTaskRow(req.prompt, req.refImages || []);

        // 等待DOM更新后设置其他字段
        const _td = setTimeout(() => {
            pendingSetupTimeouts = pendingSetupTimeouts.filter(id => id !== _td);
            const taskRows = document.querySelectorAll('.task-row');
            const currentRow = taskRows[index];
            if (currentRow) {
                // 设置改图文件
                if (req.editImages && req.editImages.length > 0) {
                    const editPreview = currentRow.querySelector('.edit-image-preview');
                    editPreview.innerHTML = req.editImages.map(imgUrl => createPreviewThumb(imgUrl, 'edit')).join('');
                }

                // 恢复用户上传的人设图片缩略图
                if (req.characterImages && req.characterImages.length > 0) {
                    const charUserPreview = currentRow.querySelector('.character-user-images-preview');
                    if (charUserPreview) charUserPreview.innerHTML = req.characterImages.map(imgUrl => createPreviewThumb(imgUrl, 'character')).join('');
                }

                // 恢复用户上传的风格图片缩略图
                if (req.styleImages && req.styleImages.length > 0) {
                    const styleUserPreview = currentRow.querySelector('.style-user-images-preview');
                    if (styleUserPreview) styleUserPreview.innerHTML = req.styleImages.map(imgUrl => createPreviewThumb(imgUrl, 'style')).join('');
                }

                // 恢复人设IP标签（图片卡片形式）
                if (req.characterIps && req.characterIps.length > 0) {
                    currentRow.dataset.characterIps = JSON.stringify(req.characterIps);
                    const charTags = currentRow.querySelector('.character-ip-tags');
                    if (charTags) charTags.innerHTML = req.characterIps.map(ip => createIpTagThumb(ip, 'character')).join('');
                }

                // 恢复风格IP标签（图片卡片形式）
                if (req.styleIps && req.styleIps.length > 0) {
                    currentRow.dataset.styleIps = JSON.stringify(req.styleIps);
                    const styleTags = currentRow.querySelector('.style-ip-tags');
                    if (styleTags) styleTags.innerHTML = req.styleIps.map(s => createIpTagThumb(s, 'style')).join('');
                }

                // 设置风格文本
                if (req.styleText || (req.styleIps && req.styleIps.length > 0)) {
                    const styleInput = currentRow.querySelector('.style-text');
                    if (styleInput) styleInput.value = req.styleText || (req.styleIps || []).join('、');
                }
            }
        }, 100);
        pendingSetupTimeouts.push(_td);
    });

    document.getElementById('emptyTip').style.display = 'none';
    checkGenerateButton();
    closeDraftMenu();
}

function confirmDeleteDraft(draftId) {
    if (confirm('确定要删除这个草稿吗？')) {
        deleteDraft(draftId);
    }
}

function deleteDraft(draftId) {
    let drafts = JSON.parse(localStorage.getItem('aiCoreTaskDrafts') || '[]');
    drafts = drafts.filter(draft => draft.id !== draftId);
    localStorage.setItem('aiCoreTaskDrafts', JSON.stringify(drafts));
    renderDraftBox();
    console.log('✅ 草稿已删除');
}

function closeDraftMenu() {
    const menu = document.getElementById('draftMenu');
    if (menu) menu.classList.add('hidden');
}

function toggleDraftMenu(event) {
    event.stopPropagation();
    const menu = document.getElementById('draftMenu');
    menu.classList.toggle('hidden');
}

function addEmptyTask() {
    document.getElementById('emptyTip').style.display = 'none';
    createTaskRow('', []);
    checkGenerateButton();
}

function addTaskRow() {
    createTaskRow('', []);
    checkGenerateButton();
}

function createTaskRow(promptText, refImages = []) {
    taskCounter++;
    const container = document.getElementById('taskContainer');
    const rowId = `task-${taskCounter}`;

    const html = `
        <div class="task-row bg-white border border-gray-200 rounded-xl p-5 shadow-sm fade-enter flex gap-6 relative" data-id="${rowId}">
            <div class="shrink-0 w-12 flex flex-col gap-2 mt-1">
                <div class="task-number font-bold text-gray-800">需求${document.querySelectorAll('.task-row:not([data-id="jc-modal-row"])').length + 1}</div>
            </div>

            <div class="flex-1 flex flex-col">
                <label class="block text-xs font-medium text-gray-400 mb-2"><span class="text-red-500">*</span> 需求描述</label>
                <div class="relative">
                    <textarea class="prompt-input w-full bg-gray-50 border border-gray-200 rounded-lg p-3 text-sm h-24 resize-none focus:outline-none focus:border-blue-400 focus:bg-white transition" placeholder="支持从表格文档批量粘贴" oninput="onPromptInput(this, '${rowId}')">${promptText}</textarea>
                    <button class="ai-parse-btn ${promptText && promptText.trim() ? 'flex' : 'hidden'} absolute bottom-2 right-2 text-[11px] px-2 py-0.5 rounded-full bg-blue-500 hover:bg-blue-600 text-white transition shadow items-center gap-1" onclick="triggerAiParse('${rowId}', this)" onmouseenter="aiParseButtonEnter('${rowId}', 'jc', this)" onmouseleave="aiParseButtonLeave()" title="AI 解析需求文字">
                        <i class="fa-solid fa-wand-magic-sparkles text-[10px]"></i> AI 解析
                    </button>
                    <div class="ai-inline-panel hidden mt-2 p-3 rounded-lg border border-blue-100 bg-blue-50/60">
                        <div class="ai-inline-loading hidden items-center gap-2 text-xs text-blue-600">
                            <i class="fa-solid fa-spinner fa-spin"></i><span>AI 正在解析...</span>
                        </div>
                        <div class="ai-inline-text text-sm text-gray-700 whitespace-pre-wrap"></div>
                        <button class="ai-inline-adopt-btn hidden mt-2 text-xs px-2 py-1 rounded bg-blue-500 hover:bg-blue-600 text-white" onclick="adoptInlineAiResult(this, 'jc')">采用</button>
                    </div>
                </div>
            </div>

            <div class="flex gap-3 w-[520px] shrink-0">
                <div class="flex-1 border-r border-gray-100 pr-3 border-dashed" data-drop-zone="ref">
                    <label class="block text-xs font-medium text-gray-500 mb-2">内容参考</label>
                    <div class="flex gap-1.5 mb-2">
                        <button class="w-7 h-7 bg-gray-100 hover:bg-gray-200 text-gray-600 rounded transition flex items-center justify-center" onclick="uploadImage(event, '${rowId}', 'ref')" title="上传图片"><i class="fa-solid fa-arrow-up-from-bracket text-xs"></i></button>
                        <button class="w-7 h-7 bg-gray-100 hover:bg-gray-200 text-gray-600 rounded transition flex items-center justify-center" onclick="openGalleryPicker('${rowId}', 'ref')" title="图库"><i class="fa-solid fa-images text-xs"></i></button>
                    </div>
                    <div class="ref-images-preview flex gap-2 flex-wrap">
                        ${(refImages || []).slice(0, 1).map(src => createPreviewThumb(src, 'ref')).join('')}
                    </div>
                </div>

                <div class="flex-1 border-r border-gray-100 pr-3 border-dashed" data-drop-zone="character">
                    <div class="mb-2">
                        <label class="text-xs font-medium text-gray-500 cursor-pointer hover:text-blue-500" onmouseenter="openCharacterMenu(event, '${rowId}')" onmouseleave="scheduleHideCharacterMenu('character')">
                            人设参考 <i class="fa-solid fa-caret-down text-[10px]"></i>
                        </label>
                    </div>
                    <div class="flex gap-1.5 mb-2">
                        <button class="w-7 h-7 bg-gray-100 hover:bg-gray-200 text-gray-600 rounded transition flex items-center justify-center" onclick="uploadImage(event, '${rowId}', 'character')" title="上传图片"><i class="fa-solid fa-arrow-up-from-bracket text-xs"></i></button>
                        <button class="w-7 h-7 bg-gray-100 hover:bg-gray-200 text-gray-600 rounded transition flex items-center justify-center" onclick="openGalleryPicker('${rowId}', 'character')" title="图库"><i class="fa-solid fa-images text-xs"></i></button>
                    </div>
                    <div class="character-ip-tags flex gap-1 flex-wrap mb-1"></div>
                    <div class="character-user-images-preview flex gap-1.5 flex-wrap mt-1"></div>
                </div>

                <div class="flex-1" data-drop-zone="style">
                    <div class="mb-2">
                        <label class="text-xs font-medium text-gray-500 cursor-pointer hover:text-blue-500" onmouseenter="openStyleMenu(event, '${rowId}')" onmouseleave="scheduleHideStyleMenu()">
                            风格参考 <i class="fa-solid fa-caret-down text-[10px]"></i>
                        </label>
                    </div>
                    <div class="flex gap-1.5 mb-2">
                        <button class="w-7 h-7 bg-gray-100 hover:bg-gray-200 text-gray-600 rounded transition flex items-center justify-center" onclick="uploadImage(event, '${rowId}', 'style')" title="上传图片"><i class="fa-solid fa-arrow-up-from-bracket text-xs"></i></button>
                        <button class="w-7 h-7 bg-gray-100 hover:bg-gray-200 text-gray-600 rounded transition flex items-center justify-center" onclick="openGalleryPicker('${rowId}', 'style')" title="图库"><i class="fa-solid fa-images text-xs"></i></button>
                    </div>
                    <div class="style-ip-tags flex gap-1 flex-wrap mb-1"></div>
                    <div class="style-user-images-preview flex gap-1.5 flex-wrap mt-1"></div>
                    <!-- 保留style-text作为隐藏字段 -->
                    <input type="text" class="style-text hidden">
                </div>
            </div>

            <button onclick="deleteTask('${rowId}')" class="absolute top-4 right-4 text-gray-300 hover:text-red-500 transition text-lg">
                <i class="fa-solid fa-xmark"></i>
            </button>
            <!-- hidden divs for internal state compatibility -->
            <div class="edit-image-preview hidden"></div>
            <div class="character-images-preview hidden"></div>
            <div class="style-images-preview hidden"></div>
        </div>
    `;
    container.insertAdjacentHTML('beforeend', html);
    // 有任务时显示顶部按钮行
    document.getElementById('task1ButtonsRow').classList.remove('hidden');
    document.getElementById('task1ButtonsRow').classList.add('flex');
    checkJcBatchAiBtn();
}

function getFirstRowId() {
    const first = document.querySelector('.task-row');
    return first ? first.dataset.id : null;
}

function deleteTask(rowId) {
    const taskRows = document.querySelectorAll('.task-row:not([data-id="jc-modal-row"])');
    // 如果是第一个卡片，则清空内容而不删除
    if (taskRows.length === 1) {
        const row = document.querySelector(`[data-id="${rowId}"]`);
        if (row) {
            row.querySelector('.prompt-input').value = '';
            row.querySelector('.ref-images-preview').innerHTML = '';
            row.querySelector('.edit-image-preview').innerHTML = '';
            row.querySelector('.character-images-preview').innerHTML = '';
            row.querySelector('.style-images-preview').innerHTML = '';
            row.querySelector('.character-user-images-preview').innerHTML = '';
            row.querySelector('.style-user-images-preview').innerHTML = '';
            row.querySelector('.character-ip-tags').innerHTML = '';
            row.querySelector('.style-ip-tags').innerHTML = '';
            row.dataset.characterIps = '[]';
            row.dataset.styleIps = '[]';
            row.querySelector('.style-text').value = '';
            const parseBtn = row.querySelector('.ai-parse-btn');
            if (parseBtn) { parseBtn.classList.add('hidden'); parseBtn.classList.remove('flex'); }
        }
    } else {
        document.querySelector(`[data-id="${rowId}"]`).remove();
        renumberTasks();
        // 若删完无任务，隐藏按钮行
        if (document.querySelectorAll('.task-row:not([data-id="jc-modal-row"])').length === 0) {
            document.getElementById('task1ButtonsRow').classList.add('hidden');
            document.getElementById('task1ButtonsRow').classList.remove('flex');
        }
    }
    checkGenerateButton();
    checkJcBatchAiBtn();
}

function renumberTasks() {
    document.querySelectorAll('.task-row:not([data-id="jc-modal-row"])').forEach((row, idx) => {
        const numEl = row.querySelector('.task-number');
        if (numEl) numEl.textContent = '需求' + (idx + 1);
    });
}

function checkGenerateButton() {
    const btn = document.getElementById('btnGenerate');
    const tasks = document.querySelectorAll('.task-row:not([data-id="jc-modal-row"])');
    if(tasks.length > 0) {
        if (btn) btn.classList.remove('opacity-50', 'cursor-not-allowed');
    } else {
        if (btn) btn.classList.add('opacity-50', 'cursor-not-allowed');
        document.getElementById('emptyTip').style.display = 'flex';
    }
}

// 「一键 AI 解析」按钮显隐：≥2 个文本框有内容时显示
function checkJcBatchAiBtn() {
    const count = Array.from(document.querySelectorAll('.task-row .prompt-input'))
        .filter(ta => ta.value.trim()).length;
    const btn = document.getElementById('jc-batch-ai-parse-btn');
    if (!btn) return;
    if (count >= 2) {
        btn.classList.remove('hidden');
        btn.classList.add('flex');
    } else {
        btn.classList.add('hidden');
        btn.classList.remove('flex');
    }
}

// 批量 AI 解析（教材插画）：展开所有行内联面板，并行请求
async function batchJcAiParse(batchBtn) {
    const rows = Array.from(document.querySelectorAll('.task-row:not([data-id="jc-modal-row"])'))
        .filter(row => row.querySelector('.prompt-input')?.value.trim());
    if (rows.length === 0) return;
    if (batchBtn) {
        batchBtn.disabled = true;
        batchBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin text-[10px]"></i> 解析中';
    }
    // 关闭共享浮框，进入批量展开模式
    closeAiPopup();
    _aiBatchMode = true;
    // 展开所有内联面板（loading 状态）
    rows.forEach(row => {
        const panel = row.querySelector('.ai-inline-panel');
        if (!panel) return;
        panel.querySelector('.ai-inline-text').textContent = '';
        const loading = panel.querySelector('.ai-inline-loading');
        loading.classList.remove('hidden');
        loading.classList.add('flex');
        panel.querySelector('.ai-inline-adopt-btn').classList.add('hidden');
        panel.classList.remove('hidden');
    });
    await Promise.all(rows.map(row => {
        const rowId = row.dataset.id;
        const btn = row.querySelector('.ai-parse-btn');
        return _silentJcAiParse(rowId, btn);
    }));
    if (batchBtn) {
        batchBtn.disabled = false;
        batchBtn.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles text-[10px]"></i> 批量解析';
    }
}

// 单行静默 AI 解析（批量模式下更新内联面板，单行模式下仅缓存结果）
async function _silentJcAiParse(rowId, btn) {
    const row = document.querySelector(`[data-id="${rowId}"]`);
    if (!row) return;
    const prompt = row.querySelector('.prompt-input').value.trim();
    if (!prompt) return;
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin text-[10px]"></i> 解析中';
    }
    try {
        const resp = await fetch('/api/ai-parse', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: prompt })
        });
        const data = await resp.json();
        if (data.success) {
            _aiPopupLastResult['jc_' + rowId] = data.result;
            if (_aiBatchMode) {
                const panel = row.querySelector('.ai-inline-panel');
                if (panel) {
                    const loading = panel.querySelector('.ai-inline-loading');
                    loading.classList.add('hidden');
                    loading.classList.remove('flex');
                    panel.querySelector('.ai-inline-text').textContent = data.result;
                    panel.querySelector('.ai-inline-adopt-btn').classList.remove('hidden');
                }
            }
        } else if (_aiBatchMode) {
            const panel = row.querySelector('.ai-inline-panel');
            if (panel) {
                const loading = panel.querySelector('.ai-inline-loading');
                loading.classList.add('hidden');
                loading.classList.remove('flex');
                panel.classList.add('hidden');
            }
        }
    } catch (e) {
        console.error('[batchJc] parse error for', rowId, e);
        if (_aiBatchMode) {
            const panel = row.querySelector('.ai-inline-panel');
            if (panel) {
                panel.querySelector('.ai-inline-loading').classList.add('hidden');
                panel.classList.add('hidden');
            }
        }
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles text-[10px]"></i> AI 解析';
        }
    }
}

function uploadImage(event, rowId, type) {
    event.preventDefault();
    const uploader = document.getElementById('globalImageUploadInput');
    uploader.dataset.uploadRowId = rowId;
    uploader.dataset.uploadType = type;
    uploader.value = '';

    if (type === 'style' || type === 'character') {
        uploader.setAttribute('multiple', '');
    } else {
        uploader.removeAttribute('multiple');
    }

    uploader.click();
}

function handleFileInputChange(event) {
    const files = Array.from(event.target.files);
    if (!files.length) return;

    const rowId = event.target.dataset.uploadRowId;
    const type = event.target.dataset.uploadType;

    // 处理百变小猿上传
    if (type === 'xy-ref' || type === 'xy-edit') {
        const reqId = rowId.replace('xy-', '');
        const row = document.querySelector(`[data-xy-req-id="${reqId}"]`);
        if (!row) return;
        const previewClass = type === 'xy-edit' ? '.xy-edit-preview' : '.xy-ref-preview';
        const preview = row.querySelector(previewClass);
        if (!preview) return;
        files.forEach(file => {
            const reader = new FileReader();
            reader.onload = e => {
                preview.innerHTML = createPreviewThumb(e.target.result, 'ref');
            };
            reader.readAsDataURL(file);
        });
        return;
    }

    const row = document.querySelector(`[data-id="${rowId}"]`);
    if (!row) return;

    files.forEach((file) => {
        const reader = new FileReader();
        reader.onload = function(e) {
            addPreviewImage(row, type, e.target.result);
        };
        reader.readAsDataURL(file);
    });
}

function addPreviewImage(row, type, imageUrl) {
    const containerClass = {
        ref: '.ref-images-preview',
        edit: '.edit-image-preview',
        style: '.style-user-images-preview',
        character: '.character-user-images-preview'
    };
    const container = row.querySelector(containerClass[type]);
    if (!container) return;

    const previews = container.querySelectorAll('.preview-thumb');
    const maxCount = type === 'style' ? 10 : type === 'character' ? 10 : 1;
    if ((type === 'style' || type === 'character') && previews.length >= maxCount) {
        alert(`${type === 'style' ? '风格参考' : '人设参考'}最多只能上传${maxCount}张图`);
        return;
    }

    if (type === 'ref') {
        container.innerHTML = createPreviewThumb(imageUrl, type);
    } else if (type === 'edit') {
        container.innerHTML = createPreviewThumb(imageUrl, type);
        row.querySelector('.ref-images-preview').innerHTML = '';
        row.querySelector('.style-user-images-preview').innerHTML = '';
        alert('已上传改图文件，内容参考和风格参考已自动清空');
    } else if (type === 'style' || type === 'character') {
        container.insertAdjacentHTML('beforeend', createPreviewThumb(imageUrl, type));
    }
}

function createPreviewThumb(imageUrl, type) {
    return `
        <div class="preview-thumb relative h-12 w-12 rounded-lg overflow-hidden border border-gray-200 cursor-pointer group">
            <img src="${imageUrl}" alt="预览" class="w-full h-full object-cover" onclick="showImagePreview('${imageUrl}')">
            <button type="button" onclick="removePreviewImage(event)" class="absolute bottom-1 right-1 bg-white/90 text-gray-600 hover:text-red-500 rounded-full w-5 h-5 flex items-center justify-center text-[10px] shadow">
                ×
            </button>
        </div>
    `;
}

function removePreviewImage(event) {
    event.stopPropagation();
    const thumb = event.target.closest('.preview-thumb');
    if (thumb) thumb.remove();
}

function createIpTagThumb(ipName, type) {
    const iconPath = (typeof DROPDOWN_ICONS !== 'undefined' && DROPDOWN_ICONS[ipName]) || '';
    const imgHtml = iconPath
        ? `<img src="${iconPath}" alt="${ipName}" class="w-full h-full object-cover" onclick="showImagePreview('${iconPath}')">`
        : `<div class="w-full h-full bg-gray-100 flex items-center justify-center text-gray-400 text-[9px]">${ipName[0]}</div>`;
    return `<div class="preview-thumb ip-tag-thumb relative h-12 w-12 rounded-lg overflow-hidden border border-gray-200 cursor-pointer group" data-ip-name="${ipName}" data-ip-type="${type}">
        <div class="ip-name-bar absolute top-0 left-0 right-0 z-10 bg-black/50 overflow-hidden">
            <span class="ip-name-label block text-[9px] text-white leading-[14px] whitespace-nowrap px-[3px]">${ipName}</span>
        </div>
        ${imgHtml}
        <button type="button" onclick="removeIpTagThumb(event)" class="absolute bottom-1 right-1 bg-white/90 text-gray-600 hover:text-red-500 rounded-full w-5 h-5 flex items-center justify-center text-[10px] shadow">×</button>
    </div>`;
}

function removeIpTagThumb(event) {
    event.stopPropagation();
    const thumb = event.target.closest('.ip-tag-thumb');
    if (!thumb) return;
    const ipName = thumb.dataset.ipName;
    const ipType = thumb.dataset.ipType;
    const row = thumb.closest('[data-id]');
    if (!row) return;
    if (ipType === 'character') {
        let ips = [];
        try { ips = JSON.parse(row.dataset.characterIps || '[]'); } catch(e) {}
        ips = ips.filter(ip => ip !== ipName);
        row.dataset.characterIps = JSON.stringify(ips);
        const menu = document.getElementById('characterMenu');
        if (menu) {
            menu.querySelectorAll('input[type="checkbox"]').forEach(cb => { if (cb.value === ipName) cb.checked = false; });
            _syncMenuCardState(menu);
        }
    } else if (ipType === 'style') {
        let ips = [];
        try { ips = JSON.parse(row.dataset.styleIps || '[]'); } catch(e) {}
        ips = ips.filter(ip => ip !== ipName);
        row.dataset.styleIps = JSON.stringify(ips);
        const menu = document.getElementById('styleMenu');
        if (menu) {
            menu.querySelectorAll('input[type="radio"]').forEach(cb => { if (cb.value === ipName) cb.checked = false; });
            _syncMenuCardState(menu);
        }
        const styleText = row.querySelector('.style-text');
        if (styleText) styleText.value = ips.join('、');
    }
    thumb.remove();
}



function openCharacterMenu(event, rowId) {
    event.stopPropagation();
    currentCharacterTaskId = rowId;
    const menu = document.getElementById('characterMenu');
    const rect = event.currentTarget.getBoundingClientRect();
    menu.style.top = (rect.bottom + 5) + 'px';
    menu.style.left = (rect.left) + 'px';
    menu.classList.remove('hidden');
    cancelHideCharacterMenu();
    // 同步复选框状态到当前行
    const row = document.querySelector(`[data-id="${rowId}"]`);
    let selectedIps = [];
    try { selectedIps = JSON.parse(row?.dataset?.characterIps || '[]'); } catch(e) {}
    menu.querySelectorAll('input[type="checkbox"]').forEach(cb => {
        cb.checked = selectedIps.includes(cb.value);
    });
    _syncMenuCardState(menu);
}

function scheduleHideCharacterMenu(type) {
    const menu = document.getElementById('characterMenu');
    if (hideCharacterMenuTimeout) clearTimeout(hideCharacterMenuTimeout);
    hideCharacterMenuTimeout = setTimeout(() => {
        if (menu) menu.classList.add('hidden');
    }, 120);
}

function cancelHideCharacterMenu() {
    if (hideCharacterMenuTimeout) {
        clearTimeout(hideCharacterMenuTimeout);
        hideCharacterMenuTimeout = null;
    }
}

function openStyleMenu(event, rowId) {
    event.stopPropagation();
    currentStyleTaskId = rowId;
    const menu = document.getElementById('styleMenu');
    const rect = event.currentTarget.getBoundingClientRect();
    menu.style.top = (rect.bottom + 5) + 'px';
    menu.style.left = (rect.left) + 'px';
    menu.classList.remove('hidden');
    cancelHideStyleMenu();
    // 同步 radio 到当前行状态
    const row = document.querySelector(`[data-id="${rowId}"]`);
    let selectedStyles = [];
    try { selectedStyles = JSON.parse(row?.dataset?.styleIps || '[]'); } catch(e) {}
    menu.querySelectorAll('input[type="radio"]').forEach(cb => {
        cb.checked = selectedStyles.includes(cb.value);
    });
    _syncMenuCardState(menu);
}

function scheduleHideStyleMenu() {
    const menu = document.getElementById('styleMenu');
    if (hideStyleMenuTimeout) clearTimeout(hideStyleMenuTimeout);
    hideStyleMenuTimeout = setTimeout(() => {
        if (menu) menu.classList.add('hidden');
    }, 120);
}

function cancelHideStyleMenu() {
    if (hideStyleMenuTimeout) {
        clearTimeout(hideStyleMenuTimeout);
        hideStyleMenuTimeout = null;
    }
}

function isValidUrl(string) {
    try {
        new URL(string);
        return true;
    } catch (_) {
        return false;
    }
}

function jcSelectCount(n, btn) {
    jcSelectedCount = n;
    document.querySelectorAll('#jc-count-btns .jc-count-btn').forEach(b => {
        b.classList.remove('border-blue-500', 'text-blue-600', 'font-bold', 'bg-blue-50');
        b.classList.add('border-gray-200', 'text-gray-600');
    });
    btn.classList.remove('border-gray-200', 'text-gray-600');
    btn.classList.add('border-blue-500', 'text-blue-600', 'font-bold', 'bg-blue-50');
}

async function startGeneration() {
    const tasks = [];
    const rows = document.querySelectorAll('.task-row');

    rows.forEach((row, idx) => {
        const prompt = row.querySelector('.prompt-input').value.trim();
        if (!prompt) return;

        const refPreview = row.querySelector('.ref-images-preview');
        const refImages = Array.from(refPreview.querySelectorAll('.preview-thumb img')).map(img => img.src);
        const editPreview = row.querySelector('.edit-image-preview');
        const editImages = Array.from(editPreview.querySelectorAll('.preview-thumb img')).map(img => img.src);

        // 人设：从settings后台获取系统IP图片和提示词，同时读取用户上传的图片
        const charSettings = getCharacterSettingsForRow(row);
        const charUserImages = Array.from(row.querySelectorAll('.character-user-images-preview .preview-thumb img')).map(img => img.src);

        // 风格：从settings后台获取系统IP图片和名称，同时读取用户上传的图片
        const styleSettings = getStyleSettingsForRow(row);
        const styleUserImages = Array.from(row.querySelectorAll('.style-user-images-preview .preview-thumb img')).map(img => img.src);

        const finalPrompt = charSettings.prompt ? `${charSettings.prompt}\n${prompt}` : prompt;
        // 若用户未指定尺寸/比例，默认使用 4:3
        const hasSizeKeyword = /\d+\s*[:x×\/]​\s*\d+|尺寸|宽高|比例|横版|竖版|纵版|aspect|ratio|\d+px/i.test(prompt);
        const finalPromptWithSize = hasSizeKeyword ? finalPrompt : finalPrompt + '，画面比例为4:3';
        // 存储选中的人设/风格IP名称，供进度页需求卡片展示
        const selectedCharIps = (() => { try { return JSON.parse(row.dataset.characterIps || '[]'); } catch(e) { return []; } })();
        const selectedStyleIps = (() => { try { return JSON.parse(row.dataset.styleIps || '[]'); } catch(e) { return []; } })();

        tasks.push({
            task_id: idx + 1,
            prompt: finalPromptWithSize,
            user_prompt: prompt,
            ref_image_urls: refImages,
            character_image_urls: [...charSettings.images, ...charUserImages],
            character_user_image_urls: charUserImages,
            style_image_urls: [...styleSettings.images, ...styleUserImages].slice(0, 10),
            style_user_image_urls: styleUserImages,
            style_text: styleSettings.styleText,
            edit_image_url: editImages.length > 0 ? editImages[0] : null,
            generate_count: jcSelectedCount,
            character_ip_names: selectedCharIps,
            style_ip_names: selectedStyleIps
        });
    });

    if (tasks.length === 0) {
        alert('请至少填写一个需求');
        return;
    }

    const thisTaskNumber = await reserveNextTaskNumber();
    const isFirstBatch = (activeGenerationBatch === null && pendingBatchQueue.length === 0);

    console.log('生成请求 payload:', tasks);

    fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tasks: tasks, batch_id: thisTaskNumber, category: '教材插画' })
    })
    .then(async response => {
        const text = await response.text();
        if (!response.ok) {
            console.error('生成接口返回错误:', response.status, text);
            alert('生成请求失败，请检查后端接口或网络。');
            return;
        }
        console.log('生成接口返回:', text);

        // 将任务记录到总任务列表
        addTaskToList(thisTaskNumber, tasks, isFirstBatch ? '进行中' : '正在排队');
        saveTaskRecord(allTasks.find(t => t.taskNumber === thisTaskNumber));

        // 重置新建任务页到初始状态
        document.getElementById('taskContainer').innerHTML = '';
        taskCounter = 0;
        addEmptyTask();

        if (isFirstBatch) {
            // 没有其他批次在跑，直接激活并开始轮询
            activeGenerationBatch = { taskNumber: thisTaskNumber, tasks: tasks };
            currentGeneratingTaskId = 1;
            startPolling();
        } else {
            // 已有批次在跑，加入等待队列
            pendingBatchQueue.push({ taskNumber: thisTaskNumber, tasks: tasks });
        }
        renderInProgressCards();
    })
    .catch(error => {
        console.error('生成请求异常:', error);
        alert('生成请求异常，请查看控制台日志。');
    });
}

function startPolling() {
    if (pollingInterval) clearInterval(pollingInterval);
    pollingInterval = setInterval(pollStatus, 2000);
    pollStatus();
}

async function pollStatus() {
    if (!activeGenerationBatch) return;
    const batchNum = activeGenerationBatch.taskNumber;
    try {
        console.log(`轮询 /api/status?batch_id=${batchNum}`);
        const response = await fetch(`/api/status?batch_id=${batchNum}`);
        if (!response.ok) {
            throw new Error(`状态接口返回 ${response.status}`);
        }
        const data = await response.json();
        console.log('状态返回', data);

        const total = data.total || 0;
        const completed = data.completed || 0;
        const results = data.results || [];

        const progress = total > 0 ? Math.round((completed / total) * 100) : 0;

        // 计算已完成需求数（所有图片均已生成完毕的需求）
        const totalReqs = activeGenerationBatch && activeGenerationBatch.tasks ? activeGenerationBatch.tasks.length : 0;
        const completedReqs = results.filter(r => {
            if (!r.result_urls || r.result_urls.length === 0) return false;
            const gc = activeGenerationBatch && activeGenerationBatch.tasks ? (activeGenerationBatch.tasks.find(t => t.task_id === r.task_id) || {}).generate_count || 4 : 4;
            return r.result_urls.slice(0, gc).every(u => u && u !== 'failed' && u !== '');
        }).length;

        // 只有当前在活跃批次的进度详情页时才更新进度条
        if (currentDetailTaskNumber === batchNum) {
            const bar = document.getElementById('mainProgressBar');
            const text = document.getElementById('mainProgressText');
            bar.style.width = progress + '%';
            text.innerText = `${progress}% (${completedReqs}/${totalReqs})`;
            updateImagesInView(results);
        }

        // 百变小猿结果页实时更新
        const xyProgressView = document.getElementById('view-xy-progress');
        if (xyProgressView && !xyProgressView.classList.contains('hidden') && xyCurrentDetailBatchNum === batchNum) {
            xyUpdateProgressUI(completed, total, progress);
            xyUpdateImagesInView(results, batchNum);
        }

        // 更新总任务列表中活跃批次的进度百分比
        const t = allTasks.find(t => t.taskNumber === batchNum);
        if (t) {
            t.progressPct = progress;
            // 把结果保存到快照（供历史查看）
            if (results.length > 0) {
                t.resultSnapshots = results;
            }
            if (typeof window.bqHandlePollUpdate === 'function') {
                window.bqHandlePollUpdate({ batchNum, total, completed, results, progress, taskEntry: t });
            }
            // 自动将生成完成的图片保存到对应图库 tab
            const _col = t.category && t.category.startsWith('表情动态')
                ? 'biaoqing'
                : ({ '教材插画': 'jiaocai', '百变小猿': 'xiaoyuan' }[t.category] || 'jiaocai');
            results.forEach(r => {
                const _taskInfo = activeGenerationBatch && activeGenerationBatch.tasks
                    ? activeGenerationBatch.tasks.find(tk => tk.task_id === r.task_id)
                    : null;
                const _prompt = _taskInfo ? (_taskInfo.prompt || '') : '';
                (r.result_urls || []).forEach(imgUrl => {
                    if (imgUrl && imgUrl !== 'failed' && imgUrl !== '' && !_galleryAddedUrls.has(imgUrl)) {
                        _galleryAddedUrls.add(imgUrl);
                        addToGallery({
                            url: imgUrl,
                            sourceUrl: imgUrl,
                            prompt: _prompt,
                            imageType: 'generated',
                            characterIps: _taskInfo ? (_taskInfo.character_ip_names || []) : [],
                            styleIps: _taskInfo ? (_taskInfo.style_ip_names || []) : [],
                        }, _col).catch(err => {
                            console.warn('[Gallery] 自动保存图片失败:', err.message || err);
                        });
                    }
                });
            });
        }

        if (total > 0 && completed >= total && progress === 100) {
            clearInterval(pollingInterval);
            pollingInterval = null;

            // 更新总任务状态为已完成
            if (t) {
                t.status = '已完成';
                t.progressPct = 100;
                // 用生成结果图更新预览图
                const donePreviewImgs = [];
                for (const r of results) {
                    for (const u of (r.result_urls || [])) {
                        if (u && u !== 'failed' && u !== '' && donePreviewImgs.length < 2) donePreviewImgs.push(u);
                    }
                    if (donePreviewImgs.length >= 2) break;
                }
                if (donePreviewImgs.length > 0) t.previewImgs = donePreviewImgs;
                saveTaskRecord(t);  // 持久化完成状态和结果快照
            }

            // 当前在活跃批次详情页时，更新UI
            if (currentDetailTaskNumber === batchNum) {
                const text = document.getElementById('mainProgressText');
                const bar = document.getElementById('mainProgressBar');
                text.innerText = '生成完成！';
                text.classList.remove('text-blue-500');
                text.classList.add('text-green-500');
                bar.classList.remove('bg-blue-500');
                bar.classList.add('bg-green-500');
                document.querySelectorAll('.img-loader').forEach(loader => {
                    loader.style.opacity = '0';
                    setTimeout(() => loader.style.display = 'none', 500);
                });
            }

            // 百变小猿结果页完成态
            if (xyProgressView && !xyProgressView.classList.contains('hidden') && xyCurrentDetailBatchNum === batchNum) {
                xyOnAllComplete(batchNum);
            }
            if (typeof window.bqHandlePollComplete === 'function') {
                window.bqHandlePollComplete({ batchNum, results, taskEntry: t });
            }

            // badge 通知：如果当前不在总任务页/进度详情页，增加未读数
            if (!isOnTaskOrProgressView) {
                unreadCompletedCount++;
                updateBadge();
            }

            renderTaskList();
            activeGenerationBatch = null;

            // 自动激活等待队列中的下一个批次
            if (pendingBatchQueue.length > 0) {
                const nextBatch = pendingBatchQueue.shift();
                activeGenerationBatch = nextBatch;
                currentGeneratingTaskId = 1;
                // 将下一个批次状态从"正在排队"改为"进行中"
                const nextTask = allTasks.find(t => t.taskNumber === nextBatch.taskNumber);
                if (nextTask) {
                    nextTask.status = '进行中';
                }
                renderTaskList();
                // 如果当前正在看下一个批次的页面，刷新显示（从排队变为生成中）
                if (currentDetailTaskNumber === nextBatch.taskNumber) {
                    openTaskDetail(nextBatch.taskNumber);
                }
                startPolling();
            }
        }
    } catch (error) {
        console.error('轮询失败:', error);
    }
}

// 仅更新当前进度视图中的图片（不影响历史详情），使用批次号定位避免id冲突
function updateImagesInView(results) {
    if (!activeGenerationBatch) return;
    const batchNum = activeGenerationBatch.taskNumber;
    results.forEach((result) => {
        if (result.result_urls && Array.isArray(result.result_urls)) {
            result.result_urls.forEach((imgUrl, idx) => {
                const slot = document.getElementById(`res-img-b${batchNum}-task-${result.task_id}-${idx + 1}`);
                if (slot) {
                    const img = slot.querySelector('img');
                    const loader = slot.querySelector('.img-loader');
                    if (loader) {
                        if (imgUrl === 'failed' || imgUrl === null || imgUrl === '') {
                            const span = loader.querySelector('span');
                            if (span) span.innerText = '生成失败';
                            loader.style.opacity = '1';
                        } else {
                            if (img) {
                                img.src = imgUrl;
                                img.dataset.imgSrc = imgUrl;
                                img.classList.remove('opacity-0');
                                img.classList.add('opacity-100');
                            }
                            loader.style.opacity = '0';
                            setTimeout(() => loader.style.display = 'none', 300);
                            const actionsDiv = slot.querySelector('.slot-actions');
                            if (actionsDiv) actionsDiv.classList.remove('hidden');
                            _addImgCheckbox(slot);
                        }
                    }
                }
            });

            // 检查当前任务是否全部完成，切换到下一任务的"正在生成"状态
            updateNextImageStatus(result.task_id, batchNum);
        }
    });
}

function renderProgressCards(tasks, resultSnapshots, batchNum, isQueued, isPaused) {
    const container = document.getElementById('progressContainer');
    if (!tasks || tasks.length === 0) {
        container.innerHTML = '<div class="bg-white rounded-xl border border-gray-200 shadow-sm p-6 text-center text-gray-500">当前没有可展示的任务。</div>';
        return;
    }

    const sortedTasks = [...tasks].sort((a, b) => (Number(a.task_id) || 0) - (Number(b.task_id) || 0));
    container.innerHTML = '';

    // 重置当前生成的任务ID为第一个（仅对活跃批次有意义）
    currentGeneratingTaskId = 1;

    sortedTasks.forEach((task, idx) => {
        const promptSummary = (task.user_prompt || task.prompt || '未填写需求描述').substring(0, 80);

        const contentImages = task.ref_image_urls || [];
        const charStyleImages = [
            ...(task.character_user_image_urls || []),
            ...(task.style_user_image_urls || [])
        ];

        // 判断这个任务是否正在生成（仅对活跃批次的第一个任务）
        const isGenerating = task.task_id === currentGeneratingTaskId;

        // 从快照中查找该任务的已有结果
        const taskSnapshot = resultSnapshots ? resultSnapshots.find(r => r.task_id === task.task_id) : null;

        // 图片槽id加入批次号，避免多批次间id冲突
        const slotPrefix = `res-img-b${batchNum}-task-${task.task_id}`;

        const card = `
            <div class="fade-enter bg-white rounded-xl border border-gray-200 shadow-sm p-6 mb-4" data-task-id="${task.task_id}">
                <div class="flex gap-6 items-start">
                    <div class="shrink-0 w-40 self-stretch flex flex-col" style="${task.generate_count === 4 ? 'max-height:340px;' : ''}overflow:hidden;">
                        <div class="flex items-start justify-between mb-2 shrink-0">
                            <div class="text-sm font-bold text-gray-700">需求${task.task_id}</div>
                            <div class="flex items-center gap-1.5">
                                <button onclick="openJcRegenModal(${batchNum},${task.task_id},event)" class="text-gray-400 hover:text-green-500 transition" title="重新生成">
                                    <i class="fa-solid fa-rotate-right text-xs"></i>
                                </button>
                                <button onclick="copyRequirement(${task.task_id}, this)" class="text-gray-400 hover:text-blue-500 transition" title="复制该需求至项目页">
                                    <i class="fa-solid fa-copy"></i>
                                </button>
                            </div>
                        </div>
                        <div class="overflow-y-auto flex-1 min-h-0${task.generate_count === 4 ? ' no-scrollbar' : ''}" tabindex="0">
                        <p class="text-xs text-gray-500 mb-3 leading-relaxed whitespace-pre-wrap">${promptSummary}</p>
                        ${task.edit_image_url ? `
                            <div class="text-[10px] text-gray-400 mb-2">改图文件：</div>
                            <div class="w-12 h-12 rounded-lg overflow-hidden border border-gray-200 cursor-pointer">
                                <img src="${task.edit_image_url}" alt="改图文件" class="w-full h-full object-cover" onclick="showImagePreview('${task.edit_image_url}')">
                            </div>
                        ` : ''}
                        ${contentImages.length > 0 ? `
                            <div class="text-[10px] text-gray-400 mb-1 mt-2">内容参考：</div>
                            <div class="flex gap-1 flex-wrap mb-1">
                                ${contentImages.slice(0, 3).map(imgUrl => `
                                    <div class="w-8 h-8 rounded overflow-hidden border border-gray-200 cursor-pointer shrink-0">
                                        <img src="${imgUrl}" alt="内容参考图" class="w-full h-full object-cover" onclick="showImagePreview('${imgUrl}')">
                                    </div>
                                `).join('')}
                            </div>
                        ` : ''}
                        ${charStyleImages.length > 0 ? `
                            <div class="text-[10px] text-gray-400 mb-1 mt-1">人设/风格：</div>
                            <div class="flex gap-1 flex-wrap mb-1">
                                ${charStyleImages.slice(0, 3).map(imgUrl => `
                                    <div class="w-8 h-8 rounded overflow-hidden border border-gray-200 cursor-pointer shrink-0">
                                        <img src="${imgUrl}" alt="参考图" class="w-full h-full object-cover" onclick="showImagePreview('${imgUrl}')">
                                    </div>
                                `).join('')}
                            </div>
                        ` : ''}
                        ${(task.character_ip_names && task.character_ip_names.length > 0) || (task.style_ip_names && task.style_ip_names.length > 0) ? (() => {
                            const allIps = [
                                ...(task.character_ip_names || []).map(n => ({ n })),
                                ...(task.style_ip_names || []).map(n => ({ n }))
                            ];
                            const cards = allIps.map(({ n }) => {
                                const iconPath = DROPDOWN_ICONS[n] || '';
                                const imgEl = iconPath
                                    ? `<img src="${iconPath}" alt="${n}" class="w-full h-full object-cover" onclick="showImagePreview('${iconPath}')">`
                                    : `<div class="w-full h-full bg-gray-100 flex items-center justify-center text-gray-400 text-[8px]">${n[0]}</div>`;
                                return `<div class="ip-tag-thumb relative w-8 h-8 rounded overflow-hidden border border-gray-200 cursor-pointer shrink-0 group">
                                    <div class="ip-name-bar absolute top-0 left-0 right-0 z-10 bg-black/50 overflow-hidden"><span class="ip-name-label block text-[9px] text-white leading-[14px] whitespace-nowrap px-[3px]">${n}</span></div>
                                    ${imgEl}
                                </div>`;
                            }).join('');
                            return `<div class="text-[10px] text-gray-400 mb-1 mt-1">人设/风格标签：</div><div class="flex gap-1 flex-wrap mb-1">${cards}</div>`;
                        })() : ''}
                        </div>
                    </div>
                    <div class="flex-1">
                        <div class="${task.generate_count === 4 ? 'grid-cols-4' : 'grid-cols-2'} grid gap-4">
                            ${Array.from({length: task.generate_count || 4}, (_, k) => k + 1).map(i => {
                                const snapshotUrl = taskSnapshot && taskSnapshot.result_urls && taskSnapshot.result_urls[i-1];
                                const hasFinalImg = snapshotUrl && snapshotUrl !== 'failed' && snapshotUrl !== '' && snapshotUrl !== null;
                                const isFailed = snapshotUrl === 'failed' || snapshotUrl === '';
                                return `
                                <div class="aspect-[4/3] bg-gray-50 rounded-lg border border-gray-100 flex items-center justify-center relative overflow-hidden group" id="${slotPrefix}-${i}">
                                    <div class="img-loader absolute inset-0 flex flex-col items-center justify-center text-gray-400 bg-gray-50 z-10" style="${hasFinalImg ? 'display:none' : ''}">
                                        ${(!isQueued && !isPaused && isGenerating && !taskSnapshot) ? '<img src="/static/loading.gif" style="width:120px;height:50px;" />' : ''}
                                        <span class="text-xs">${isFailed ? '生成失败' : isQueued ? '正在排队' : isPaused ? '暂停生成' : (isGenerating && !taskSnapshot) ? '' : taskSnapshot ? '生成失败' : '正在排队'}</span>
                                    </div>
                                    <img src="${hasFinalImg ? snapshotUrl : ''}" class="w-full h-full object-contain ${hasFinalImg ? 'opacity-100' : 'opacity-0'} transition-opacity duration-500 cursor-pointer" onclick="this.src && showImagePreview(this.src)" />
                                    ${hasFinalImg ? `<label class="absolute top-1.5 left-1.5 z-20 cursor-pointer" onclick="event.stopPropagation()"><input type="checkbox" class="img-select-check w-4 h-4 rounded cursor-pointer" style="accent-color:#3b82f6" onchange="onImgCheckChange(this)"></label>` : ''}
                                    <div class="slot-actions absolute bottom-2 right-2 flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity ${hasFinalImg ? '' : 'hidden'}">
                                        <button onclick="openJcEditSlotModal(event,'${slotPrefix}-${i}')" class="bg-purple-500/70 hover:bg-purple-600 text-white rounded-full w-7 h-7 flex items-center justify-center text-sm" title="以此图为参考重新生成"><i class="fa-solid fa-pen" style="font-size:11px;"></i></button>
                                        <button onclick="downloadImage(event, this.closest('div[id]').querySelector('img').dataset.imgSrc || this.closest('div[id]').querySelector('img').getAttribute('src'))" class="bg-black/70 hover:bg-black text-white rounded-full w-7 h-7 flex items-center justify-center text-sm" title="下载"><i class="fa-solid fa-download"></i></button>
                                        <button onclick="sendImage(event, this.closest('div[id]').querySelector('img').dataset.imgSrc || this.closest('div[id]').querySelector('img').getAttribute('src'), ${task.task_id})" class="bg-blue-500/70 hover:bg-blue-600 text-white rounded-full w-7 h-7 flex items-center justify-center text-sm" title="以改图文件发送至项目页"><i class="fa-solid fa-share"></i></button>
                                    </div>
                                </div>
                            `}).join('')}
                        </div>
                    </div>
                </div>
            </div>
        `;
        container.insertAdjacentHTML('beforeend', card);
    });
}

function updateNextImageStatus(completedTaskId, batchNum) {
    // 检查completedTaskId的4张图都是否已完成（显示或失败）
    let allImagesOfCurrentTaskCompleted = true;
    for (let i = 1; i <= 4; i++) {
        const slot = document.getElementById(`res-img-b${batchNum}-task-${completedTaskId}-${i}`);
        if (slot) {
            const loader = slot.querySelector('.img-loader');
            // 如果loader还显示，说明还未完成
            if (loader && loader.style.display !== 'none') {
                allImagesOfCurrentTaskCompleted = false;
                break;
            }
        }
    }

    // 如果当前任务完成且不是最后一个任务，切换到下一个任务
    if (allImagesOfCurrentTaskCompleted && completedTaskId === currentGeneratingTaskId) {
        const nextTaskId = completedTaskId + 1;
        if (document.querySelector(`[data-task-id="${nextTaskId}"]`)) {
            currentGeneratingTaskId = nextTaskId;

            // 更新下一个任务的显示
            for (let i = 1; i <= 4; i++) {
                const slot = document.getElementById(`res-img-b${batchNum}-task-${nextTaskId}-${i}`);
                if (slot) {
                    const loader = slot.querySelector('.img-loader');
                    if (loader) {
                        // 添加旋转图标
                        const existingIcon = loader.querySelector('img.loading-gif');
                        if (!existingIcon) {
                            const icon = document.createElement('img');
                            icon.src = '/static/loading.gif';
                            icon.className = 'loading-gif';
                            icon.style.cssText = 'width:120px;height:50px;';
                            loader.insertBefore(icon, loader.firstChild);
                        }
                        // 更新文字
                        const span = loader.querySelector('span');
                        if (span) span.innerText = '';
                    }
                }
            }
        }
    }
}

function pauseCurrentTask() {
    // 只暂停当前详情页对应的任务
    const t = allTasks.find(t => t.taskNumber === currentDetailTaskNumber);
    if (!t || t.status !== '进行中') return;

    // 通知后端跳过式暂停
    fetch('/api/pause', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ batch_id: currentDetailTaskNumber }) });

    // 停止轮询
    if (pollingInterval) clearInterval(pollingInterval);
    pollingInterval = null;

    // 更新状态
    t.status = '已暂停';
    saveTaskRecord(t);
    if (activeGenerationBatch && activeGenerationBatch.taskNumber === currentDetailTaskNumber) {
        activeGenerationBatch = null;
    }

    // 所有未完成的图片槽显示"暂停生成"
    const batchNum = currentDetailTaskNumber;
    document.querySelectorAll(`[id^="res-img-b${batchNum}-task-"]`).forEach(slot => {
        const loader = slot.querySelector('.img-loader');
        if (loader && loader.style.display !== 'none') {
            const icon = loader.querySelector('i');
            if (icon) icon.remove();
            const span = loader.querySelector('span');
            if (span) span.innerText = '暂停生成';
            loader.style.opacity = '1';
            loader.style.display = '';
        }
    });

    // 隐藏暂停按钮
    const pauseBtn = document.getElementById('btnPauseTask');
    if (pauseBtn) pauseBtn.classList.add('hidden');

    renderTaskList();

    // 自动激活等待队列中的下一个批次
    if (pendingBatchQueue.length > 0) {
        const nextBatch = pendingBatchQueue.shift();
        activeGenerationBatch = nextBatch;
        currentGeneratingTaskId = 1;
        const nextTask = allTasks.find(t => t.taskNumber === nextBatch.taskNumber);
        if (nextTask) nextTask.status = '进行中';
        renderTaskList();
        if (currentDetailTaskNumber === nextBatch.taskNumber) {
            openTaskDetail(nextBatch.taskNumber);
        }
        startPolling();
    }
}

function copyTask(taskId) {
    // 找到当前详情页对应的任务
    const t = allTasks.find(t => t.taskNumber === currentDetailTaskNumber);
    const task = t ? t.tasks.find(tk => tk.task_id === taskId) : null;
    if (!task) return;

    // 记录来源进度页
    lastDetailTaskNumberBeforeEdit = currentDetailTaskNumber;
    showView('view-input');
    document.getElementById('taskContainer').innerHTML = '';
    taskCounter = 0;
    createTaskRow(task.prompt, task.ref_image_urls || []);

    const _t1 = setTimeout(() => {
        pendingSetupTimeouts = pendingSetupTimeouts.filter(id => id !== _t1);
        const taskRows = document.querySelectorAll('.task-row');
        const currentRow = taskRows[0];
        if (currentRow) {
            if (task.edit_image_url) {
                const editPreview = currentRow.querySelector('.edit-image-preview');
                editPreview.innerHTML = createPreviewThumb(task.edit_image_url, 'edit');
            }
            if (task.character_user_image_urls && task.character_user_image_urls.length > 0) {
                const charPreview = currentRow.querySelector('.character-user-images-preview');
                if (charPreview) charPreview.innerHTML = task.character_user_image_urls.map(imgUrl => createPreviewThumb(imgUrl, 'character')).join('');
            }
            if (task.style_user_image_urls && task.style_user_image_urls.length > 0) {
                const stylePreview = currentRow.querySelector('.style-user-images-preview');
                if (stylePreview) stylePreview.innerHTML = task.style_user_image_urls.map(imgUrl => createPreviewThumb(imgUrl, 'style')).join('');
            }
            if (task.style_text) {
                const styleInput = currentRow.querySelector('.style-text');
                styleInput.value = task.style_text;
            }
        }
    }, 100);
    pendingSetupTimeouts.push(_t1);
    checkGenerateButton();
}

function copyRequirement(taskId, btnEl) {
    // 找到当前详情页对应的任务
    const t = allTasks.find(t => t.taskNumber === currentDetailTaskNumber);
    const task = t ? t.tasks.find(tk => tk.task_id === taskId) : null;
    if (!task) return;

    const projectName = (t && t.category) || '教材插画';

    // 后台填入，不跳转页面
    // 判断第一个需求行是否为空，为空则直接填入，否则新建
    const existingRows = document.querySelectorAll('.task-row');
    const firstRow = existingRows[0];
    const firstIsEmpty = firstRow && (
        !firstRow.querySelector('.prompt-input').value.trim() &&
        !firstRow.querySelector('.ref-images-preview .preview-thumb') &&
        !firstRow.querySelector('.edit-image-preview .preview-thumb') &&
        !firstRow.querySelector('.character-user-images-preview .preview-thumb') &&
        !firstRow.querySelector('.style-user-images-preview .preview-thumb') &&
        !(firstRow.dataset.characterIps && JSON.parse(firstRow.dataset.characterIps || '[]').length > 0) &&
        !(firstRow.dataset.styleIps && JSON.parse(firstRow.dataset.styleIps || '[]').length > 0) &&
        !firstRow.querySelector('.style-text').value.trim()
    );

    if (firstIsEmpty) {
        // 直接填入第一行
        fillTaskRow(firstRow, task);
    } else {
        addTaskRow();
        const _t2 = setTimeout(() => {
            pendingSetupTimeouts = pendingSetupTimeouts.filter(id => id !== _t2);
            const rows = document.querySelectorAll('.task-row');
            fillTaskRow(rows[rows.length - 1], task);
        }, 100);
        pendingSetupTimeouts.push(_t2);
    }
    checkGenerateButton();
    _showInlineSuccess(btnEl, `已复制该需求至「${projectName}」中`);
}

function fillTaskRow(row, task) {
    if (!row) return;
    // 使用原始用户需求描述（不含系统IP提示词）
    row.querySelector('.prompt-input').value = task.user_prompt || task.prompt;
    if (task.ref_image_urls && task.ref_image_urls.length > 0) {
        row.querySelector('.ref-images-preview').innerHTML = task.ref_image_urls.map(imgUrl => createPreviewThumb(imgUrl, 'ref')).join('');
    }
    if (task.edit_image_url) {
        row.querySelector('.edit-image-preview').innerHTML = createPreviewThumb(task.edit_image_url, 'edit');
    }
    // 用户上传的人设图片：显示缩略图
    if (task.character_user_image_urls && task.character_user_image_urls.length > 0) {
        const charUserPreview = row.querySelector('.character-user-images-preview');
        if (charUserPreview) charUserPreview.innerHTML = task.character_user_image_urls.map(imgUrl => createPreviewThumb(imgUrl, 'character')).join('');
    }
    // 系统IP人设：以图片卡片形式回填
    if (task.character_ip_names && task.character_ip_names.length > 0) {
        row.dataset.characterIps = JSON.stringify(task.character_ip_names);
        const charTags = row.querySelector('.character-ip-tags');
        if (charTags) charTags.innerHTML = task.character_ip_names.map(ip => createIpTagThumb(ip, 'character')).join('');
    }
    // 用户上传的风格图片：显示缩略图
    if (task.style_user_image_urls && task.style_user_image_urls.length > 0) {
        const styleUserPreview = row.querySelector('.style-user-images-preview');
        if (styleUserPreview) styleUserPreview.innerHTML = task.style_user_image_urls.map(imgUrl => createPreviewThumb(imgUrl, 'style')).join('');
    }
    // 系统IP风格：以图片卡片形式回填
    if (task.style_ip_names && task.style_ip_names.length > 0) {
        row.dataset.styleIps = JSON.stringify(task.style_ip_names);
        const styleTags = row.querySelector('.style-ip-tags');
        if (styleTags) styleTags.innerHTML = task.style_ip_names.map(s => createIpTagThumb(s, 'style')).join('');
        const styleText = row.querySelector('.style-text');
        if (styleText) styleText.value = task.style_ip_names.join('、');
    }
    // 根据文本内容同步 AI 解析按钮显隐
    const promptInput = row.querySelector('.prompt-input');
    const aiBtn = row.querySelector('.ai-parse-btn');
    if (promptInput && aiBtn) {
        const hasText = !!promptInput.value.trim();
        aiBtn.classList.toggle('hidden', !hasText);
        aiBtn.classList.toggle('flex', hasText);
    }
}

function downloadImage(event, imgSrc) {
    event.stopPropagation();
    if (!imgSrc) return;

    const link = document.createElement('a');
    link.href = imgSrc;
    link.download = `generated-image-${Date.now()}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    showToast('图片已下载');
}

function sendImage(event, imgSrc, taskId) {
    event.stopPropagation();
    if (!imgSrc) return;

    const t = allTasks.find(t => t.taskNumber === currentDetailTaskNumber);
    const projectName = (t && t.category) || '教材插画';

    // 后台填入，不跳转页面
    // 判断第一个需求行是否为空，为空则填入，否则新建
    const existingRowsSend = document.querySelectorAll('.task-row');
    const firstRowSend = existingRowsSend[0];
    const firstIsEmptySend = firstRowSend && (
        !firstRowSend.querySelector('.prompt-input').value.trim() &&
        !firstRowSend.querySelector('.ref-images-preview .preview-thumb') &&
        !firstRowSend.querySelector('.edit-image-preview .preview-thumb') &&
        !firstRowSend.querySelector('.character-user-images-preview .preview-thumb') &&
        !firstRowSend.querySelector('.style-user-images-preview .preview-thumb') &&
        !(firstRowSend.dataset.characterIps && JSON.parse(firstRowSend.dataset.characterIps || '[]').length > 0) &&
        !(firstRowSend.dataset.styleIps && JSON.parse(firstRowSend.dataset.styleIps || '[]').length > 0) &&
        !firstRowSend.querySelector('.style-text').value.trim()
    );

    if (firstIsEmptySend) {
        firstRowSend.querySelector('.ref-images-preview').innerHTML = createPreviewThumb(imgSrc, 'ref');
    } else {
        addTaskRow();
        const _t3 = setTimeout(() => {
            pendingSetupTimeouts = pendingSetupTimeouts.filter(id => id !== _t3);
            const taskRows = document.querySelectorAll('.task-row');
            const lastRow = taskRows[taskRows.length - 1];
            if (lastRow) {
                lastRow.querySelector('.ref-images-preview').innerHTML = createPreviewThumb(imgSrc, 'ref');
            }
        }, 100);
        pendingSetupTimeouts.push(_t3);
    }
    checkGenerateButton();
    _showInlineSuccess(event.currentTarget, `已复制该图至「${projectName}」中`);
}


// 点击总任务按钮：如果来自进度页进入编辑页，第一次返回该进度页
function goToTaskList() {
    unreadCompletedCount = 0;
    updateBadge();
    if (lastDetailTaskNumberBeforeEdit !== null) {
        const num = lastDetailTaskNumberBeforeEdit;
        lastDetailTaskNumberBeforeEdit = null;
        openTaskDetail(num);
    } else {
        showView('view-task-list');
    }
}

function updateBadge() {
    const badge = document.getElementById('taskBadge');
    if (!badge) return;
    if (unreadCompletedCount > 0) {
        badge.textContent = unreadCompletedCount;
        badge.classList.remove('hidden');
    } else {
        badge.classList.add('hidden');
    }
}







document.addEventListener('DOMContentLoaded', function() {
    document.getElementById('globalImageUploadInput').addEventListener('change', handleFileInputChange);
    document.getElementById('settingsImageUploadInput').addEventListener('change', handleSettingsImageUpload);
    addEmptyTask();
    renderDraftBox();
    initSettingsPage();

    // 添加大按钮
    const mainContent = document.getElementById('view-input');
    const mainCard = document.getElementById('jc-main-card');
    if (mainContent && mainCard && !document.getElementById('btnGenerate')) {
        // 添加需求按钮（全宽虚线样式，内嵌到主卡片内）
        const addBtnDiv = document.createElement('div');
        addBtnDiv.innerHTML = `
            <button onclick="addTaskRow()" class="w-full border border-dashed border-gray-300 rounded-lg py-2.5 text-3xl font-bold leading-none text-gray-500 hover:border-blue-500 hover:text-blue-600 transition">+</button>
        `;
        mainCard.appendChild(addBtnDiv);

        // 分隔线
        const hrEl = document.createElement('hr');
        hrEl.className = 'border-gray-200';
        mainCard.appendChild(hrEl);

        // 添加生成数量选择器
        const countDiv = document.createElement('div');
        countDiv.innerHTML = `
            <div class="font-bold text-gray-800 mb-3">生成数量</div>
            <div class="flex gap-2" id="jc-count-btns">
                <button onclick="jcSelectCount(1, this)" data-count="1" class="jc-count-btn px-5 py-1.5 border-2 border-gray-200 rounded-md text-sm text-gray-600 hover:border-blue-400 hover:text-blue-600 transition font-medium">1 张</button>
                <button onclick="jcSelectCount(2, this)" data-count="2" class="jc-count-btn px-5 py-1.5 border-2 border-blue-500 rounded-md text-sm text-blue-600 font-bold bg-blue-50 transition">2 张</button>
                <button onclick="jcSelectCount(4, this)" data-count="4" class="jc-count-btn px-5 py-1.5 border-2 border-gray-200 rounded-md text-sm text-gray-600 hover:border-blue-400 hover:text-blue-600 transition font-medium">4 张</button>
            </div>
        `;
        mainCard.appendChild(countDiv);

        // 添加开始生成按钮
        const btnDiv = document.createElement('div');
        btnDiv.className = 'flex justify-center pt-2';
        btnDiv.innerHTML = '<button id="btnGenerate" onclick="startGeneration()" class="bg-blue-500 hover:bg-blue-600 text-white text-base font-bold px-20 py-3 rounded-lg shadow transition">开始生成</button>';
        mainCard.appendChild(btnDiv);

        // 生成中任务预览卡片区（卡片外部，如不存在则创建）
        if (!document.getElementById('jc-inprogress-cards')) {
            const ipDiv = document.createElement('div');
            ipDiv.id = 'jc-inprogress-cards';
            ipDiv.className = 'hidden flex flex-col gap-3';
            mainContent.appendChild(ipDiv);
        }
        renderInProgressCards();
    }
});

// ===== AI 解析功能 =====

// ─── AI 弹框共享状态 ───────────────────────────────────────────────────────────
let _aiPopupPinned = false;          // 是否被点击固定（不随鼠标移出自动关闭）
let _aiPopupHideTimer = null;        // hover 移出延迟隐藏计时器
let _aiPopupActiveBtnEl = null;      // 当前绑定的按钮元素（用于滚动跟随重定位）
const _aiPopupLastResult = {};       // 最近一次结果缓存，key: `${source}_${rowId}`
let _aiBatchMode = false;            // 批量解析/润色展开状态，此时禁用 hover 浮框

// 文本框内容变化：控制 AI 解析按钮显隐
function onPromptInput(textarea, rowId) {
    const btn = textarea.parentElement.querySelector('.ai-parse-btn');
    if (btn) {
        const hasText = !!textarea.value.trim();
        btn.classList.toggle('hidden', !hasText);
        btn.classList.toggle('flex', hasText);
    }
    checkGenerateButton();
    checkJcBatchAiBtn();
}

// 点击 AI 解析按钮
async function triggerAiParse(rowId, btn) {
    const row = document.querySelector(`[data-id="${rowId}"]`);
    if (!row) return;
    const prompt = row.querySelector('.prompt-input').value.trim();
    if (!prompt) return;

    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin text-[10px]"></i> 解析中';

    _positionAiPopup(btn);
    _applyAiPopupTheme('jc');
    document.getElementById('aiParsePopupText').textContent = '';
    document.getElementById('aiParseLoading').classList.remove('hidden');
    document.getElementById('aiParseAdoptBtn').classList.add('hidden');
    const popup = document.getElementById('aiParsePopup');
    popup.dataset.rowId = rowId;
    popup.dataset.source = 'jc';
    document.getElementById('ai-parse-popup-title').textContent = 'AI 解析结果';
    popup.classList.remove('hidden');
    _aiPopupPinned = true;

    try {
        const resp = await fetch('/api/ai-parse', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: prompt })
        });
        const data = await resp.json();

        if (data.success) {
            document.getElementById('aiParseLoading').classList.add('hidden');
            document.getElementById('aiParsePopupText').textContent = data.result;
            document.getElementById('aiParseAdoptBtn').classList.remove('hidden');
            _aiPopupLastResult['jc_' + rowId] = data.result;
        } else {
            closeAiPopup();
            alert('AI 解析失败：' + (data.error || '未知错误'));
        }
    } catch (e) {
        closeAiPopup();
        alert('请求失败：' + e.message);
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles text-[10px]"></i> AI 解析';
    }
}

// 定位弹框到按钮右下方（内部执行，不操作滚动监听）
function _doPositionAiPopup(btn) {
    const popup = document.getElementById('aiParsePopup');
    const rect = btn.getBoundingClientRect();
    const popupW = 320;
    let left = rect.left;
    let top = rect.bottom + 8;
    if (left + popupW > window.innerWidth - 8) left = window.innerWidth - popupW - 8;
    if (top + 260 > window.innerHeight) top = rect.top - 260 - 8;
    popup.style.left = left + 'px';
    popup.style.top  = top  + 'px';
}

// 滚动时跟随按钮重定位
function _onScrollUpdatePopup() {
    if (_aiPopupActiveBtnEl) _doPositionAiPopup(_aiPopupActiveBtnEl);
}

// 定位弹框：存储活跃按钮，并注册滚动跟随
function _positionAiPopup(btn) {
    _aiPopupActiveBtnEl = btn;
    window.removeEventListener('scroll', _onScrollUpdatePopup, true);
    window.addEventListener('scroll', _onScrollUpdatePopup, true);
    _doPositionAiPopup(btn);
}

// 关闭弹框，清理所有状态
function closeAiPopup() {
    window.removeEventListener('scroll', _onScrollUpdatePopup, true);
    _aiPopupActiveBtnEl = null;
    _aiPopupPinned = false;
    clearTimeout(_aiPopupHideTimer);
    const popup = document.getElementById('aiParsePopup');
    popup.classList.add('hidden');
    popup.dataset.rowId = '';
}

// 切换弹框颜色主题：'jc' → 蓝色，'xy' → 紫色
function _applyAiPopupTheme(source) {
    document.getElementById('aiParsePopup').dataset.theme = source === 'xy' ? 'purple' : 'blue';
}

// 弹框 mouseenter：取消延迟关闭
function _aiPopupMouseEnter() {
    clearTimeout(_aiPopupHideTimer);
}

// 弹框 mouseleave：若非 pinned 则延迟关闭
function _aiPopupMouseLeave() {
    if (!_aiPopupPinned) {
        _aiPopupHideTimer = setTimeout(closeAiPopup, 200);
    }
}

// 按钮 mouseenter：有缓存结果时重新显示弹框
function aiParseButtonEnter(rowId, source, btn) {
    if (_aiBatchMode) return; // 批量展开期间禁用 hover 浮框
    clearTimeout(_aiPopupHideTimer);
    const popup = document.getElementById('aiParsePopup');
    // 弹框已 pinned（AI 正在生成或已生成），仅更新位置绑定
    if (!popup.classList.contains('hidden') && _aiPopupPinned) {
        _aiPopupActiveBtnEl = btn;
        return;
    }
    const key = source + '_' + rowId;
    const cached = _aiPopupLastResult[key];
    if (cached === undefined) return; // 从未解析，hover 不触发显示
    _aiPopupActiveBtnEl = btn;
    _positionAiPopup(btn);
    _applyAiPopupTheme(source);
    popup.dataset.rowId = String(rowId);
    popup.dataset.source = source;
    document.getElementById('ai-parse-popup-title').textContent = source === 'xy' ? 'AI 润色结果' : 'AI 解析结果';
    document.getElementById('aiParsePopupText').textContent = cached;
    document.getElementById('aiParseLoading').classList.add('hidden');
    document.getElementById('aiParseAdoptBtn').classList.remove('hidden');
    popup.classList.remove('hidden');
}

// 按钮 mouseleave：若非 pinned 则延迟关闭
function aiParseButtonLeave() {
    if (!_aiPopupPinned) {
        _aiPopupHideTimer = setTimeout(closeAiPopup, 200);
    }
}

// 采用 AI 解析结果
function adoptAiResult() {
    const popup = document.getElementById('aiParsePopup');
    const rowId = popup.dataset.rowId;
    const source = popup.dataset.source || 'jc';
    const text  = document.getElementById('aiParsePopupText').textContent;
    if (rowId && text) {
        if (source === 'xy') {
            const row = document.querySelector(`[data-xy-req-id="${rowId}"]`);
            if (row) {
                row.querySelector('.xy-prompt').value = text;
                const btn = row.querySelector('.ai-parse-btn');
                if (btn) { btn.classList.remove('hidden'); btn.classList.add('flex'); }
            }
        } else {
            const row = document.querySelector(`[data-id="${rowId}"]`);
            if (row) {
                row.querySelector('.prompt-input').value = text;
                checkGenerateButton();
            }
        }
    }
    closeAiPopup();
}

// 关闭全部批量内联面板，退出批量模式
function closeAllInlinePanels() {
    document.querySelectorAll('.ai-inline-panel').forEach(p => p.classList.add('hidden'));
    _aiBatchMode = false;
}

// 点击内联面板「采用」：填入对应行，关闭所有批量面板
function adoptInlineAiResult(btn, source) {
    const panel = btn.closest('.ai-inline-panel');
    if (!panel) return;
    const text = panel.querySelector('.ai-inline-text').textContent;
    if (!text) return;
    const row = panel.closest('.task-row, .xy-req-row');
    if (!row) return;
    if (source === 'xy') {
        const textarea = row.querySelector('.xy-prompt');
        if (textarea) {
            textarea.value = text;
            const aiBtn = row.querySelector('.ai-parse-btn');
            if (aiBtn) { aiBtn.classList.remove('hidden'); aiBtn.classList.add('flex'); }
            checkXyBatchAiBtn();
        }
    } else {
        const textarea = row.querySelector('.prompt-input');
        if (textarea) {
            textarea.value = text;
            checkGenerateButton();
            checkJcBatchAiBtn();
        }
    }
    closeAllInlinePanels();
}

// 点弹框外区域关闭
document.addEventListener('click', function(e) {
    if (_aiBatchMode) {
        if (!e.target.closest('.ai-inline-panel')
            && !e.target.closest('#jc-batch-ai-parse-btn')
            && !e.target.closest('#xy-batch-ai-polish-btn')) {
            closeAllInlinePanels();
        }
        return;
    }
    const popup = document.getElementById('aiParsePopup');
    if (!popup || popup.classList.contains('hidden')) return;
    if (!popup.contains(e.target) && !e.target.closest('.ai-parse-btn')) {
        closeAiPopup();
    }
});

// ===== AI 解析功能 END =====

        // ===== 设置页 =====
const SETTINGS_STORAGE_KEY = 'aiCoreGlobalSettingsV1';

// 系统默认IP列表：这些IP的图片应存储到服务端 static/images/system_ips/ 目录
// 格式：{ 场景名: { 维度名: [IP名称列表] } }
const SYSTEM_DEFAULT_IPS = {
    '教材插画': {
        '人设参考': ['小猿', '思思', '天天']
    }
};

function isSystemDefaultIp(scene, dimension, ip) {
    return !!(SYSTEM_DEFAULT_IPS[scene] && SYSTEM_DEFAULT_IPS[scene][dimension] && SYSTEM_DEFAULT_IPS[scene][dimension].includes(ip));
}

// 将系统IP图片上传到服务端并返回本地URL（供后续调用替代base64存储）
async function saveSystemIpImageToServer(ipName, base64DataUrl) {
    try {
        const resp = await fetch('/api/system-ip-image', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ip_name: ipName, image_data: base64DataUrl })
        });
        if (resp.ok) {
            const data = await resp.json();
            return data.url;
        }
    } catch (e) {
        console.warn('系统IP图片服务端保存失败，使用本地存储:', e);
    }
    return null;
}
const settingsTreeData = [
    {
        id: 'scene-jiaocai',
        name: '教材插画',
        dimensions: [
            { id: 'dim-character', name: '人设参考', ips: ['低年级思思', '低年级小天', '高年级思思', '高年级小天', '小猿', '小猿(实景版)', '思思妈妈', '思思爸爸', '小天妈妈', '小天爸爸', 'Daisy', 'Frank', 'Lily', 'Luke', '英语机器人'] },
            { id: 'dim-style', name: '风格参考', ips: ['线图', '绘本', '写实', '实景'] }
        ]
    },
    {
        id: 'scene-xiaoyuan',
        name: '百变小猿',
        dimensions: [
            { id: 'dim-xy-style', name: '风格参考', ips: ['线图', '绘本', '扁平', '3D', '厚涂'] }
        ]
    },
    {
        id: 'scene-biaoqing',
        name: '表情动态',
        dimensions: [
            { id: 'dim-bq-character', name: '人设参考', ips: [] },
            { id: 'dim-bq-style', name: '风格参考', ips: [] }
        ]
    }
];

const settingsGalleryAssets = [
    'https://placehold.co/800x600/E9F2FF/2F5ECA?text=Gallery+01',
    'https://placehold.co/800x600/F0F9FF/0E7490?text=Gallery+02',
    'https://placehold.co/800x600/FEF3C7/92400E?text=Gallery+03',
    'https://placehold.co/800x600/ECFDF5/166534?text=Gallery+04',
    'https://placehold.co/800x600/FCE7F3/9D174D?text=Gallery+05',
    'https://placehold.co/800x600/EEF2FF/3730A3?text=Gallery+06'
];

let settingsState = {
    expandedScenes: new Set(['教材插画']),
    expandedDimensions: new Set(['教材插画::人设参考']),
    current: {
        scene: '教材插画',
        dimension: '人设参考',
        selectedIps: ['小猿']
    },
    store: {},
    selectedImageIndexes: new Set(),
    gallerySelectedIndexes: new Set(),
    promptSaveTimer: null,
    uploadReplaceMeta: null,
    treeFilter: ''
};

function settingsKey(scene, dimension, ip) {
    return `${scene}__${dimension}__${ip}`;
}

function seedSettingsStore() {
    const seeded = {};
    settingsTreeData.forEach(scene => {
        scene.dimensions.forEach(dim => {
            dim.ips.forEach(ip => {
                const key = settingsKey(scene.name, dim.name, ip);
                seeded[key] = { images: [], prompt: '' };
            });
        });
    });
    // 教材插画 人设参考 - 低年级思思
    const key_低年级思思 = settingsKey('教材插画', '人设参考', '低年级思思');
    seeded[key_低年级思思] = {
        images: [
            '/static/images/textbook/characters/sisi_junior/card.jpg',
            '/static/images/textbook/characters/sisi_junior/views.jpg'
        ],
        prompt: '角色名称：思思\n发型：黑色齐肩短发，额前刘海，左侧固定2枚彩色发夹（粉+绿），发型轮廓不可修改；\n五官：圆润鹅蛋脸，大眼睛+棕色瞳孔，小巧鼻子，腮红位置与参考图一致；\n体型：1:4头身!!，120cm学生比例!!，肢体结构与参考图完全一致；\n默认服装：白T恤+浅蓝背带裤+黑绿星星鞋。\n人物风格：严格复刻参考图的2D动漫卡通风格，干净流畅线条，平涂色彩+柔和渐变阴影，明亮清新色调。\n默认尺寸4:3\n【防错指令】同一场景中固定人设仅出现 1 次，禁止任何形式的人物复制、克隆或重复形象。'
    };

    // 教材插画 人设参考 - 低年级小天
    const key_低年级小天 = settingsKey('教材插画', '人设参考', '低年级小天');
    seeded[key_低年级小天] = {
        images: [
            '/static/images/textbook/characters/xiaotian_junior/card.jpg',
            '/static/images/textbook/characters/xiaotian_junior/views.jpg'
        ],
        prompt: '角色名称：小天\n发型：黑色短碎发，头顶固定小呆毛，发际线轮廓不可修改；\n五官：圆润方脸，大眼睛+棕色瞳孔，露齿笑基础表情（可调整）；\n体型：1:4头身!!，120cm学生比例!!，肢体结构与参考图完全一致；\n默认服装：黄黑拼色T恤+黑黄条纹运动裤+黄黑帆布鞋。\n人物风格：严格复刻参考图的2D动漫卡通风格，干净流畅线条，平涂色彩+柔和渐变阴影，明亮清新色调。\n默认尺寸4:3\n【防错指令】同一场景中固定人设仅出现 1 次，禁止任何形式的人物复制、克隆或重复形象。'
    };

    // 教材插画 人设参考 - 高年级思思
    const key_高年级思思 = settingsKey('教材插画', '人设参考', '高年级思思');
    seeded[key_高年级思思] = {
        images: [
            '/static/images/textbook/characters/sisi_senior/01.jpg',
            '/static/images/textbook/characters/sisi_senior/views.jpg'
        ],
        prompt: '角色名称：思思\n发型：黑色齐肩短发，额前刘海，左侧固定2枚彩色发夹（粉+绿），发型轮廓不可修改；\n五官：圆润鹅蛋脸，大眼睛+棕色瞳孔，小巧鼻子，腮红位置与参考图一致；\n体型：1:6头身!!，160cm学生比例!!，肢体结构与参考图完全一致，不可更改；\n默认服装：白T恤+浅蓝背带裤+黑绿星星鞋。\n人物风格：严格复刻参考图的2D动漫卡通风格，干净流畅线条，平涂色彩+柔和渐变阴影，明亮清新色调。\n默认尺寸4:3\n【防错指令】同一场景中固定人设仅出现 1 次，禁止任何形式的人物复制、克隆或重复形象。'
    };

    // 教材插画 人设参考 - 高年级小天
    const key_高年级小天 = settingsKey('教材插画', '人设参考', '高年级小天');
    seeded[key_高年级小天] = {
        images: [
            '/static/images/textbook/characters/xiaotian_senior/01.jpg',
            '/static/images/textbook/characters/xiaotian_senior/views.jpg'
        ],
        prompt: '角色名称：小天\n发型：黑色短碎发，头顶固定小呆毛，发际线轮廓不可修改；\n五官：圆润方脸，大眼睛+棕色瞳孔，露齿笑基础表情（可调整）；\n体型：1:6头身!!160cm学生比例!!肢体结构与参考图完全一致,不可更改；\n默认服装：黄黑拼色T恤+黑黄条纹运动裤+黄黑帆布鞋。\n人物风格：严格复刻参考图的2D动漫卡通风格，干净流畅线条，平涂色彩+柔和渐变阴影，明亮清新色调。\n默认尺寸4:3\n【防错指令】同一场景中固定人设仅出现 1 次，禁止任何形式的人物复制、克隆或重复形象。'
    };

    // 教材插画 人设参考 - 小猿
    const key_小猿JC = settingsKey('教材插画', '人设参考', '小猿');
    seeded[key_小猿JC] = {
        images: ['/static/images/textbook/characters/xiaoyuan/01.jpg'],
        prompt: '一个名为"小猿"IP形象，Q版比例（头大身小，头的高度比身体略高一点）。\n外貌特征：头部和四肢和手脚的毛发为深灰色[通体为深灰色]。面部区域为浅桃色，呈心形包围眼睛和嘴巴。小猿正面视角头顶的发尖位于头顶右后方，呈现出一个向画面右侧平滑延伸的尖角。两侧圆形耳朵（外深灰、内碳黑）。大而圆的眼睛，黑色瞳孔带高光，带着灿烂的笑容，上排露出一颗白色的单齿。明确强调:角色手指和脚趾都为深灰色!!5指!!没有鼻子!!!没有尾巴!!!角色默认穿鞋!!!\n穿着打扮：身穿鲜红色短袖T恤，胸前有一个白色和红色拼色的"猿猴"抽象标志。下身穿着红色短裤，裤腿底部有白色包边。双臂和双腿裸露部分为深灰色。脚穿带有红色底部边缘的白色运动鞋。\n默认尺寸4:3\n【防错指令】同一场景中，固定人设仅出现 1 次，禁止任何形式的人物复制、克隆或重复形象。'
    };

    // 教材插画 人设参考 - 小猿(实景版)
    const key_小猿实景 = settingsKey('教材插画', '人设参考', '小猿(实景版)');
    seeded[key_小猿实景] = {
        images: ['/static/images/textbook/characters/xiaoyuan_real/01.jpg'],
        prompt: '角色名称：高年级小猿\n体型比例：1:2 头身比例（典型的大头小身体），\n头部特征：头部呈圆润的球形，由黑色（外侧和发顶）和浅米色（面部）拼色组成。黑发呈一个整体造型，头顶有一个向画面右侧的发尖突起。正面发尖朝右！！双耳圆大，内耳为黑色。\n五官细节：面部为浅米色，大而圆润的黑瞳孔眼睛，眼神友善。腮红位置位于两眼下方，色调柔和。面部无鼻子结构！！\n手部：手掌为黑色手掌，五指结构。\n默认服装：\n全身：一件鲜艳的橙色长袖上衣配长裤。\n上装细节：中央有一个白色和橙色拼色的"猿猴"抽象标志，衣领处有两条黄色卫衣连帽抽绳带。\n鞋子：橙色拼白色运动鞋。\n艺术风格：2D动漫卡通风格，干净封闭轮廓线，赛璐璐平涂（Cel-shaded），柔和渐变阴影，清新明亮色调。\n默认尺寸4:3\n【防错指令】同一场景中固定人设仅出现 1 次，禁止任何形式的人物复制、克隆或重复形象（不包括照镜子）。'
    };

    // 教材插画 人设参考 - 思思妈妈
    const key_思思妈妈 = settingsKey('教材插画', '人设参考', '思思妈妈');
    seeded[key_思思妈妈] = {
        images: ['/static/images/textbook/characters/sisi_mom/01.jpg'],
        prompt: '角色名称：思思妈妈\n发型：黑色齐肩短发，中分偏侧分，发尾微翘，发型轮廓不可修改；\n五官：鹅蛋脸，大眼睛+棕色瞳孔，戴蓝色耳饰，笑容表情（可调整）；\n体型：成年人1:7.5头身，肢体结构与参考图完全一致；\n默认服装：淡紫色V领针织衫+深灰半身裙+黑色低跟鞋。\n人物风格：严格复刻参考图的2D动漫卡通风格，干净流畅线条，平涂色彩+柔和渐变阴影，明亮清新色调。\n默认尺寸4:3\n【防错指令】同一场景中固定人设仅出现 1 次，禁止任何形式的人物复制、克隆或重复形象。'
    };

    // 教材插画 人设参考 - 思思爸爸
    const key_思思爸爸 = settingsKey('教材插画', '人设参考', '思思爸爸');
    seeded[key_思思爸爸] = {
        images: ['/static/images/textbook/characters/sisi_dad/01.jpg'],
        prompt: '角色名称：思思爸爸\n发型：黑色偏分短发，戴黑框眼镜，发型轮廓不可修改；\n五官：成熟方脸，细眉，棕色瞳孔，温和微笑表情（可调整）；\n体型：成年人1:7.5头身，肢体结构与参考图完全一致；\n默认服装：格纹衬衫+橄榄绿V领背心+深棕长裤+黑皮鞋。\n人物风格：严格复刻参考图的2D动漫卡通风格，干净流畅线条，平涂色彩+柔和渐变阴影，明亮清新色调。\n默认尺寸4:3\n【防错指令】同一场景中固定人设仅出现 1 次，禁止任何形式的人物复制、克隆或重复形象。'
    };

    // 教材插画 人设参考 - 小天妈妈
    const key_小天妈妈 = settingsKey('教材插画', '人设参考', '小天妈妈');
    seeded[key_小天妈妈] = {
        images: ['/static/images/textbook/characters/xiaotian_mom/01.jpg'],
        prompt: '角色名称：小天妈妈\n发型：黑色长卷发，大波浪，发型轮廓不可修改；\n五官：鹅蛋脸，大眼睛+灰色瞳孔，眼下有一颗痣，露齿笑表情（可调整）；\n体型：成年人1:7.5头身，肢体结构与参考图完全一致；\n默认服装：粉色翻领衬衫+米白色阔腿裤+棕色低跟鞋。\n人物风格：严格复刻参考图的2D动漫卡通风格，干净流畅线条，平涂色彩+柔和渐变阴影，明亮清新色调。\n默认尺寸4:3\n【防错指令】同一场景中固定人设仅出现 1 次，禁止任何形式的人物复制、克隆或重复形象。'
    };

    // 教材插画 人设参考 - 小天爸爸
    const key_小天爸爸 = settingsKey('教材插画', '人设参考', '小天爸爸');
    seeded[key_小天爸爸] = {
        images: ['/static/images/textbook/characters/xiaotian_dad/01.jpg'],
        prompt: '角色名称：小天爸爸\n发型：黑色短碎发，头顶有小呆毛（继承小天发型特征），发型轮廓不可修改；\n五官：成熟方脸，浓眉，棕色瞳孔，开朗笑容表情（可调整）；\n体型：成年人1:7.5头身，肢体结构与参考图完全一致；\n默认服装：蓝色翻领polo衫+深棕长裤+黑皮鞋。\n人物风格：严格复刻参考图的2D动漫卡通风格，干净流畅线条，平涂色彩+柔和渐变阴影，明亮清新色调。\n默认尺寸4:3\n【防错指令】同一场景中固定人设仅出现 1 次，禁止任何形式的人物复制、克隆或重复形象。'
    };

    // 教材插画 人设参考 - Daisy
    const key_Daisy = settingsKey('教材插画', '人设参考', 'Daisy');
    seeded[key_Daisy] = {
        images: ['/static/images/textbook/characters/daisy/01.jpg'],
        prompt: '角色名称：Daisy\n体型比例：1:4 头身比例，11岁少年体态，站姿端庄笔挺，具有文静感。\n发型特征：黑色齐肩直短发，发顶分缝偏左；左侧额前固定两枚平行排列的红色平行一字发夹（如原图）。发型轮廓不可修改。\n五官细节：圆润鹅蛋脸，拥有大而明亮的黑色 pupil 眼睛，眼神清澈温和。嘴角微翘带有一抹恬静的微笑。腮红位置位于两颊中上部，色调柔和。\n默认服装：\n上装：深蓝色立领长袖外套，领子、袖口和下摆带有浅蓝色和白色条纹装饰。内穿带有浅蓝色领口和白色系带（系结）的白色水手服领衬衫。\n下装：同色系深蓝色百褶短裙。\n鞋履：白色中筒袜，顶部带有两条深蓝色横条纹；搭配一双深品红色（或深玫瑰色）和白色拼色板鞋。\n艺术风格：2D动漫卡通风格，干净封闭轮廓线，赛璐璐平涂（Cel-shaded），柔和渐变阴影，清新明亮色调。\n默认尺寸4:3\n【防错指令】同一场景中固定人设仅出现 1 次，禁止任何形式的人物复制、克隆或重复形象。'
    };

    // 教材插画 人设参考 - Frank（图片来自Frank文件夹，描述来自Lily.txt中的Frank角色说明）
    const key_Frank = settingsKey('教材插画', '人设参考', 'Frank');
    seeded[key_Frank] = {
        images: ['/static/images/textbook/characters/frank/01.jpg'],
        prompt: '角色名称：Frank\n体型比例：1:4 头身比例，11岁少年体态，站姿笔挺，富有活力感。\n发型特征：黑色酷感短发，发顶向上抓起呈现出尖锐的纹理；额前佩戴一条醒目的红色运动头巾，并在脑后系结，露出额头。\n五官细节：圆润鹅蛋脸，拥有浓密的黑色剑眉和大而有神的黑色瞳孔；眼神充满自信，嘴角微翘带有一抹微笑；面颊带有标志性的淡粉色腮红。\n默认服装：\n上装：深浅蓝色拼接的拉链立领运动外套，胸部以上为浅蓝色，腹部及袖子为深蓝色，两侧带有斜插口袋设计。\n下装：深蓝色同色系运动长裤，裤脚处有浅蓝色条纹细节。\n鞋履：红白相间的运动鞋。\n艺术风格：2D动漫卡通风格，干净封闭轮廓线，赛璐璐平涂（Cel-shaded），柔和渐变阴影，清新明亮色调。\n默认尺寸4:3\n【防错指令】同一场景中固定人设仅出现 1 次，禁止任何形式的人物复制、克隆或重复形象。'
    };

    // 教材插画 人设参考 - Lily（图片来自Lily文件夹，描述来自Frank.txt中的Lily角色说明）
    const key_Lily = settingsKey('教材插画', '人设参考', 'Lily');
    seeded[key_Lily] = {
        images: ['/static/images/textbook/characters/lily/01.jpg'],
        prompt: '角色名称：Lily\n体型比例：1:4 头身，11岁小女孩比例（约 120cm 身高），身形纤细。\n发型特征：深棕色齐肩中长发，发尾微翘；额前带有自然层次的刘海，露出眉毛。\n五官细节：圆润鹅蛋脸，戴着蓝色大圆框眼镜；大眼睛搭配黑色瞳孔，眼神明亮；小巧的鼻子，脸颊带有淡粉色腮红。\n默认服装：\n上装：内穿白色长袖衬衫，外搭浅蓝色工装风马甲（带口袋设计）。\n下装：黄色直筒短裙。\n配饰/鞋履：白色中筒袜搭配深蓝色系带运动鞋，鞋头带有白色防撞设计。\n艺术风格：2D动漫卡通风格，干净封闭轮廓线，赛璐璐平涂（Cel-shaded），柔和渐变阴影，清新明亮色调。\n默认尺寸4:3\n【防错指令】同一场景中固定人设仅出现 1 次，禁止任何形式的人物复制、克隆或重复形象。'
    };

    // 教材插画 人设参考 - Luke
    const key_Luke = settingsKey('教材插画', '人设参考', 'Luke');
    seeded[key_Luke] = {
        images: ['/static/images/textbook/characters/luke/01.jpg'],
        prompt: '角色名称：Luke\n体型比例：1:4 头身比例，11岁小男孩身形，体态挺拔自然。\n发型特征：深咖啡色短发，发型干练有层次感，额前为不规则碎刘海，整体轮廓蓬松。\n五官细节：圆润鹅蛋脸，拥有大而明亮的深褐色瞳孔；眉毛较粗，表情开朗自信；鼻头小巧，腮红位于眼下位置，色调柔和。\n默认服装：\n上装：内穿白蓝拼接圆领 T 恤，外搭一件带有黄色抽绳的紫色连帽拉链夹克。夹克左胸有黄色星星徽章，双臂处有深色臂章细节。\n下装：深蓝色宽松工装长裤，侧面带有口袋设计。\n鞋履：深蓝色拼白色运动平底鞋。\n艺术风格：2D动漫卡通风格，干净封闭轮廓线，赛璐璐平涂（Cel-shaded），柔和渐变阴影，清新明亮色调。\n默认尺寸4:3\n【防错指令】同一场景中固定人设仅出现 1 次，禁止任何形式的人物复制、克隆或重复形象。'
    };

    // 教材插画 人设参考 - 英语机器人
    const key_英语机器人 = settingsKey('教材插画', '人设参考', '英语机器人');
    seeded[key_英语机器人] = {
        images: ['/static/images/textbook/characters/robot/01.jpg'],
        prompt: '角色名称：英语机器人\n体型比例：1:6 青少年比例，标准学生体态，非 Q 版。\n头部特征：亮银色金属球形头部，正面为圆角矩形蓝色 LED 格点显示屏，屏幕中心有一条水平高亮白光横轴。\n肢体结构：银灰色金属机械手臂与双腿，关节处结构清晰，黑色机械手掌。\n默认服装：红白蓝三色拼接短袖翻领校服，颈部系红领巾；下身为深蓝色带侧条纹运动短裤。\n鞋履配置：纯白色简约运动板鞋。\n艺术风格：2D 动漫卡通风格，干净流畅的黑色闭合线条，平涂色彩（Cel-shaded），明快清晰的色调。\n默认尺寸4:3\n【防错指令】同一场景中固定人设仅出现 1 次，禁止任何形式的人物复制、克隆或重复形象。'
    };
    const key_线图风格 = settingsKey('百变小猿', '风格参考', '线图');
    seeded[key_线图风格] = {
        images: ['/static/images/versatile_ape/styles/xiaoyuan_lineart_01.jpg'],
        prompt: '一个名为"小猿"的IP形象，2头身Q版（头身比1:1，头略大）。头部、四肢包括手脚全部为深灰色，手脚和四肢为一体、禁止分层.面部浅肤色，带淡粉色腮红边缘虚化，无鼻孔、无尾巴。小猿正面视角头顶的发尖位于头顶右后方，呈现出一个向画面右侧平滑延伸的尖角。两侧圆形耳朵（外深灰、内碳黑）。五官为大眼睛黑色瞳孔带高光，表情阳光可爱。\n手指/脚趾都为五指结构，脚默认穿鞋!!保持角色设计完全一致，不改变比例、颜色和结构。\n基础款服装：黄短袖 + 蓝背带裤 + 白鞋。风格：风格为二次元Q版、清晰描边、平涂上色、线条圆润、色彩明亮、治愈童趣风，默认纯白背景。画布比例1:1。\n要求：生成时请严格保持上述配置、2头身比例。用户未指定时按默认动作、服装、背景生图，用户指定时按用户指定的表情、动作、服装、背景生图。'
    };

    const key_绘本风格 = settingsKey('百变小猿', '风格参考', '绘本');
    seeded[key_绘本风格] = {
        images: ['/static/images/versatile_ape/styles/xiaoyuan_picturebook_01.jpg'],
        prompt: '一个名为"小猿"的IP形象，严格的2头身Q版比例（头身比1:1，头大身小）。小猿除面部外,通体为深灰色，手脚四肢为一体禁止分割,面部浅肤色，带淡粉色腮红边缘虚化，禁止出现鼻子！！尾巴！！小猿正面头顶的发尖,位于头顶右后方，呈现出一个向画面右侧平滑延伸的尖角。两侧圆形耳朵（外深灰、内碳黑）。五官为大眼睛黑色瞳孔带高光，表情阳光可爱。\n手指/脚趾都为五指结构，脚默认穿鞋！！保持角色设计与参考图完全一致，不改变比例、颜色和造型结构。\n基础款服装：粉色针织开衫 + 蓝紫色碎花围巾 + 棕色格纹长裤 + 米白色鞋子。\n画风： 扁平绘本插画风格，带有明显的蜡笔沙砾质感，色彩鲜亮，无勾线，块面，色块过渡自然，默认纯白背景。画布比例1:1。\n要求：生成时请严格保持上述配置、2头身比例。用户未指定时按默认动作、服装、背景生图，用户指定时按用户指定的表情、动作、服装、背景生图。'
    };

    const key_扁平风格 = settingsKey('百变小猿', '风格参考', '扁平');
    seeded[key_扁平风格] = {
        images: ['/static/images/versatile_ape/styles/xiaoyuan_flat_01.jpg'],
        prompt: '一个名为"小猿"的IP形象，严格的2头身Q版比例（头身比1:1，头大身小）。小猿除面部外,通体为深灰色，手脚四肢为一体禁止分割,面部浅肤色，带淡粉色腮红边缘虚化，禁止出现鼻子！！尾巴！！小猿正面头顶的发尖,位于头顶右后方，呈现出一个向画面右侧平滑延伸的尖角。两侧圆形耳朵（外深灰、内碳黑）。五官为大眼睛黑色瞳孔带高光，表情阳光可爱。\n手指/脚趾都为五指结构，脚默认穿鞋！！保持角色设计与参考图完全一致，不改变比例、颜色和造型结构。\n基础款服装：浅黄绿马甲 + 灰白格衬衫 + 深绿工装裤 +墨绿色运动鞋。\n艺术风格：扁平化矢量感，平涂质感，清新配色，色彩明亮、温和且高饱和度。干净简洁, 无勾线, 默认纯白背景。画布比例1:1。\n要求：生成时请严格保持上述配置、2头身比例。用户未指定时按默认表情、动作、服装、背景生图，用户指定时按用户指定的表情、动作、服装、背景生图。'
    };

    const key_3D风格 = settingsKey('百变小猿', '风格参考', '3D');
    seeded[key_3D风格] = {
        images: ['/static/images/versatile_ape/styles/xiaoyuan_3d_01.jpg'],
        prompt: '一个名为"小猿"的IP形象，严格的2头身Q版比例（头身比1:1，头大身小）。小猿除面部外,通体为深灰色，手脚四肢为一体禁止分割,面部浅肤色，带淡粉色腮红边缘虚化，禁止出现鼻子！！尾巴！！手指为五指结构!!!脚默认穿鞋!!脱鞋为五指结构!!!小猿正面头顶的发尖,位于头顶右后方，呈现出一个向画面右侧平滑延伸的尖角。两侧圆形耳朵（外深灰、内碳黑）。五官为大眼睛黑色瞳孔带高光，表情阳光可爱。\n保持角色设计与参考图完全一致，不改变比例、颜色和造型结构。\n基础款服装：红色短袖T恤+红色休闲短裤+红白拼色高帮休闲板鞋。\n艺术风格：3D 潮玩手办风格，Blender 渲染，超写实软胶质感，圆润饱满的 3D建模，细腻哑光表面，柔和自然光影，潮玩手办，盲盒，3D动画角色设定，干净纯白背景。画布比例1:1。\n要求：生成时请严格保持上述配置、2头身比例。用户未指定时按默认动作、服装、背景生图，用户指定时按用户指定的表情、动作、服装、背景生图。'
    };

    const key_厚涂风格 = settingsKey('百变小猿', '风格参考', '厚涂');
    seeded[key_厚涂风格] = {
        images: ['/static/images/versatile_ape/styles/xiaoyuan_thickpaint_01.jpg'],
        prompt: '一个名为"小猿"的IP形象，严格的2头身Q版比例（头身比1:1，头大身小）。小猿除面部外,通体为深灰色，手脚四肢为一体禁止分割,面部浅肤色，带淡粉色腮红边缘虚化，禁止出现鼻子！！尾巴！！小猿正面头顶的发尖,位于头顶右后方，呈现出一个向画面右侧平滑延伸的尖角。两侧圆形耳朵（外深灰、内碳黑）。五官为大眼睛黑色瞳孔带高光，表情阳光可爱。\n手脚为五指结构，脚默认穿鞋！！保持角色设计与参考图完全一致，不改变比例、颜色和造型结构。\n基础款服装：浅绿菱格 Polo 衫 + 卡其裤 + 黄棕鞋。\n艺术风格：细腻哑光质感，柔和渐变光影，2D插画手绘立体质感、厚涂、明亮清新配色, 白底无背景，画布比例1:1。\n要求：生成时请严格保持上述配置、2头身比例。用户未指定时按默认动作、服装、背景生图，用户指定时按用户指定的表情、动作、服装、背景生图。'
    };

    // 教材插画 风格参考 - 线图风
    const key_线图风 = settingsKey('教材插画', '风格参考', '线图');
    seeded[key_线图风] = {
        images: [
            '/static/images/textbook/styles/lineart_01.jpg',
            '/static/images/textbook/styles/lineart_02.jpg',
            '/static/images/textbook/styles/lineart_03.jpg',
            '/static/images/textbook/styles/lineart_04.jpg'
        ],
        prompt: '生成可爱治愈的卡通绘本风格插画，带清晰流畅的描边线条，色彩明亮饱满、清新柔和，人物造型圆润 Q 萌、神态生动自然，场景细节丰富、充满生活气息，画面构图饱满、光影温暖，整体风格童趣十足、干净治愈，适合生活场景、科普插画等各类创作，无 AI 违和感，线条流畅不杂乱，色彩层次分明。比例 「4:3」'
    };

    // 教材插画 风格参考 - 绘本风
    const key_绘本风 = settingsKey('教材插画', '风格参考', '绘本');
    seeded[key_绘本风] = {
        images: [
            '/static/images/textbook/styles/picturebook_01.jpg',
            '/static/images/textbook/styles/picturebook_02.jpg',
            '/static/images/textbook/styles/picturebook_03.jpg',
            '/static/images/textbook/styles/picturebook_04.jpg',
            '/static/images/textbook/styles/picturebook_05.jpg',
            '/static/images/textbook/styles/picturebook_06.jpg',
            '/static/images/textbook/styles/picturebook_07.jpg'
        ],
        prompt: '生成治愈温暖的儿童绘本风格插画，采用扁平肌理感手绘质感!!，意识流，梦境插画，大色块!!，颗粒感!!，增加肌理，抽象插画，扁平插画!!，色彩明亮柔和、马卡龙色系，造型圆润可爱、充满童趣，画面构图饱满、细节丰富，光影自然舒适，人物 / 动物神态生动讨喜，场景满生活感，整体风格清新治愈、适合儿童绘本创作，无 AI 违和感，无描边!!笔触细腻，氛围温馨。比例 「4:3」'
    };

    // 教材插画 风格参考 - 写实风
    const key_写实风 = settingsKey('教材插画', '风格参考', '写实');
    seeded[key_写实风] = {
        images: [
            '/static/images/textbook/styles/realistic_01.jpg',
            '/static/images/textbook/styles/realistic_02.jpg',
            '/static/images/textbook/styles/realistic_03.jpg',
            '/static/images/textbook/styles/realistic_04.jpg',
            '/static/images/textbook/styles/realistic_05.jpg',
            '/static/images/textbook/styles/realistic_06.jpg'
        ],
        prompt: '场景风格：写实动漫游戏 CG 风格，超高质量，杰作，最美画面，精致的细节，完美主义，真实自然光效，细腻材质纹理（植物/建筑/道具），8K分辨率，景深效果，光影方向与人物统一，保持与人物卡通风格的视觉融合。人物造型生动自然、比例协调、无 AI 畸形，场景真实还原、细节丰富，整体风格治愈温暖、充满生活气息，兼具写实质感与动漫美感，高清画质，二次元动漫场景风格。\n光影：真实自然光（如清晨暖光/午后柔光/黄昏金光），人物与场景阴影方向完全一致；\n材质：场景物体（树木/建筑/地面/道具）为写实质感，细节丰富（如树叶纹理、泥土颗粒、木质纹理）；\n氛围：根据需求设定场景氛围（如公园/城市/室内），使用景深效果（人物清晰，远景虚化）；\n默认比例4:3。'
    };

    // 教材插画 风格参考 - 实景
    const key_实景风 = settingsKey('教材插画', '风格参考', '实景');
    seeded[key_实景风] = {
        images: [
            '/static/images/textbook/styles/realphoto_01.jpg',
            '/static/images/textbook/styles/realphoto_02.jpg',
            '/static/images/textbook/styles/realphoto_03.jpg',
            '/static/images/textbook/styles/realphoto_04.jpg'
        ],
        prompt: '混合媒介艺术风格，将 2D 赛璐璐卡通人物嵌入高清真实照片场景。\n人物表现： 2D 动漫风格，黑色封闭轮廓线，平涂色彩配柔和渐变阴影，Q 版头身比例，赛璐璐平涂（Cel-shaded），清新明亮色调。\n场景风格：超高清、8K、写实的摄影风格，有自然真实的光影效果、丰富细腻的色彩层次与清晰锐利的细节，画面构图专业、景深自然，符合真实生活场景逻辑。\n画面融合关键：卡通角色的阴影方向与色温需严丝合缝匹配真实摄影光源；角色在实景地面必须有自然的接触阴影（Contact Shadow）；保持实景的 8K 摄影质感与卡通人物的干净线条形成虚实对比。\n整体氛围： 色调明亮、清新、温暖，画面高清且极具治愈感，超高清画质。\n默认尺寸4:3'
    };

    return seeded;
}

function ensureSettingsStore() {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
        settingsState.store = seedSettingsStore();
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settingsState.store));
        return;
    }
    try {
        settingsState.store = JSON.parse(raw);
        // 始终用最新的小猿默认数据（若用户未手动修改过则强制更新）
        const xiaoYuanKey = settingsKey('教材插画', '人设参考', '小猿');
        const existing = settingsState.store[xiaoYuanKey];
        const defaultXiaoYuan = seedSettingsStore()[xiaoYuanKey];
        // 若无图片则补充默认图片；提示词始终更新为最新版本
        if (!existing || !existing.images || existing.images.length === 0) {
            settingsState.store[xiaoYuanKey] = defaultXiaoYuan;
        } else {
            settingsState.store[xiaoYuanKey].prompt = defaultXiaoYuan.prompt;
            // 将旧路径（外部URL或本地相对路径）替换为内嵌base64
            const OLD_URLS = [
                'https://image.xueersi.com/xesimg/e39bec6b48184f3589b52a8cbb5a6d25_1746775869565.png',
                '/static/images/system_ips/%E5%B0%8F%E7%8C%BF.png'
            ];
            settingsState.store[xiaoYuanKey].images = settingsState.store[xiaoYuanKey].images.map(url =>
                OLD_URLS.includes(url) ? defaultXiaoYuan.images[0] : url
            );
        }
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settingsState.store));
        // 百变小猿 线图风格
        const 线图FGKey = settingsKey('百变小猿', '风格参考', '线图');
        const existing线图FG = settingsState.store[线图FGKey];
        const default线图FG = { images: ['/static/images/versatile_ape/styles/xiaoyuan_lineart_01.jpg'], prompt: '一个名为"小猿"的IP形象，2头身Q版（头身比1:1，头略大）。头部、四肢包括手脚全部为深灰色，手脚和四肢为一体、禁止分层.面部浅肤色，带淡粉色腮红边缘虚化，无鼻孔、无尾巴。小猿正面视角头顶的发尖位于头顶右后方，呈现出一个向画面右侧平滑延伸的尖角。两侧圆形耳朵（外深灰、内碳黑）。五官为大眼睛黑色瞳孔带高光，表情阳光可爱。\n手指/脚趾都为五指结构，脚默认穿鞋!!保持角色设计完全一致，不改变比例、颜色和结构。\n基础款服装：黄短袖 + 蓝背带裤 + 白鞋。风格：风格为二次元Q版、清晰描边、平涂上色、线条圆润、色彩明亮、治愈童趣风，默认纯白背景。画布比例1:1。\n要求：生成时请严格保持上述配置、2头身比例。用户未指定时按默认动作、服装、背景生图，用户指定时按用户指定的表情、动作、服装、背景生图。' };
        if (!existing线图FG || !existing线图FG.images || existing线图FG.images.length === 0) {
            settingsState.store[线图FGKey] = default线图FG;
        } else {
            settingsState.store[线图FGKey].prompt = default线图FG.prompt;
        }

        // 百变小猿 绘本风格
        const 绘本FGKey = settingsKey('百变小猿', '风格参考', '绘本');
        const existing绘本FG = settingsState.store[绘本FGKey];
        const default绘本FG = { images: ['/static/images/versatile_ape/styles/xiaoyuan_picturebook_01.jpg'], prompt: '一个名为"小猿"的IP形象，严格的2头身Q版比例（头身比1:1，头大身小）。小猿除面部外,通体为深灰色，手脚四肢为一体禁止分割,面部浅肤色，带淡粉色腮红边缘虚化，禁止出现鼻子！！尾巴！！小猿正面头顶的发尖,位于头顶右后方，呈现出一个向画面右侧平滑延伸的尖角。两侧圆形耳朵（外深灰、内碳黑）。五官为大眼睛黑色瞳孔带高光，表情阳光可爱。\n手指/脚趾都为五指结构，脚默认穿鞋！！保持角色设计与参考图完全一致，不改变比例、颜色和造型结构。\n基础款服装：粉色针织开衫 + 蓝紫色碎花围巾 + 棕色格纹长裤 + 米白色鞋子。\n画风： 扁平绘本插画风格，带有明显的蜡笔沙砾质感，色彩鲜亮，无勾线，块面，色块过渡自然，默认纯白背景。画布比例1:1。\n要求：生成时请严格保持上述配置、2头身比例。用户未指定时按默认动作、服装、背景生图，用户指定时按用户指定的表情、动作、服装、背景生图。' };
        if (!existing绘本FG || !existing绘本FG.images || existing绘本FG.images.length === 0) {
            settingsState.store[绘本FGKey] = default绘本FG;
        } else {
            settingsState.store[绘本FGKey].prompt = default绘本FG.prompt;
        }

        // 百变小猿 扁平风格
        const 扁平FGKey = settingsKey('百变小猿', '风格参考', '扁平');
        const existing扁平FG = settingsState.store[扁平FGKey];
        const default扁平FG = { images: ['/static/images/versatile_ape/styles/xiaoyuan_flat_01.jpg'], prompt: '一个名为"小猿"的IP形象，严格的2头身Q版比例（头身比1:1，头大身小）。小猿除面部外,通体为深灰色，手脚四肢为一体禁止分割,面部浅肤色，带淡粉色腮红边缘虚化，禁止出现鼻子！！尾巴！！小猿正面头顶的发尖,位于头顶右后方，呈现出一个向画面右侧平滑延伸的尖角。两侧圆形耳朵（外深灰、内碳黑）。五官为大眼睛黑色瞳孔带高光，表情阳光可爱。\n手指/脚趾都为五指结构，脚默认穿鞋！！保持角色设计与参考图完全一致，不改变比例、颜色和造型结构。\n基础款服装：浅黄绿马甲 + 灰白格衬衫 + 深绿工装裤 +墨绿色运动鞋。\n艺术风格：扁平化矢量感，平涂质感，清新配色，色彩明亮、温和且高饱和度。干净简洁, 无勾线, 默认纯白背景。画布比例1:1。\n要求：生成时请严格保持上述配置、2头身比例。用户未指定时按默认表情、动作、服装、背景生图，用户指定时按用户指定的表情、动作、服装、背景生图。' };
        if (!existing扁平FG || !existing扁平FG.images || existing扁平FG.images.length === 0) {
            settingsState.store[扁平FGKey] = default扁平FG;
        } else {
            settingsState.store[扁平FGKey].prompt = default扁平FG.prompt;
        }

        // 百变小猿 3D风格
        const key3DFG = settingsKey('百变小猿', '风格参考', '3D');
        const existing3DFG = settingsState.store[key3DFG];
        const default3DFG = { images: ['/static/images/versatile_ape/styles/xiaoyuan_3d_01.jpg'], prompt: '一个名为"小猿"的IP形象，严格的2头身Q版比例（头身比1:1，头大身小）。小猿除面部外,通体为深灰色，手脚四肢为一体禁止分割,面部浅肤色，带淡粉色腮红边缘虚化，禁止出现鼻子！！尾巴！！手指为五指结构!!!脚默认穿鞋!!脱鞋为五指结构!!!小猿正面头顶的发尖,位于头顶右后方，呈现出一个向画面右侧平滑延伸的尖角。两侧圆形耳朵（外深灰、内碳黑）。五官为大眼睛黑色瞳孔带高光，表情阳光可爱。\n保持角色设计与参考图完全一致，不改变比例、颜色和造型结构。\n基础款服装：红色短袖T恤+红色休闲短裤+红白拼色高帮休闲板鞋。\n艺术风格：3D 潮玩手办风格，Blender 渲染，超写实软胶质感，圆润饱满的 3D建模，细腻哑光表面，柔和自然光影，潮玩手办，盲盒，3D动画角色设定，干净纯白背景。画布比例1:1。\n要求：生成时请严格保持上述配置、2头身比例。用户未指定时按默认动作、服装、背景生图，用户指定时按用户指定的表情、动作、服装、背景生图。' };
        if (!existing3DFG || !existing3DFG.images || existing3DFG.images.length === 0) {
            settingsState.store[key3DFG] = default3DFG;
        } else {
            settingsState.store[key3DFG].prompt = default3DFG.prompt;
        }

        // 百变小猿 厚涂风格
        const 厚涂FGKey = settingsKey('百变小猿', '风格参考', '厚涂');
        const existing厚涂FG = settingsState.store[厚涂FGKey];
        const default厚涂FG = { images: ['/static/images/versatile_ape/styles/xiaoyuan_thickpaint_01.jpg'], prompt: '一个名为"小猿"的IP形象，严格的2头身Q版比例（头身比1:1，头大身小）。小猿除面部外,通体为深灰色，手脚四肢为一体禁止分割,面部浅肤色，带淡粉色腮红边缘虚化，禁止出现鼻子！！尾巴！！小猿正面头顶的发尖,位于头顶右后方，呈现出一个向画面右侧平滑延伸的尖角。两侧圆形耳朵（外深灰、内碳黑）。五官为大眼睛黑色瞳孔带高光，表情阳光可爱。\n手脚为五指结构，脚默认穿鞋！！保持角色设计与参考图完全一致，不改变比例、颜色和造型结构。\n基础款服装：浅绿菱格 Polo 衫 + 卡其裤 + 黄棕鞋。\n艺术风格：细腻哑光质感，柔和渐变光影，2D插画手绘立体质感、厚涂、明亮清新配色, 白底无背景，画布比例1:1。\n要求：生成时请严格保持上述配置、2头身比例。用户未指定时按默认动作、服装、背景生图，用户指定时按用户指定的表情、动作、服装、背景生图。' };
        if (!existing厚涂FG || !existing厚涂FG.images || existing厚涂FG.images.length === 0) {
            settingsState.store[厚涂FGKey] = default厚涂FG;
        } else {
            settingsState.store[厚涂FGKey].prompt = default厚涂FG.prompt;
        }

        // 教材插画 人设参考 - 低年级思思
        const keyEn低年级思思 = settingsKey('教材插画', '人设参考', '低年级思思');
        const defaultEn低年级思思 = { images: ['/static/images/textbook/characters/sisi_junior/card.jpg', '/static/images/textbook/characters/sisi_junior/views.jpg'], prompt: '角色名称：思思\n发型：黑色齐肩短发，额前刘海，左侧固定2枚彩色发夹（粉+绿），发型轮廓不可修改；\n五官：圆润鹅蛋脸，大眼睛+棕色瞳孔，小巧鼻子，腮红位置与参考图一致；\n体型：1:4头身!!，120cm学生比例!!，肢体结构与参考图完全一致；\n默认服装：白T恤+浅蓝背带裤+黑绿星星鞋。\n人物风格：严格复刻参考图的2D动漫卡通风格，干净流畅线条，平涂色彩+柔和渐变阴影，明亮清新色调。\n默认尺寸4:3\n【防错指令】同一场景中固定人设仅出现 1 次，禁止任何形式的人物复制、克隆或重复形象。' };
        if (!settingsState.store[keyEn低年级思思]?.images?.length) settingsState.store[keyEn低年级思思] = defaultEn低年级思思;
        else settingsState.store[keyEn低年级思思].prompt = defaultEn低年级思思.prompt;

        // 教材插画 人设参考 - 低年级小天
        const keyEn低年级小天 = settingsKey('教材插画', '人设参考', '低年级小天');
        const defaultEn低年级小天 = { images: ['/static/images/textbook/characters/xiaotian_junior/card.jpg', '/static/images/textbook/characters/xiaotian_junior/views.jpg'], prompt: '角色名称：小天\n发型：黑色短碎发，头顶固定小呆毛，发际线轮廓不可修改；\n五官：圆润方脸，大眼睛+棕色瞳孔，露齿笑基础表情（可调整）；\n体型：1:4头身!!，120cm学生比例!!，肢体结构与参考图完全一致；\n默认服装：黄黑拼色T恤+黑黄条纹运动裤+黄黑帆布鞋。\n人物风格：严格复刻参考图的2D动漫卡通风格，干净流畅线条，平涂色彩+柔和渐变阴影，明亮清新色调。\n默认尺寸4:3\n【防错指令】同一场景中固定人设仅出现 1 次，禁止任何形式的人物复制、克隆或重复形象。' };
        if (!settingsState.store[keyEn低年级小天]?.images?.length) settingsState.store[keyEn低年级小天] = defaultEn低年级小天;
        else settingsState.store[keyEn低年级小天].prompt = defaultEn低年级小天.prompt;

        // 教材插画 人设参考 - 高年级思思
        const keyEn高年级思思 = settingsKey('教材插画', '人设参考', '高年级思思');
        const defaultEn高年级思思 = { images: ['/static/images/textbook/characters/sisi_senior/01.jpg', '/static/images/textbook/characters/sisi_senior/views.jpg'], prompt: '角色名称：思思\n发型：黑色齐肩短发，额前刘海，左侧固定2枚彩色发夹（粉+绿），发型轮廓不可修改；\n五官：圆润鹅蛋脸，大眼睛+棕色瞳孔，小巧鼻子，腮红位置与参考图一致；\n体型：1:6头身!!，160cm学生比例!!，肢体结构与参考图完全一致，不可更改；\n默认服装：白T恤+浅蓝背带裤+黑绿星星鞋。\n人物风格：严格复刻参考图的2D动漫卡通风格，干净流畅线条，平涂色彩+柔和渐变阴影，明亮清新色调。\n默认尺寸4:3\n【防错指令】同一场景中固定人设仅出现 1 次，禁止任何形式的人物复制、克隆或重复形象。' };
        if (!settingsState.store[keyEn高年级思思]?.images?.length) settingsState.store[keyEn高年级思思] = defaultEn高年级思思;
        else settingsState.store[keyEn高年级思思].prompt = defaultEn高年级思思.prompt;

        // 教材插画 人设参考 - 高年级小天
        const keyEn高年级小天 = settingsKey('教材插画', '人设参考', '高年级小天');
        const defaultEn高年级小天 = { images: ['/static/images/textbook/characters/xiaotian_senior/01.jpg', '/static/images/textbook/characters/xiaotian_senior/views.jpg'], prompt: '角色名称：小天\n发型：黑色短碎发，头顶固定小呆毛，发际线轮廓不可修改；\n五官：圆润方脸，大眼睛+棕色瞳孔，露齿笑基础表情（可调整）；\n体型：1:6头身!!160cm学生比例!!肢体结构与参考图完全一致,不可更改；\n默认服装：黄黑拼色T恤+黑黄条纹运动裤+黄黑帆布鞋。\n人物风格：严格复刻参考图的2D动漫卡通风格，干净流畅线条，平涂色彩+柔和渐变阴影，明亮清新色调。\n默认尺寸4:3\n【防错指令】同一场景中固定人设仅出现 1 次，禁止任何形式的人物复制、克隆或重复形象。' };
        if (!settingsState.store[keyEn高年级小天]?.images?.length) settingsState.store[keyEn高年级小天] = defaultEn高年级小天;
        else settingsState.store[keyEn高年级小天].prompt = defaultEn高年级小天.prompt;

        // 教材插画 人设参考 - 小猿（教材场景）
        const keyEnXY = settingsKey('教材插画', '人设参考', '小猿');
        const defaultEnXY = { images: ['/static/images/textbook/characters/xiaoyuan/01.jpg'], prompt: '一个名为"小猿"IP形象，Q版比例（头大身小，头的高度比身体略高一点）。\n外貌特征：头部和四肢和手脚的毛发为深灰色[通体为深灰色]。面部区域为浅桃色，呈心形包围眼睛和嘴巴。小猿正面视角头顶的发尖位于头顶右后方，呈现出一个向画面右侧平滑延伸的尖角。两侧圆形耳朵（外深灰、内碳黑）。大而圆的眼睛，黑色瞳孔带高光，带着灿烂的笑容，上排露出一颗白色的单齿。明确强调:角色手指和脚趾都为深灰色!!5指!!没有鼻子!!!没有尾巴!!!角色默认穿鞋!!!\n穿着打扮：身穿鲜红色短袖T恤，胸前有一个白色和红色拼色的"猿猴"抽象标志。下身穿着红色短裤，裤腿底部有白色包边。双臂和双腿裸露部分为深灰色。脚穿带有红色底部边缘的白色运动鞋。\n默认尺寸4:3\n【防错指令】同一场景中，固定人设仅出现 1 次，禁止任何形式的人物复制、克隆或重复形象。' };
        if (!settingsState.store[keyEnXY]?.images?.length || settingsState.store[keyEnXY].images[0]?.startsWith('data:')) {
            settingsState.store[keyEnXY] = defaultEnXY;
        } else { settingsState.store[keyEnXY].prompt = defaultEnXY.prompt; }

        // 教材插画 人设参考 - 小猿(实景版)
        const keyEn小猿实景 = settingsKey('教材插画', '人设参考', '小猿(实景版)');
        const defaultEn小猿实景 = { images: ['/static/images/textbook/characters/xiaoyuan_real/01.jpg'], prompt: '角色名称：高年级小猿\n体型比例：1:2 头身比例（典型的大头小身体），\n头部特征：头部呈圆润的球形，由黑色（外侧和发顶）和浅米色（面部）拼色组成。黑发呈一个整体造型，头顶有一个向画面右侧的发尖突起。正面发尖朝右！！双耳圆大，内耳为黑色。\n五官细节：面部为浅米色，大而圆润的黑瞳孔眼睛，眼神友善。腮红位置位于两眼下方，色调柔和。面部无鼻子结构！！\n手部：手掌为黑色手掌，五指结构。\n默认服装：\n全身：一件鲜艳的橙色长袖上衣配长裤。\n上装细节：中央有一个白色和橙色拼色的"猿猴"抽象标志，衣领处有两条黄色卫衣连帽抽绳带。\n鞋子：橙色拼白色运动鞋。\n艺术风格：2D动漫卡通风格，干净封闭轮廓线，赛璐璐平涂（Cel-shaded），柔和渐变阴影，清新明亮色调。\n默认尺寸4:3\n【防错指令】同一场景中固定人设仅出现 1 次，禁止任何形式的人物复制、克隆或重复形象（不包括照镜子）。' };
        if (!settingsState.store[keyEn小猿实景]?.images?.length) settingsState.store[keyEn小猿实景] = defaultEn小猿实景;
        else settingsState.store[keyEn小猿实景].prompt = defaultEn小猿实景.prompt;

        // 教材插画 人设参考 - 思思妈妈
        const keyEn思思妈妈 = settingsKey('教材插画', '人设参考', '思思妈妈');
        const defaultEn思思妈妈 = { images: ['/static/images/textbook/characters/sisi_mom/01.jpg'], prompt: '角色名称：思思妈妈\n发型：黑色齐肩短发，中分偏侧分，发尾微翘，发型轮廓不可修改；\n五官：鹅蛋脸，大眼睛+棕色瞳孔，戴蓝色耳饰，笑容表情（可调整）；\n体型：成年人1:7.5头身，肢体结构与参考图完全一致；\n默认服装：淡紫色V领针织衫+深灰半身裙+黑色低跟鞋。\n人物风格：严格复刻参考图的2D动漫卡通风格，干净流畅线条，平涂色彩+柔和渐变阴影，明亮清新色调。\n默认尺寸4:3\n【防错指令】同一场景中固定人设仅出现 1 次，禁止任何形式的人物复制、克隆或重复形象。' };
        if (!settingsState.store[keyEn思思妈妈]?.images?.length) settingsState.store[keyEn思思妈妈] = defaultEn思思妈妈;
        else settingsState.store[keyEn思思妈妈].prompt = defaultEn思思妈妈.prompt;

        // 教材插画 人设参考 - 思思爸爸
        const keyEn思思爸爸 = settingsKey('教材插画', '人设参考', '思思爸爸');
        const defaultEn思思爸爸 = { images: ['/static/images/textbook/characters/sisi_dad/01.jpg'], prompt: '角色名称：思思爸爸\n发型：黑色偏分短发，戴黑框眼镜，发型轮廓不可修改；\n五官：成熟方脸，细眉，棕色瞳孔，温和微笑表情（可调整）；\n体型：成年人1:7.5头身，肢体结构与参考图完全一致；\n默认服装：格纹衬衫+橄榄绿V领背心+深棕长裤+黑皮鞋。\n人物风格：严格复刻参考图的2D动漫卡通风格，干净流畅线条，平涂色彩+柔和渐变阴影，明亮清新色调。\n默认尺寸4:3\n【防错指令】同一场景中固定人设仅出现 1 次，禁止任何形式的人物复制、克隆或重复形象。' };
        if (!settingsState.store[keyEn思思爸爸]?.images?.length) settingsState.store[keyEn思思爸爸] = defaultEn思思爸爸;
        else settingsState.store[keyEn思思爸爸].prompt = defaultEn思思爸爸.prompt;

        // 教材插画 人设参考 - 小天妈妈
        const keyEn小天妈妈 = settingsKey('教材插画', '人设参考', '小天妈妈');
        const defaultEn小天妈妈 = { images: ['/static/images/textbook/characters/xiaotian_mom/01.jpg'], prompt: '角色名称：小天妈妈\n发型：黑色长卷发，大波浪，发型轮廓不可修改；\n五官：鹅蛋脸，大眼睛+灰色瞳孔，眼下有一颗痣，露齿笑表情（可调整）；\n体型：成年人1:7.5头身，肢体结构与参考图完全一致；\n默认服装：粉色翻领衬衫+米白色阔腿裤+棕色低跟鞋。\n人物风格：严格复刻参考图的2D动漫卡通风格，干净流畅线条，平涂色彩+柔和渐变阴影，明亮清新色调。\n默认尺寸4:3\n【防错指令】同一场景中固定人设仅出现 1 次，禁止任何形式的人物复制、克隆或重复形象。' };
        if (!settingsState.store[keyEn小天妈妈]?.images?.length) settingsState.store[keyEn小天妈妈] = defaultEn小天妈妈;
        else settingsState.store[keyEn小天妈妈].prompt = defaultEn小天妈妈.prompt;

        // 教材插画 人设参考 - 小天爸爸
        const keyEn小天爸爸 = settingsKey('教材插画', '人设参考', '小天爸爸');
        const defaultEn小天爸爸 = { images: ['/static/images/textbook/characters/xiaotian_dad/01.jpg'], prompt: '角色名称：小天爸爸\n发型：黑色短碎发，头顶有小呆毛（继承小天发型特征），发型轮廓不可修改；\n五官：成熟方脸，浓眉，棕色瞳孔，开朗笑容表情（可调整）；\n体型：成年人1:7.5头身，肢体结构与参考图完全一致；\n默认服装：蓝色翻领polo衫+深棕长裤+黑皮鞋。\n人物风格：严格复刻参考图的2D动漫卡通风格，干净流畅线条，平涂色彩+柔和渐变阴影，明亮清新色调。\n默认尺寸4:3\n【防错指令】同一场景中固定人设仅出现 1 次，禁止任何形式的人物复制、克隆或重复形象。' };
        if (!settingsState.store[keyEn小天爸爸]?.images?.length) settingsState.store[keyEn小天爸爸] = defaultEn小天爸爸;
        else settingsState.store[keyEn小天爸爸].prompt = defaultEn小天爸爸.prompt;

        // 教材插画 人设参考 - Daisy
        const keyEnDaisy = settingsKey('教材插画', '人设参考', 'Daisy');
        const defaultEnDaisy = { images: ['/static/images/textbook/characters/daisy/01.jpg'], prompt: '角色名称：Daisy\n体型比例：1:4 头身比例，11岁少年体态，站姿端庄笔挺，具有文静感。\n发型特征：黑色齐肩直短发，发顶分缝偏左；左侧额前固定两枚平行排列的红色平行一字发夹（如原图）。发型轮廓不可修改。\n五官细节：圆润鹅蛋脸，拥有大而明亮的黑色 pupil 眼睛，眼神清澈温和。嘴角微翘带有一抹恬静的微笑。腮红位置位于两颊中上部，色调柔和。\n默认服装：\n上装：深蓝色立领长袖外套，领子、袖口和下摆带有浅蓝色和白色条纹装饰。内穿带有浅蓝色领口和白色系带（系结）的白色水手服领衬衫。\n下装：同色系深蓝色百褶短裙。\n鞋履：白色中筒袜，顶部带有两条深蓝色横条纹；搭配一双深品红色（或深玫瑰色）和白色拼色板鞋。\n艺术风格：2D动漫卡通风格，干净封闭轮廓线，赛璐璐平涂（Cel-shaded），柔和渐变阴影，清新明亮色调。\n默认尺寸4:3\n【防错指令】同一场景中固定人设仅出现 1 次，禁止任何形式的人物复制、克隆或重复形象。' };
        if (!settingsState.store[keyEnDaisy]?.images?.length) settingsState.store[keyEnDaisy] = defaultEnDaisy;
        else settingsState.store[keyEnDaisy].prompt = defaultEnDaisy.prompt;

        // 教材插画 人设参考 - Frank
        const keyEnFrank = settingsKey('教材插画', '人设参考', 'Frank');
        const defaultEnFrank = { images: ['/static/images/textbook/characters/frank/01.jpg'], prompt: '角色名称：Frank\n体型比例：1:4 头身比例，11岁少年体态，站姿笔挺，富有活力感。\n发型特征：黑色酷感短发，发顶向上抓起呈现出尖锐的纹理；额前佩戴一条醒目的红色运动头巾，并在脑后系结，露出额头。\n五官细节：圆润鹅蛋脸，拥有浓密的黑色剑眉和大而有神的黑色瞳孔；眼神充满自信，嘴角微翘带有一抹微笑；面颊带有标志性的淡粉色腮红。\n默认服装：\n上装：深浅蓝色拼接的拉链立领运动外套，胸部以上为浅蓝色，腹部及袖子为深蓝色，两侧带有斜插口袋设计。\n下装：深蓝色同色系运动长裤，裤脚处有浅蓝色条纹细节。\n鞋履：红白相间的运动鞋。\n艺术风格：2D动漫卡通风格，干净封闭轮廓线，赛璐璐平涂（Cel-shaded），柔和渐变阴影，清新明亮色调。\n默认尺寸4:3\n【防错指令】同一场景中固定人设仅出现 1 次，禁止任何形式的人物复制、克隆或重复形象。' };
        if (!settingsState.store[keyEnFrank]?.images?.length) settingsState.store[keyEnFrank] = defaultEnFrank;
        else settingsState.store[keyEnFrank].prompt = defaultEnFrank.prompt;

        // 教材插画 人设参考 - Lily
        const keyEnLily = settingsKey('教材插画', '人设参考', 'Lily');
        const defaultEnLily = { images: ['/static/images/textbook/characters/lily/01.jpg'], prompt: '角色名称：Lily\n体型比例：1:4 头身，11岁小女孩比例（约 120cm 身高），身形纤细。\n发型特征：深棕色齐肩中长发，发尾微翘；额前带有自然层次的刘海，露出眉毛。\n五官细节：圆润鹅蛋脸，戴着蓝色大圆框眼镜；大眼睛搭配黑色瞳孔，眼神明亮；小巧的鼻子，脸颊带有淡粉色腮红。\n默认服装：\n上装：内穿白色长袖衬衫，外搭浅蓝色工装风马甲（带口袋设计）。\n下装：黄色直筒短裙。\n配饰/鞋履：白色中筒袜搭配深蓝色系带运动鞋，鞋头带有白色防撞设计。\n艺术风格：2D动漫卡通风格，干净封闭轮廓线，赛璐璐平涂（Cel-shaded），柔和渐变阴影，清新明亮色调。\n默认尺寸4:3\n【防错指令】同一场景中固定人设仅出现 1 次，禁止任何形式的人物复制、克隆或重复形象。' };
        if (!settingsState.store[keyEnLily]?.images?.length) settingsState.store[keyEnLily] = defaultEnLily;
        else settingsState.store[keyEnLily].prompt = defaultEnLily.prompt;

        // 教材插画 人设参考 - Luke
        const keyEnLuke = settingsKey('教材插画', '人设参考', 'Luke');
        const defaultEnLuke = { images: ['/static/images/textbook/characters/luke/01.jpg'], prompt: '角色名称：Luke\n体型比例：1:4 头身比例，11岁小男孩身形，体态挺拔自然。\n发型特征：深咖啡色短发，发型干练有层次感，额前为不规则碎刘海，整体轮廓蓬松。\n五官细节：圆润鹅蛋脸，拥有大而明亮的深褐色瞳孔；眉毛较粗，表情开朗自信；鼻头小巧，腮红位于眼下位置，色调柔和。\n默认服装：\n上装：内穿白蓝拼接圆领 T 恤，外搭一件带有黄色抽绳的紫色连帽拉链夹克。夹克左胸有黄色星星徽章，双臂处有深色臂章细节。\n下装：深蓝色宽松工装长裤，侧面带有口袋设计。\n鞋履：深蓝色拼白色运动平底鞋。\n艺术风格：2D动漫卡通风格，干净封闭轮廓线，赛璐璐平涂（Cel-shaded），柔和渐变阴影，清新明亮色调。\n默认尺寸4:3\n【防错指令】同一场景中固定人设仅出现 1 次，禁止任何形式的人物复制、克隆或重复形象。' };
        if (!settingsState.store[keyEnLuke]?.images?.length) settingsState.store[keyEnLuke] = defaultEnLuke;
        else settingsState.store[keyEnLuke].prompt = defaultEnLuke.prompt;

        // 教材插画 人设参考 - 英语机器人
        const keyEn英语机器人 = settingsKey('教材插画', '人设参考', '英语机器人');
        const defaultEn英语机器人 = { images: ['/static/images/textbook/characters/robot/01.jpg'], prompt: '角色名称：英语机器人\n体型比例：1:6 青少年比例，标准学生体态，非 Q 版。\n头部特征：亮银色金属球形头部，正面为圆角矩形蓝色 LED 格点显示屏，屏幕中心有一条水平高亮白光横轴。\n肢体结构：银灰色金属机械手臂与双腿，关节处结构清晰，黑色机械手掌。\n默认服装：红白蓝三色拼接短袖翻领校服，颈部系红领巾；下身为深蓝色带侧条纹运动短裤。\n鞋履配置：纯白色简约运动板鞋。\n艺术风格：2D 动漫卡通风格，干净流畅的黑色闭合线条，平涂色彩（Cel-shaded），明快清晰的色调。\n默认尺寸4:3\n【防错指令】同一场景中固定人设仅出现 1 次，禁止任何形式的人物复制、克隆或重复形象。' };
        if (!settingsState.store[keyEn英语机器人]?.images?.length) settingsState.store[keyEn英语机器人] = defaultEn英语机器人;
        else settingsState.store[keyEn英语机器人].prompt = defaultEn英语机器人.prompt;

        // 教材插画 风格参考 - 线图风
        const key线图风 = settingsKey('教材插画', '风格参考', '线图');
        const existing线图风 = settingsState.store[key线图风];
        const default线图风 = { images: ['/static/images/textbook/styles/lineart_01.jpg', '/static/images/textbook/styles/lineart_02.jpg', '/static/images/textbook/styles/lineart_03.jpg', '/static/images/textbook/styles/lineart_04.jpg'], prompt: '生成可爱治愈的卡通绘本风格插画，带清晰流畅的描边线条，色彩明亮饱满、清新柔和，人物造型圆润 Q 萌、神态生动自然，场景细节丰富、充满生活气息，画面构图饱满、光影温暖，整体风格童趣十足、干净治愈，适合生活场景、科普插画等各类创作，无 AI 违和感，线条流畅不杂乱，色彩层次分明。比例 「4:3」' };
        if (!existing线图风 || !existing线图风.images || existing线图风.images.length === 0) {
            settingsState.store[key线图风] = default线图风;
        } else {
            settingsState.store[key线图风].prompt = default线图风.prompt;
        }

        // 教材插画 风格参考 - 绘本风
        const key绘本风 = settingsKey('教材插画', '风格参考', '绘本');
        const existing绘本风 = settingsState.store[key绘本风];
        const default绘本风 = { images: ['/static/images/textbook/styles/picturebook_01.jpg', '/static/images/textbook/styles/picturebook_02.jpg', '/static/images/textbook/styles/picturebook_03.jpg', '/static/images/textbook/styles/picturebook_04.jpg', '/static/images/textbook/styles/picturebook_05.jpg', '/static/images/textbook/styles/picturebook_06.jpg', '/static/images/textbook/styles/picturebook_07.jpg'], prompt: '生成治愈温暖的儿童绘本风格插画，采用扁平肌理感手绘质感!!，意识流，梦境插画，大色块!!，颗粒感!!，增加肌理，抽象插画，扁平插画!!，色彩明亮柔和、马卡龙色系，造型圆润可爱、充满童趣，画面构图饱满、细节丰富，光影自然舒适，人物 / 动物神态生动讨喜，场景满生活感，整体风格清新治愈、适合儿童绘本创作，无 AI 违和感，无描边!!笔触细腻，氛围温馨。比例 「4:3」' };
        if (!existing绘本风 || !existing绘本风.images || existing绘本风.images.length === 0) {
            settingsState.store[key绘本风] = default绘本风;
        } else {
            settingsState.store[key绘本风].prompt = default绘本风.prompt;
        }

        // 教材插画 风格参考 - 写实风
        const key写实风 = settingsKey('教材插画', '风格参考', '写实');
        const existing写实风 = settingsState.store[key写实风];
        const default写实风 = { images: ['/static/images/textbook/styles/realistic_01.jpg', '/static/images/textbook/styles/realistic_02.jpg', '/static/images/textbook/styles/realistic_03.jpg', '/static/images/textbook/styles/realistic_04.jpg', '/static/images/textbook/styles/realistic_05.jpg', '/static/images/textbook/styles/realistic_06.jpg'], prompt: '场景风格：写实动漫游戏 CG 风格，超高质量，杰作，最美画面，精致的细节，完美主义，真实自然光效，细腻材质纹理（植物/建筑/道具），8K分辨率，景深效果，光影方向与人物统一，保持与人物卡通风格的视觉融合。人物造型生动自然、比例协调、无 AI 畸形，场景真实还原、细节丰富，整体风格治愈温暖、充满生活气息，兼具写实质感与动漫美感，高清画质，二次元动漫场景风格。\n光影：真实自然光（如清晨暖光/午后柔光/黄昏金光），人物与场景阴影方向完全一致；\n材质：场景物体（树木/建筑/地面/道具）为写实质感，细节丰富（如树叶纹理、泥土颗粒、木质纹理）；\n氛围：根据需求设定场景氛围（如公园/城市/室内），使用景深效果（人物清晰，远景虚化）；\n默认比例4:3。' };
        if (!existing写实风 || !existing写实风.images || existing写实风.images.length === 0) {
            settingsState.store[key写实风] = default写实风;
        } else {
            settingsState.store[key写实风].prompt = default写实风.prompt;
        }

        // 教材插画 风格参考 - 实景
        const key实景风 = settingsKey('教材插画', '风格参考', '实景');
        const default实景风 = { images: ['/static/images/textbook/styles/realphoto_01.jpg', '/static/images/textbook/styles/realphoto_02.jpg', '/static/images/textbook/styles/realphoto_03.jpg', '/static/images/textbook/styles/realphoto_04.jpg'], prompt: '混合媒介艺术风格，将 2D 赛璐璐卡通人物嵌入高清真实照片场景。\n人物表现： 2D 动漫风格，黑色封闭轮廓线，平涂色彩配柔和渐变阴影，Q 版头身比例，赛璐璐平涂（Cel-shaded），清新明亮色调。\n场景风格：超高清、8K、写实的摄影风格，有自然真实的光影效果、丰富细腻的色彩层次与清晰锐利的细节，画面构图专业、景深自然，符合真实生活场景逻辑。\n画面融合关键：卡通角色的阴影方向与色温需严丝合缝匹配真实摄影光源；角色在实景地面必须有自然的接触阴影（Contact Shadow）；保持实景的 8K 摄影质感与卡通人物的干净线条形成虚实对比。\n整体氛围： 色调明亮、清新、温暖，画面高清且极具治愈感，超高清画质。\n默认尺寸4:3' };
        if (!settingsState.store[key实景风] || !settingsState.store[key实景风].images || settingsState.store[key实景风].images.length === 0) {
            settingsState.store[key实景风] = default实景风;
        } else {
            settingsState.store[key实景风].prompt = default实景风.prompt;
        }

        // 默认参考图版本迁移：每次更换默认参考图路径时更新此版本号
        const XY_STYLE_IMG_V = '2026-04-14-v2';
        if (settingsState.store['__xy_style_img_v'] !== XY_STYLE_IMG_V) {
            [
                [线图FGKey, default线图FG], [绘本FGKey, default绘本FG], [扁平FGKey, default扁平FG],
                [key3DFG, default3DFG], [厚涂FGKey, default厚涂FG],
                [keyEn低年级思思, defaultEn低年级思思], [keyEn低年级小天, defaultEn低年级小天],
                [keyEn高年级思思, defaultEn高年级思思], [keyEn高年级小天, defaultEn高年级小天],
                [keyEnXY, defaultEnXY],
                [keyEn小猿实景, defaultEn小猿实景],
                [keyEn思思妈妈, defaultEn思思妈妈], [keyEn思思爸爸, defaultEn思思爸爸],
                [keyEn小天妈妈, defaultEn小天妈妈], [keyEn小天爸爸, defaultEn小天爸爸],
                [keyEnDaisy, defaultEnDaisy], [keyEnFrank, defaultEnFrank],
                [keyEnLily, defaultEnLily], [keyEnLuke, defaultEnLuke],
                [keyEn英语机器人, defaultEn英语机器人],
                [key线图风, default线图风], [key绘本风, default绘本风], [key写实风, default写实风],
                [key实景风, default实景风]
            ].forEach(([k, d]) => {
                if (settingsState.store[k]) settingsState.store[k].images = d.images;
                else settingsState.store[k] = d;
            });
            settingsState.store['__xy_style_img_v'] = XY_STYLE_IMG_V;
        }
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settingsState.store));
    } catch (e) {
        settingsState.store = seedSettingsStore();
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settingsState.store));
    }
}

function persistSettingsStore() {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settingsState.store));
}

function getSettingsItem(scene, dimension, ip) {
    const key = settingsKey(scene, dimension, ip);
    if (!settingsState.store[key]) {
        settingsState.store[key] = { images: [], prompt: '' };
    }
    return settingsState.store[key];
}

function getCurrentSelectedItems() {
    const { scene, dimension, selectedIps } = settingsState.current;
    return (selectedIps || []).map(ip => ({
        ip,
        item: getSettingsItem(scene, dimension, ip)
    }));
}

function getMergedSettingsImages() {
    const merged = [];
    getCurrentSelectedItems().forEach(({ ip, item }) => {
        (item.images || []).forEach((url, imageIndex) => {
            merged.push({ ip, imageIndex, url });
        });
    });
    return merged;
}

function toggleSettingsScene(sceneName) {
    if (settingsState.expandedScenes.has(sceneName)) {
        settingsState.expandedScenes.delete(sceneName);
    } else {
        settingsState.expandedScenes.add(sceneName);
    }
    renderSettingsTree();
}

function toggleSettingsDimension(sceneName, dimensionName) {
    const key = `${sceneName}::${dimensionName}`;
    if (settingsState.expandedDimensions.has(key)) {
        settingsState.expandedDimensions.delete(key);
    } else {
        settingsState.expandedDimensions.add(key);
    }
    renderSettingsTree();
}

function openSettingsNewIpModal(sceneName = null, dimensionName = null) {
    if (sceneName && dimensionName) {
        settingsState.current.scene = sceneName;
        settingsState.current.dimension = dimensionName;
        settingsState.current.selectedIps = [];
    }
    const modal = document.getElementById('settingsNewIpModal');
    const input = document.getElementById('settingsNewIpInput');
    if (modal) modal.classList.remove('hidden');
    if (input) {
        input.value = '';
        setTimeout(() => input.focus(), 0);
    }
}

function closeSettingsNewIpModal() {
    document.getElementById('settingsNewIpModal')?.classList.add('hidden');
}

function confirmCreateSettingsIp() {
    const input = document.getElementById('settingsNewIpInput');
    if (!input) return;
    const name = input.value.trim();
    if (!name) { alert('请输入IP名称'); return; }

    const { scene, dimension } = settingsState.current;
    const sceneNode = settingsTreeData.find(s => s.name === scene);
    if (!sceneNode) return;
    const dimNode = sceneNode.dimensions.find(d => d.name === dimension);
    if (!dimNode) return;
    if (dimNode.ips.includes(name)) { alert('该IP已存在'); return; }

    dimNode.ips.push(name);
    settingsState.current.scene = scene;
    settingsState.current.dimension = dimension;
    settingsState.current.selectedIps = [name];
    settingsState.store[settingsKey(scene, dimension, name)] = { images: [], prompt: '' };
    persistSettingsStore();
    closeSettingsNewIpModal();
    renderSettingsTree();
    renderSettingsPanel();
    // 新IP加入后同步刷新教材插画页菜单
    if (dimension === '人设参考') populateCharacterMenu();
    if (dimension === '风格参考') populateStyleMenu();
}

function selectSettingsLeaf(scene, dimension, ip) {
    settingsState.current.scene = scene;
    settingsState.current.dimension = dimension;
    settingsState.current.selectedIps = [ip];
    settingsState.selectedImageIndexes.clear();
    renderSettingsTree();
    renderSettingsPanel();
}

function renderSettingsSceneTabs() {
    const tabs = document.getElementById('settingsSceneTabs');
    if (!tabs) return;
    tabs.innerHTML = settingsTreeData.map(scene => {
        const isActive = settingsState.current.scene === scene.name;
        return `<button onclick="selectSettingsScene('${scene.name}')" class="px-4 py-1.5 text-sm font-medium rounded-lg transition ${isActive ? 'bg-blue-500 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}">${scene.name}</button>`;
    }).join('');
}

function selectSettingsScene(sceneName) {
    settingsState.current.scene = sceneName;
    // 默认选中该场景第一个维度的第一个IP
    const scene = settingsTreeData.find(s => s.name === sceneName);
    if (scene && scene.dimensions.length > 0) {
        const dim = scene.dimensions[0];
        settingsState.current.dimension = dim.name;
        settingsState.current.selectedIps = dim.ips.length > 0 ? [dim.ips[0]] : [];
    }
    settingsState.selectedImageIndexes.clear();
    renderSettingsSceneTabs();
    renderSettingsTree();
    renderSettingsPanel();
}

function renderSettingsTree() {
    const tree = document.getElementById('settingsTree');
    if (!tree) return;
    const currentSceneName = settingsState.current.scene;
    const scene = settingsTreeData.find(s => s.name === currentSceneName);
    if (!scene) { tree.innerHTML = ''; return; }

    let html = '';
    scene.dimensions.forEach(dim => {
        const ipButtons = dim.ips.map(ip => {
            const active = settingsState.current.dimension === dim.name
                && (settingsState.current.selectedIps || []).includes(ip);
            return `<button class="setting-level-3 w-full text-left px-2 py-1.5 text-sm ${active ? 'active' : 'text-gray-700'}" onclick="selectSettingsLeaf('${scene.name}','${dim.name}','${ip}')">${ip}</button>`;
        }).join('');

        html += `
            <div class="mb-3">
                <div class="text-xs font-semibold text-gray-500 px-2 py-1 uppercase tracking-wide">${dim.name}</div>
                <div class="space-y-0.5 mt-1">
                    ${ipButtons}
                    <button class="setting-level-3 w-full text-left px-2 py-1.5 text-sm text-blue-500 hover:bg-blue-50 border border-dashed border-blue-200 rounded-lg mt-1" onclick="openSettingsNewIpModal('${scene.name}','${dim.name}')">+ 新建</button>
                </div>
            </div>
        `;
    });

    tree.innerHTML = html || '<div class="text-xs text-gray-400 px-2 py-4 text-center">暂无标签</div>';
}

function openSettingsUpload(replaceIndex = null) {
    const input = document.getElementById('settingsImageUploadInput');
    if (!input) return;
    settingsState.uploadReplaceMeta = replaceIndex;
    input.value = '';
    if (replaceIndex === null) {
        input.setAttribute('multiple', '');
    } else {
        input.removeAttribute('multiple');
    }
    input.click();
}

function handleSettingsImageUpload(event) {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;
    const selectedItems = getCurrentSelectedItems();
    if (!selectedItems.length) { alert('请先在左侧选择至少一个子项'); return; }

    const readTasks = files.map(file => new Promise(resolve => {
        const reader = new FileReader();
        reader.onload = e => resolve(e.target.result);
        reader.readAsDataURL(file);
    }));

    Promise.all(readTasks).then(async images => {
        const { scene, dimension } = settingsState.current;

        if (settingsState.uploadReplaceMeta !== null) {
            const meta = settingsState.uploadReplaceMeta;
            const targetItem = getSettingsItem(scene, dimension, meta.ip);
            let imgUrl = images[0];
            // 系统默认IP：同步保存到服务端
            if (isSystemDefaultIp(scene, dimension, meta.ip)) {
                const serverUrl = await saveSystemIpImageToServer(meta.ip, imgUrl);
                if (serverUrl) imgUrl = serverUrl;
            }
            targetItem.images[meta.imageIndex] = imgUrl;
            settingsState.uploadReplaceMeta = null;
        } else {
            for (const { ip, item } of selectedItems) {
                let resolvedImages = images;
                // 系统默认IP：逐张保存到服务端
                if (isSystemDefaultIp(scene, dimension, ip)) {
                    resolvedImages = await Promise.all(images.map(imgUrl => saveSystemIpImageToServer(ip, imgUrl).then(serverUrl => serverUrl || imgUrl)));
                }
                item.images.push(...resolvedImages);
            }
        }
        persistSettingsStore();
        renderSettingsPanel();
    });
}

function settingsDeleteImage(index) {
    const merged = getMergedSettingsImages();
    const target = merged[index];
    if (!target) return;
    const item = getSettingsItem(settingsState.current.scene, settingsState.current.dimension, target.ip);
    item.images.splice(target.imageIndex, 1);
    settingsState.selectedImageIndexes.clear();
    persistSettingsStore();
    renderSettingsPanel();
}

function renderSettingsImageGrid() {
    const mergedImages = getMergedSettingsImages();
    const grid = document.getElementById('settingsImageGrid');
    const empty = document.getElementById('settingsImageEmpty');
    if (!grid || !empty) return;

    if (!mergedImages.length) {
        empty.classList.remove('hidden');
        grid.innerHTML = '';
        return;
    }

    empty.classList.add('hidden');
    grid.innerHTML = mergedImages.map((meta, idx) => {
        const url = meta.url;
        return `
            <div class="setting-image-card settings-draggable-card relative group" draggable="true" data-drag-index="${idx}" ondragstart="handleSettingsDragStart(event)" ondragover="handleSettingsDragOver(event)" ondrop="handleSettingsDrop(event)" ondragend="handleSettingsDragEnd(event)" ondragleave="handleSettingsDragLeave(event)">
                <div class="aspect-[4/3] bg-gray-50">
                    <img src="${url}" class="w-full h-full object-cover cursor-pointer" onclick="openSettingsImageZoom('${url}')" alt="参考图${idx + 1}">
                </div>
                <div class="absolute bottom-2 right-2 flex gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button onclick="downloadImage(event, '${url}')" class="bg-black/60 hover:bg-black text-white rounded-full w-7 h-7 flex items-center justify-center" title="下载"><i class="fa-solid fa-download text-xs"></i></button>
                    <button onclick="settingsDeleteImage(${idx})" class="bg-red-500/80 hover:bg-red-600 text-white rounded-full w-7 h-7 flex items-center justify-center" title="删除"><i class="fa-solid fa-trash text-xs"></i></button>
                </div>
                <div class="drag-placeholder hidden absolute inset-0 border-2 border-dashed border-blue-400 rounded-lg pointer-events-none"></div>
            </div>
        `;
    }).join('');
}

let settingsDragState = { draggedIndex: null, draggedData: null };

function handleSettingsDragStart(event) {
    const card = event.currentTarget;
    const idx = parseInt(card.dataset.dragIndex, 10);
    settingsDragState.draggedIndex = idx;
    settingsDragState.draggedData = getMergedSettingsImages()[idx];
    card.style.opacity = '0.5';
    card.style.transform = 'scale(0.98)';
    event.dataTransfer.effectAllowed = 'move';
}

function handleSettingsDragOver(event) {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const card = event.currentTarget;
    const placeholder = card.querySelector('.drag-placeholder');
    if (placeholder) placeholder.classList.remove('hidden');
}

function handleSettingsDragLeave(event) {
    const card = event.currentTarget;
    const placeholder = card.querySelector('.drag-placeholder');
    if (placeholder) placeholder.classList.add('hidden');
}

function handleSettingsDrop(event) {
    event.preventDefault();
    event.stopPropagation();
    const targetCard = event.currentTarget;
    const targetIdx = parseInt(targetCard.dataset.dragIndex, 10);
    const sourceIdx = settingsDragState.draggedIndex;
    if (sourceIdx === targetIdx || sourceIdx === null) return;
    const mergedImages = getMergedSettingsImages();
    if (sourceIdx >= mergedImages.length || targetIdx >= mergedImages.length) return;
    const temp = mergedImages[sourceIdx];
    mergedImages[sourceIdx] = mergedImages[targetIdx];
    mergedImages[targetIdx] = temp;
    applyMergedImagesToStore(mergedImages);
    persistSettingsStore();
    renderSettingsImageGrid();
}

function handleSettingsDragEnd(event) {
    const card = event.currentTarget;
    card.style.opacity = '1';
    card.style.transform = 'scale(1)';
    document.querySelectorAll('.drag-placeholder').forEach(p => p.classList.add('hidden'));
    settingsDragState.draggedIndex = null;
    settingsDragState.draggedData = null;
}

function applyMergedImagesToStore(mergedImages) {
    const { scene, dimension, selectedIps } = settingsState.current;
    const ipMap = {};
    (selectedIps || []).forEach(ip => { ipMap[ip] = []; });
    mergedImages.forEach(meta => {
        if (ipMap[meta.ip]) ipMap[meta.ip].push(meta.url);
    });
    Object.keys(ipMap).forEach(ip => {
        const item = getSettingsItem(scene, dimension, ip);
        item.images = ipMap[ip];
    });
}

function buildMultiPromptText(items) {
    if (!items.length) return '';
    if (items.length === 1) return items[0].item.prompt || '';
    return items.map(({ ip, item }) => `【${ip}】\n${item.prompt || ''}`).join('\n\n');
}

function saveMultiPromptText(rawText) {
    const items = getCurrentSelectedItems();
    if (!items.length) return;
    if (items.length === 1) {
        items[0].item.prompt = rawText;
        persistSettingsStore();
        return;
    }
    const trimmed = rawText.trim();
    const blockRegex = /【([^\n]+)】\n([\s\S]*?)(?=\n\n【|$)/g;
    const blockMap = {};
    let match;
    while ((match = blockRegex.exec(trimmed)) !== null) {
        blockMap[match[1].trim()] = (match[2] || '').trim();
    }
    if (Object.keys(blockMap).length > 0) {
        items.forEach(({ ip, item }) => {
            if (Object.prototype.hasOwnProperty.call(blockMap, ip)) item.prompt = blockMap[ip];
        });
    } else {
        items.forEach(({ item }) => { item.prompt = rawText; });
    }
    persistSettingsStore();
}

function renderSettingsPanel() {
    const selectedItems = getCurrentSelectedItems();
    const promptInput = document.getElementById('settingsPromptInput');
    if (promptInput) promptInput.value = buildMultiPromptText(selectedItems);
    renderSettingsImageGrid();
}

function handleSettingsPromptInput() {
    const input = document.getElementById('settingsPromptInput');
    if (!input) return;
    if (settingsState.promptSaveTimer) clearTimeout(settingsState.promptSaveTimer);
    settingsState.promptSaveTimer = setTimeout(() => {
        saveMultiPromptText(input.value);
    }, 800);
}

function openSettingsGalleryModal() {
    const modal = document.getElementById('settingsGalleryModal');
    const grid = document.getElementById('settingsGalleryGrid');
    if (!modal || !grid) return;
    settingsState.gallerySelectedIndexes.clear();
    grid.innerHTML = settingsGalleryAssets.map((url, idx) => `
        <button class="setting-gallery-item border border-gray-200 rounded-xl overflow-hidden text-left" onclick="toggleSettingsGalleryItem(event, ${idx})">
            <img src="${url}" class="w-full aspect-[4/3] object-cover" alt="图库图${idx + 1}">
            <div class="px-2 py-1.5 text-xs text-gray-500">素材 ${String(idx + 1).padStart(2, '0')}</div>
        </button>
    `).join('');
    modal.classList.remove('hidden');
}

function closeSettingsGalleryModal() {
    document.getElementById('settingsGalleryModal')?.classList.add('hidden');
}

function toggleSettingsGalleryItem(event, index) {
    event.preventDefault();
    const card = event.currentTarget;
    if (settingsState.gallerySelectedIndexes.has(index)) {
        settingsState.gallerySelectedIndexes.delete(index);
        card.classList.remove('selected');
    } else {
        settingsState.gallerySelectedIndexes.add(index);
        card.classList.add('selected');
    }
}

function confirmSettingsGallerySelection() {
    const selectedItems = getCurrentSelectedItems();
    if (!selectedItems.length) { alert('请先在左侧选择至少一个子项'); return; }
    if (!settingsState.gallerySelectedIndexes.size) { alert('请先选择至少一张图库图片'); return; }
    const selectedUrls = Array.from(settingsState.gallerySelectedIndexes).map(idx => settingsGalleryAssets[idx]);
    selectedItems.forEach(({ item }) => { item.images.push(...selectedUrls); });
    persistSettingsStore();
    closeSettingsGalleryModal();
    renderSettingsPanel();
}

function saveSettingsPanel() {
    // 保存提示词
    const promptInput = document.getElementById('settingsPromptInput');
    if (promptInput) saveMultiPromptText(promptInput.value);
    persistSettingsStore();
    showToast('设置已保存');
}

function initSettingsPage() {
    ensureSettingsStore();
    renderSettingsSceneTabs();
    renderSettingsTree();
    renderSettingsPanel();
    populateCharacterMenu();
    populateStyleMenu();
}

function openSettingsModal() {
    const modal = document.getElementById('settingsModal');
    if (!modal) return;
    modal.classList.remove('hidden');
}

function closeSettingsModal(event) {
    if (event && event.target !== document.getElementById('settingsModal')) return;
    const modal = document.getElementById('settingsModal');
    if (modal) modal.classList.add('hidden');
}

// Close settings modal on Escape key
document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') {
        const modal = document.getElementById('settingsModal');
        if (modal && !modal.classList.contains('hidden')) {
            modal.classList.add('hidden');
        }
    }
});

const DROPDOWN_ICONS = {
    '低年级思思': '/static/images/textbook/ui_assets/dropdown_icons/textbook_char_sisi_low_icon.jpg',
    '思思低年级': '/static/images/textbook/ui_assets/dropdown_icons/textbook_char_sisi_low_icon.jpg',
    '低年级小天': '/static/images/textbook/ui_assets/dropdown_icons/textbook_char_xiaotian_low_icon.jpg',
    '小天低年级': '/static/images/textbook/ui_assets/dropdown_icons/textbook_char_xiaotian_low_icon.jpg',
    '高年级思思': '/static/images/textbook/ui_assets/dropdown_icons/textbook_char_sisi_high_icon.jpg',
    '思思高年级': '/static/images/textbook/ui_assets/dropdown_icons/textbook_char_sisi_high_icon.jpg',
    '高年级小天': '/static/images/textbook/ui_assets/dropdown_icons/textbook_char_xiaotian_high_icon.jpg',
    '小天高年级': '/static/images/textbook/ui_assets/dropdown_icons/textbook_char_xiaotian_high_icon.jpg',
    '小猿': '/static/images/textbook/ui_assets/dropdown_icons/textbook_char_xiaoyuan_icon.jpg',
    '小猿(实景版)': '/static/images/textbook/ui_assets/dropdown_icons/textbook_char_xiaoyuan_realscene_icon.jpg',
    '小猿 (实景)': '/static/images/textbook/ui_assets/dropdown_icons/textbook_char_xiaoyuan_realscene_icon.jpg',
    '思思妈妈': '/static/images/textbook/ui_assets/dropdown_icons/textbook_char_sisi_mom_icon.jpg',
    '思思妈': '/static/images/textbook/ui_assets/dropdown_icons/textbook_char_sisi_mom_icon.jpg',
    '思思爸爸': '/static/images/textbook/ui_assets/dropdown_icons/textbook_char_sisi_dad_icon.jpg',
    '思思爸': '/static/images/textbook/ui_assets/dropdown_icons/textbook_char_sisi_dad_icon.jpg',
    '小天妈妈': '/static/images/textbook/ui_assets/dropdown_icons/textbook_char_xiaotian_mom_icon.jpg',
    '小天妈': '/static/images/textbook/ui_assets/dropdown_icons/textbook_char_xiaotian_mom_icon.jpg',
    '小天爸爸': '/static/images/textbook/ui_assets/dropdown_icons/textbook_char_xiaotian_dad_icon.jpg',
    '小天爸': '/static/images/textbook/ui_assets/dropdown_icons/textbook_char_xiaotian_dad_icon.jpg',
    'Daisy': '/static/images/textbook/ui_assets/dropdown_icons/textbook_char_daisy_icon.jpg',
    'Frank': '/static/images/textbook/ui_assets/dropdown_icons/textbook_char_frank_icon.jpg',
    'Lily': '/static/images/textbook/ui_assets/dropdown_icons/textbook_char_lily_icon.jpg',
    'Luke': '/static/images/textbook/ui_assets/dropdown_icons/textbook_char_luke_icon.jpg',
    '英语机器人': '/static/images/textbook/ui_assets/dropdown_icons/textbook_char_robot_en_icon.jpg',
    '机器人 (英语)': '/static/images/textbook/ui_assets/dropdown_icons/textbook_char_robot_en_icon.jpg',
    '线图': '/static/images/textbook/ui_assets/dropdown_icons/textbook_style_lineart_icon.jpg',
    '绘本': '/static/images/textbook/ui_assets/dropdown_icons/textbook_style_picturebook_icon.jpg',
    '写实': '/static/images/textbook/ui_assets/dropdown_icons/textbook_style_realistic_icon.jpg',
    '实景': '/static/images/textbook/ui_assets/dropdown_icons/textbook_style_realscene_icon.jpg'
};

const XY_STYLE_ICONS = {
    '线图': '/static/images/versatile_ape/ui_assets/ui_style_lineart.jpg',
    '绘本': '/static/images/versatile_ape/ui_assets/ui_style_picture_book.jpg',
    '扁平': '/static/images/versatile_ape/ui_assets/ui_style_flat.jpg',
    '厚涂': '/static/images/versatile_ape/ui_assets/ui_style_thickpaint.jpg',
    '3D': '/static/images/versatile_ape/ui_assets/ui_style_3d.jpg'
};

function _syncMenuCardState(menu) {
    if (!menu) return;
    const rows = menu.querySelectorAll('.jc-ip-row');
    const cells = menu.querySelectorAll('.jc-ip-img-cell');
    rows.forEach((row, idx) => {
        const input = row.querySelector('input');
        const checked = input && input.checked;
        row.classList.toggle('ip-selected', checked);
        if (cells[idx]) cells[idx].classList.toggle('ip-selected', checked);
    });
}

function jcIpHover(el, idx, entering) {
    const menu = el.closest('#characterMenu, #styleMenu');
    if (!menu) return;
    menu.querySelectorAll('.jc-ip-row')[idx]?.classList.toggle('ip-hovered', entering);
    menu.querySelectorAll('.jc-ip-img-cell')[idx]?.classList.toggle('ip-hovered', entering);
}

function jcIpImgClick(cell, idx) {
    const menu = cell.closest('#characterMenu, #styleMenu');
    if (!menu) return;
    const rows = menu.querySelectorAll('.jc-ip-row');
    if (!rows[idx]) return;
    const input = rows[idx].querySelector('input');
    if (!input) return;
    if (input.type === 'radio') {
        menu.querySelectorAll('input[type="radio"]').forEach(radio => { radio.checked = false; });
        input.checked = true;
    } else {
        input.checked = !input.checked;
    }
    input.dispatchEvent(new Event('change', { bubbles: true }));
}

function _setupMenuScrollSync(menu) {
    const textCol = menu.querySelector('.jc-text-col');
    const imgCol = menu.querySelector('.jc-img-col');
    if (!textCol || !imgCol) return;
    let syncing = false;
    textCol.addEventListener('scroll', () => {
        if (syncing) return;
        syncing = true;
        const pct = textCol.scrollTop / Math.max(1, textCol.scrollHeight - textCol.clientHeight);
        imgCol.scrollTop = pct * (imgCol.scrollHeight - imgCol.clientHeight);
        syncing = false;
    });
    imgCol.addEventListener('scroll', () => {
        if (syncing) return;
        syncing = true;
        const pct = imgCol.scrollTop / Math.max(1, imgCol.scrollHeight - imgCol.clientHeight);
        textCol.scrollTop = pct * (textCol.scrollHeight - textCol.clientHeight);
        syncing = false;
    });
}

// 根据设置页教材插画>人设参考的IP列表动态填充人设参考菜单
function populateCharacterMenu() {
    const menu = document.getElementById('characterMenu');
    if (!menu) return;
    const scene = settingsTreeData.find(s => s.name === '教材插画');
    if (!scene) return;
    const dim = scene.dimensions.find(d => d.name === '人设参考');
    if (!dim) return;
    const ips = dim.ips.filter(ip => ip !== '新建');
    const textRows = ips.map((ip, idx) =>
        `<label class="jc-ip-row flex items-center px-2.5 py-[7px] cursor-pointer"
                data-idx="${idx}"
                onmouseenter="jcIpHover(this,${idx},true)" onmouseleave="jcIpHover(this,${idx},false)">
            <input type="checkbox" value="${ip}" class="hidden"
                   onchange="updateCharacterSelection(); _syncMenuCardState(document.getElementById('characterMenu'))">
            <span class="text-xs text-gray-700 leading-tight truncate w-full" title="${ip}">${ip}</span>
        </label>`
    ).join('');
    const imgCells = ips.map((ip, idx) => {
        const iconPath = DROPDOWN_ICONS[ip] || '';
        const imgEl = iconPath
            ? `<img src="${iconPath}" class="w-full h-full object-cover" alt="${ip}" loading="lazy">`
            : `<div class="w-full h-full bg-gray-100 flex items-center justify-center text-gray-400 text-xs">${ip[0]}</div>`;
        return `<div class="jc-ip-img-cell relative aspect-[4/3] rounded-lg overflow-hidden border-2 border-transparent cursor-pointer"
                     data-idx="${idx}"
                     onmouseenter="jcIpHover(this,${idx},true)" onmouseleave="jcIpHover(this,${idx},false)"
                     onclick="jcIpImgClick(this,${idx})">${imgEl}</div>`;
    }).join('');
    menu.innerHTML =
        `<div class="flex" style="max-height:320px;user-select:none">
            <div class="jc-text-col overflow-y-auto shrink-0 border-r border-gray-100 py-1" style="width:92px;max-height:320px">${textRows}</div>
            <div class="jc-img-col overflow-y-auto flex-1 p-2" style="max-height:320px">
                <div class="grid grid-cols-3 gap-1.5">${imgCells}</div>
            </div>
        </div>`;
    _setupMenuScrollSync(menu);
}

// 根据设置页教材插画>风格参考的IP列表动态填充风格参考菜单
function populateStyleMenu() {
    const menu = document.getElementById('styleMenu');
    if (!menu) return;
    const scene = settingsTreeData.find(s => s.name === '教材插画');
    if (!scene) return;
    const dim = scene.dimensions.find(d => d.name === '风格参考');
    if (!dim) return;
    const ips = dim.ips.filter(ip => ip !== '新建');
    const textRows = ips.map((ip, idx) =>
        `<label class="jc-ip-row flex items-center px-2.5 py-[7px] cursor-pointer"
                data-idx="${idx}"
                onmouseenter="jcIpHover(this,${idx},true)" onmouseleave="jcIpHover(this,${idx},false)">
            <input type="radio" name="style-ip-select" value="${ip}" class="hidden"
                   onchange="updateStyleSelection(currentStyleTaskId); _syncMenuCardState(document.getElementById('styleMenu'))">
            <span class="text-xs text-gray-700 leading-tight truncate w-full" title="${ip}">${ip}</span>
        </label>`
    ).join('');
    const imgCells = ips.map((ip, idx) => {
        const iconPath = DROPDOWN_ICONS[ip] || '';
        const imgEl = iconPath
            ? `<img src="${iconPath}" class="w-full h-full object-cover" alt="${ip}" loading="lazy">`
            : `<div class="w-full h-full bg-gray-100 flex items-center justify-center text-gray-400 text-xs">${ip[0]}</div>`;
        return `<div class="jc-ip-img-cell relative aspect-[4/3] rounded-lg overflow-hidden border-2 border-transparent cursor-pointer"
                     data-idx="${idx}"
                     onmouseenter="jcIpHover(this,${idx},true)" onmouseleave="jcIpHover(this,${idx},false)"
                     onclick="jcIpImgClick(this,${idx})">${imgEl}</div>`;
    }).join('');
    menu.innerHTML =
        `<div class="flex" style="max-height:320px;user-select:none">
            <div class="jc-text-col overflow-y-auto shrink-0 border-r border-gray-100 py-1" style="width:80px;max-height:320px">${textRows}</div>
            <div class="jc-img-col overflow-y-auto flex-1 p-2" style="max-height:320px">
                <div class="grid grid-cols-2 gap-1.5">${imgCells}</div>
            </div>
        </div>`;
    _setupMenuScrollSync(menu);
}

// 设置页参考图放大查看
let zoomState = {
    currentZoom: 1, minZoom: 1, maxZoom: 3,
    offsetX: 0, offsetY: 0,
    isDragging: false, dragStartX: 0, dragStartY: 0,
    dragStartOffsetX: 0, dragStartOffsetY: 0
};

function openSettingsImageZoom(imageUrl) {
    const modal = document.getElementById('settingsImageZoomModal');
    const container = document.getElementById('settingsImageZoomContainer');
    if (!modal || !container) return;
    zoomState.currentZoom = 1; zoomState.offsetX = 0; zoomState.offsetY = 0; zoomState.isDragging = false;
    const img = document.createElement('img');
    img.id = 'settingsImageZoomImg';
    img.src = imageUrl;
    img.alt = '放大查看';
    img.onload = function() {
        const containerWidth = container.clientWidth;
        const containerHeight = container.clientHeight;
        const scaleX = containerWidth / img.naturalWidth;
        const scaleY = containerHeight / img.naturalHeight;
        zoomState.minZoom = Math.min(scaleX, scaleY);
        zoomState.currentZoom = zoomState.minZoom;
        zoomState.maxZoom = Math.max(3, zoomState.minZoom * 2);
        applySettingsZoomTransform();
    };
    img.addEventListener('wheel', handleSettingsZoomWheel, { passive: false });
    container.innerHTML = '';
    container.appendChild(img);
    modal.classList.remove('hidden');
}

function closeSettingsImageZoom(event) {
    if (event && event.target.id !== 'settingsImageZoomModal') return;
    const modal = document.getElementById('settingsImageZoomModal');
    const container = document.getElementById('settingsImageZoomContainer');
    if (modal) modal.classList.add('hidden');
    if (container) container.innerHTML = '';
    zoomState.isDragging = false;
}

function handleSettingsZoomWheel(event) {
    event.preventDefault();
    const delta = event.deltaY > 0 ? -0.1 : 0.1;
    const newZoom = Math.max(zoomState.minZoom, Math.min(zoomState.maxZoom, zoomState.currentZoom + delta));
    if (newZoom === zoomState.currentZoom) return;
    const img = document.getElementById('settingsImageZoomImg');
    const container = document.getElementById('settingsImageZoomContainer');
    if (!img || !container) return;
    const rect = container.getBoundingClientRect();
    const mouseX = event.clientX - rect.left - container.clientWidth / 2;
    const mouseY = event.clientY - rect.top - container.clientHeight / 2;
    const scaleRatio = newZoom / zoomState.currentZoom;
    zoomState.offsetX = (zoomState.offsetX + mouseX) * scaleRatio - mouseX;
    zoomState.offsetY = (zoomState.offsetY + mouseY) * scaleRatio - mouseY;
    zoomState.currentZoom = newZoom;
    applySettingsZoomTransform();
}

function applySettingsZoomTransform() {
    const img = document.getElementById('settingsImageZoomImg');
    if (!img) return;
    img.style.transform = `scale(${zoomState.currentZoom})`;
}
// ===== 设置页 END =====

// ===== 总任务列表 =====

// 标记是否已加载过历史（每次登入后重置）
let _taskHistoryLoaded = false;
let _taskHistoryLoadingPromise = null;

async function reserveNextTaskNumber() {
    // 访客模式沿用本地自增。
    if (typeof _guestMode !== 'undefined' && _guestMode) {
        currentTaskNumber++;
        return currentTaskNumber;
    }

    // 登录用户从服务端获取下一个可用批次号，确保跨会话不冲突。
    try {
        const resp = await fetch('/api/task-next-batch-id');
        if (resp.ok) {
            const data = await resp.json();
            const next = Number(data?.nextBatchId);
            if (Number.isInteger(next) && next > 0) {
                if (next - 1 > currentTaskNumber) currentTaskNumber = next - 1;
                return next;
            }
        }
    } catch (e) {
        console.warn('[TaskRecord] 获取 next batch id 失败，回退本地编号:', e);
    }

    currentTaskNumber++;
    return currentTaskNumber;
}

/**
 * 将任务批次记录持久化到服务端（镜像 addToGallery 的保存模式）。
 * 访客模式静默跳过，失败只打 warning 不影响主流程。
 */
async function saveTaskRecord(taskEntry) {
    if (typeof _guestMode !== 'undefined' && _guestMode) return;
    if (!taskEntry) return;
    try {
        await fetch('/api/task-batch', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                batchId:         taskEntry.taskNumber,
                category:        taskEntry.category || '教材插画',
                status:          taskEntry.status   || '进行中',
                tasks:           taskEntry.tasks    || [],
                resultSnapshots: taskEntry.resultSnapshots || [],
                progressPct:     taskEntry.progressPct    || 0,
                createdAtMs:     taskEntry.createdAtMs,
            }),
        });
    } catch (e) {
        console.warn('[TaskRecord] 保存失败:', e);
    }
}

/**
 * 从服务端删除任务批次记录（用户主动删除时调用）。
 */
async function deleteTaskRecord(batchId) {
    if (typeof _guestMode !== 'undefined' && _guestMode) return;
    try {
        await fetch(`/api/task-batch/${batchId}`, { method: 'DELETE' });
    } catch (e) {
        console.warn('[TaskRecord] 删除失败:', e);
    }
}

async function loadTaskHistory() {
    if (_taskHistoryLoaded) return;
    if (_taskHistoryLoadingPromise) return _taskHistoryLoadingPromise;

    _taskHistoryLoadingPromise = (async () => {
    try {
        const resp = await fetch('/api/task-history');
        if (!resp.ok) {
            _taskHistoryLoaded = false;
            return; // 未登录或请求失败
        }
        const batches = await resp.json();

        // 清除上次加载的历史条目（换账号登录时刷新）
        allTasks = allTasks.filter(t => !t.fromHistory);

        if (!Array.isArray(batches) || batches.length === 0) {
            renderTaskList();
            return;
        }

        const existingIds = new Set(allTasks.map(t => t.taskNumber));
        const pad = n => String(n).padStart(2, '0');

        for (const b of batches) {
            if (existingIds.has(b.batch_id)) continue; // 当前会话已有此批次，跳过

            const dt = new Date(b.createdAt);
            const createdAt = `${pad(dt.getMonth()+1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`;

            // 从结果快照中提取预览图
            const previewImgs = [];
            for (const snap of (b.resultSnapshots || [])) {
                for (const url of (snap.result_urls || [])) {
                    if (url && url !== 'failed' && url !== '' && previewImgs.length < 2) previewImgs.push(url);
                }
                if (previewImgs.length >= 2) break;
            }

            allTasks.push({
                taskNumber: b.batch_id,
                tasks: b.tasks || [],
                status: b.status,
                category: b.category || '教材插画',
                createdAt,
                createdAtMs: new Date(b.createdAt).getTime(),
                previewImgs,
                progressPct: b.progressPct || 0,
                resultSnapshots: b.resultSnapshots || [],
                fromHistory: true
            });

            // 保证 currentTaskNumber 不低于历史中的最大批次号，避免新建任务ID冲突
            if (b.batch_id >= currentTaskNumber) {
                currentTaskNumber = b.batch_id;
            }
        }

        // 检查仍在进行中的历史任务是否还在服务器上运行
        const activeBatches = batches.filter(b => b.status === '进行中' || b.status === '正在排队');
        for (const b of activeBatches) {
            if (existingIds.has(b.batch_id)) continue;
            try {
                const statusResp = await fetch(`/api/status?batch_id=${b.batch_id}`);
                if (!statusResp.ok) continue;
                const statusData = await statusResp.json();
                const t = allTasks.find(t => t.taskNumber === b.batch_id);
                if (!t) continue;
                if (statusData.total > 0 && statusData.completed < statusData.total) {
                    // 服务器上仍在运行，重新连接轮询
                    t.status = '进行中';
                    if (!activeGenerationBatch && pendingBatchQueue.length === 0) {
                        activeGenerationBatch = { taskNumber: b.batch_id, tasks: b.tasks || [] };
                        currentGeneratingTaskId = 1;
                        startPolling();
                    } else if (!pendingBatchQueue.find(p => p.taskNumber === b.batch_id)) {
                        pendingBatchQueue.push({ taskNumber: b.batch_id, tasks: b.tasks || [] });
                    }
                } else if (statusData.total > 0 && statusData.completed >= statusData.total) {
                    // 服务器上已完成，补充快照
                    t.status = '已完成';
                    t.progressPct = 100;
                    if (statusData.results && statusData.results.length > 0) {
                        t.resultSnapshots = statusData.results;
                        // 用生成结果图更新预览图
                        const donePreviewImgs = [];
                        for (const r of statusData.results) {
                            for (const u of (r.result_urls || [])) {
                                if (u && u !== 'failed' && u !== '' && donePreviewImgs.length < 2) donePreviewImgs.push(u);
                            }
                            if (donePreviewImgs.length >= 2) break;
                        }
                        if (donePreviewImgs.length > 0) t.previewImgs = donePreviewImgs;
                    }
                }
            } catch (_) { /* 忽略单次检查失败 */ }
        }

        _taskHistoryLoaded = true;
        await syncTaskHistoryImagesToGallery();
        renderTaskList();
    } catch (e) {
        _taskHistoryLoaded = false;
        console.error('[TaskHistory] 加载失败:', e);
    }
    })();

    try {
        await _taskHistoryLoadingPromise;
    } finally {
        _taskHistoryLoadingPromise = null;
    }
}

async function syncTaskHistoryImagesToGallery() {
    if (typeof _guestMode !== 'undefined' && _guestMode) return;

    const collectionMap = {
        '教材插画': 'jiaocai',
        '百变小猿': 'xiaoyuan',
    };

    const pending = [];
    for (const batch of allTasks) {
        const collection = batch.category && batch.category.startsWith('表情动态')
            ? 'biaoqing'
            : (collectionMap[batch.category] || 'jiaocai');
        const snapshots = batch.resultSnapshots || [];
        for (const snap of snapshots) {
            const task = (batch.tasks || []).find(t => t.task_id === snap.task_id) || {};
            for (const url of (snap.result_urls || [])) {
                if (!url || url === 'failed' || url === '') continue;
                if (_galleryAddedUrls.has(url)) continue;
                pending.push({
                    url,
                    sourceUrl: url,
                    collection,
                    prompt: task.prompt || task.user_prompt || '',
                    characterIps: task.character_ip_names || [],
                    styleIps: task.style_ip_names || [],
                });
                _galleryAddedUrls.add(url);
            }
        }
    }

    if (pending.length === 0) return;
    console.log('[TaskHistory] 补偿同步图库图片数量:', pending.length);

    for (const item of pending) {
        try {
            await addToGallery({
                url: item.url,
                sourceUrl: item.sourceUrl,
                prompt: item.prompt,
                imageType: 'generated',
                characterIps: item.characterIps,
                styleIps: item.styleIps,
            }, item.collection);
        } catch (e) {
            console.warn('[TaskHistory] 补偿同步单图失败:', e?.message || e);
        }
    }
}

function resetTaskHistory() {
    _taskHistoryLoaded = false;
    _taskHistoryLoadingPromise = null;
}

function addTaskToList(taskNumber, tasks, initialStatus) {
    const category = '教材插画';
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const createdAt = `${pad(now.getMonth()+1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
    // 按优先级抓取：内容参考 → 人设参考（含标签） → 风格参考（含标签），最多2张
    const previewImgs = [];
    tasks.forEach(t => {
        if (previewImgs.length >= 2) return;
        const charIpImgs = (t.character_ip_names || []).map(n => DROPDOWN_ICONS[n]).filter(Boolean);
        const styleIpImgs = (t.style_ip_names || []).map(n => DROPDOWN_ICONS[n]).filter(Boolean);
        const imgs = [
            ...(t.ref_image_urls || []),
            ...(t.character_user_image_urls || []),
            ...charIpImgs,
            ...(t.style_user_image_urls || []),
            ...styleIpImgs
        ];
        for (const img of imgs) {
            if (img && previewImgs.length < 2) previewImgs.push(img);
        }
    });
    allTasks.push({
        taskNumber,
        tasks,
        status: initialStatus || '进行中',
        category,
        createdAt,
        createdAtMs: now.getTime(),
        previewImgs,
        progressPct: 0,
        resultSnapshots: []
    });
    renderTaskList();
}

// 排序状态：{field: 'num'|'time', dir: 'asc'|'desc'}
let tlSortState = { field: 'num', dir: 'desc' };

function tlSetSort(field, dir) {
    tlSortState = { field, dir };
    renderTaskList();
}

function renderTaskList() {
    const rows = document.getElementById('tl-rows');
    const empty = document.getElementById('tl-empty');
    // 过滤
    const progressChecked = Array.from(document.querySelectorAll('.tl-progress-check:checked')).map(c => c.value);
    const categoryChecked = Array.from(document.querySelectorAll('.tl-category-check:checked')).map(c => c.value);
    let list = [...allTasks];
    if (progressChecked.length) list = list.filter(t => progressChecked.includes(t.status));
    if (categoryChecked.length) {
        list = list.filter(t =>
            categoryChecked.includes(t.category) ||
            (categoryChecked.includes('表情动态') && t.category?.startsWith('表情动态'))
        );
    }
    // 排序
    list.sort((a, b) => {
        let va, vb;
        if (tlSortState.field === 'time') {
            va = a.createdAtMs || 0;
            vb = b.createdAtMs || 0;
        } else {
            va = a.taskNumber;
            vb = b.taskNumber;
        }
        return tlSortState.dir === 'asc' ? va - vb : vb - va;
    });

    if (list.length === 0) {
        rows.innerHTML = '';
        empty.classList.remove('hidden');
        return;
    }
    empty.classList.add('hidden');

    rows.innerHTML = list.map(t => {
        const numStr = String(t.taskNumber).padStart(2, '0');
        const isRunning = t.status === '进行中';
        const isPaused = t.status === '已暂停';
        const isQueued = t.status === '正在排队';
        const isDone = t.status === '已完成';

        // 进度列
        let progressCell;
        if (isRunning) {
            progressCell = `<div class="flex items-center gap-2">
                <div class="h-2 bg-gray-200 rounded-full overflow-hidden" style="width:100px">
                    <div class="h-full bg-blue-400 rounded-full transition-all" style="width:${t.progressPct || 0}%"></div>
                </div>
                <span class="text-xs text-blue-500 font-medium">${t.progressPct || 0}%</span>
            </div>`;
        } else if (isPaused) {
            progressCell = `<div class="flex items-center gap-2">
                <div class="h-2 bg-gray-200 rounded-full overflow-hidden" style="width:100px">
                    <div class="h-full bg-yellow-400 rounded-full transition-all" style="width:${t.progressPct || 0}%"></div>
                </div>
                <span class="text-xs text-yellow-500 font-medium">已暂停</span>
            </div>`;
        } else if (isDone) {
            progressCell = `<span class="text-xs text-green-500">已完成</span>`;
        } else {
            // 正在排队
            progressCell = `<span class="text-xs text-gray-500">正在排队</span>`;
        }

        // 预览：最多2张
        const previews = t.previewImgs && t.previewImgs.length
            ? t.previewImgs.slice(0, 2).map(src => `<img src="${src}" class="w-8 h-8 rounded object-cover border border-gray-200 cursor-pointer" onclick="event.stopPropagation();showImagePreview('${src}')">`).join('')
            : '<span class="text-xs text-gray-400">—</span>';

        // 操作列按钮
        let opBtns;
        const _delBtn = `<button onclick="event.stopPropagation();showDeleteConfirm(${t.taskNumber})" class="text-xs px-2 py-1 rounded border border-red-200 bg-white text-red-500 hover:bg-red-50 hover:border-red-300 transition" title="删除任务">删除</button>`;
        if (isDone) {
            opBtns = `<button onclick="tlRowAction(event,'copy',${t.taskNumber})" class="text-xs px-2 py-1 rounded border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 hover:border-gray-300 transition" title="复制以生成新任务">复制</button>${_delBtn}`;
        } else if (isPaused) {
            opBtns = `<button onclick="tlRowAction(event,'resume',${t.taskNumber})" class="text-xs px-2 py-1 rounded border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 hover:border-gray-300 transition">开始</button>
                       <button onclick="tlRowAction(event,'copy',${t.taskNumber})" class="text-xs px-2 py-1 rounded border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 hover:border-gray-300 transition" title="复制以生成新任务">复制</button>${_delBtn}`;
        } else {
            // 进行中 或 正在排队
            opBtns = `<button onclick="tlRowAction(event,'pause',${t.taskNumber})" class="text-xs px-2 py-1 rounded border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 hover:border-gray-300 transition">暂停</button>
                       <button onclick="tlRowAction(event,'copy',${t.taskNumber})" class="text-xs px-2 py-1 rounded border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 hover:border-gray-300 transition" title="复制以生成新任务">复制</button>${_delBtn}`;
        }

        return `
            <div class="grid items-center px-5 py-3 text-sm text-gray-700 hover:bg-gray-50 cursor-pointer tl-task-row" data-task-number="${t.taskNumber}" style="grid-template-columns: 32px 100px 1fr 130px 160px 120px 160px" onclick="openTaskDetail(${t.taskNumber})">
                <div onclick="event.stopPropagation()"><input type="checkbox" class="tl-row-check accent-blue-500" value="${t.taskNumber}" onchange="tlUpdateSelectAll()"></div>
                <div class="font-medium text-gray-800">${numStr}</div>
                <div>${progressCell}</div>
                <div class="text-xs text-gray-500">${t.category}</div>
                <div class="text-xs text-gray-400">${t.createdAt}</div>
                <div class="flex gap-1" onclick="event.stopPropagation()">${previews}</div>
                <div class="flex items-center gap-1 flex-wrap" onclick="event.stopPropagation()">${opBtns}</div>
            </div>
        `;
    }).join('');
    renderInProgressCards();
    tlUpdateBatchBtns();
}

function openTaskDetail(taskNumber) {
    currentDetailTaskNumber = taskNumber;
    const t = allTasks.find(t => t.taskNumber === taskNumber);
    if (!t) return;

    // 百变小猿任务 → 路由到专属进度页
    if (t.category === '百变小猿') {
        xyCurrentDetailBatchNum = taskNumber;
        xyOpenProgressView(taskNumber);
        return;
    }

    if (t.category?.startsWith('表情动态') && typeof window.bqOpenProgressView === 'function') {
        window.bqOpenProgressView(taskNumber);
        return;
    }

    // 更新进度页标题
    document.getElementById('taskNumberDisplay').innerText = String(taskNumber).padStart(2, '0');
    const _jcCatEl = document.getElementById('jc-task-category-label');
    if (_jcCatEl) _jcCatEl.innerText = t.category || '';

    // 重置进度条样式（可能上一次是绿色完成态）
    const bar = document.getElementById('mainProgressBar');
    const text = document.getElementById('mainProgressText');
    bar.classList.remove('bg-green-500');
    bar.classList.add('bg-blue-500');
    text.classList.remove('text-green-500');
    text.classList.add('text-blue-500');

    const pauseBtn = document.getElementById('btnPauseTask');

    if (t.status === '已完成') {
        // 历史任务：显示快照，进度条100%绿色，无暂停键
        bar.style.width = '100%';
        bar.classList.remove('bg-blue-500');
        bar.classList.add('bg-green-500');
        text.innerText = '生成完成！';
        text.classList.remove('text-blue-500');
        text.classList.add('text-green-500');
        if (pauseBtn) pauseBtn.classList.add('hidden');
        document.getElementById('progressContainer').innerHTML = '';
        renderProgressCards(t.tasks, t.resultSnapshots || [], taskNumber);
    } else if (t.status === '正在排队') {
        // 排队中任务：进度条0%，显示"未开始"，图片卡片全部显示"正在排队"，无暂停键
        bar.style.width = '0%';
        text.innerText = '未开始';
        if (pauseBtn) pauseBtn.classList.add('hidden');
        document.getElementById('progressContainer').innerHTML = '';
        renderProgressCards(t.tasks, null, taskNumber, true);
    } else if (t.status === '已暂停') {
        // 已暂停任务：显示已有进度，图片槽未完成的显示"暂停生成"，无暂停键
        bar.style.width = (t.progressPct || 0) + '%';
        text.innerText = `${t.progressPct || 0}%`;
        if (pauseBtn) pauseBtn.classList.add('hidden');
        document.getElementById('progressContainer').innerHTML = '';
        renderProgressCards(t.tasks, t.resultSnapshots || [], taskNumber, false, true);
    } else if (activeGenerationBatch && taskNumber === activeGenerationBatch.taskNumber) {
        // 活跃任务：渲染进度卡片，不填充快照（等轮询更新），显示暂停键
        bar.style.width = (t.progressPct || 0) + '%';
        text.innerText = `${t.progressPct || 0}%`;
        if (pauseBtn) pauseBtn.classList.remove('hidden');
        document.getElementById('progressContainer').innerHTML = '';
        renderProgressCards(t.tasks, null, taskNumber);
    } else {
        // 进行中但非活跃批次（兜底处理），无暂停键
        bar.style.width = (t.progressPct || 0) + '%';
        text.innerText = `${t.progressPct || 0}%`;
        if (pauseBtn) pauseBtn.classList.add('hidden');
        document.getElementById('progressContainer').innerHTML = '';
        renderProgressCards(t.tasks, t.resultSnapshots || [], taskNumber);
    }

    showView('view-progress');
    // 进度页也算在 task/progress 视图内
    isOnTaskOrProgressView = true;
}

// ─── 生成中任务预览卡片区（两页共用）────────────────────────────────────────
function renderInProgressCards() {
    const jcEl = document.getElementById('jc-inprogress-cards');
    const xyEl = document.getElementById('xy-inprogress-cards');
    const jcTasks = allTasks.filter(t => t.category === '教材插画' && t.status !== '已完成')
                             .sort((a, b) => b.taskNumber - a.taskNumber);
    const xyTasks = allTasks.filter(t => t.category === '百变小猿' && t.status !== '已完成')
                             .sort((a, b) => b.taskNumber - a.taskNumber);
    if (jcEl) _renderIPCards(jcEl, jcTasks);
    if (xyEl) _renderIPCards(xyEl, xyTasks);
}

function _renderIPCards(container, tasks) {
    container.classList.toggle('hidden', tasks.length === 0);
    container.innerHTML = tasks.map(t => {
        const thumbs = [];
        (t.resultSnapshots || []).forEach(r =>
            (r.result_urls || []).forEach(u => {
                if (thumbs.length < 6 && u && u !== 'failed' && u !== '') thumbs.push(u);
            })
        );
        const isQueued = t.status === '正在排队';
        const isPaused = t.status === '已暂停';
        // 实际槽位数 = min(6, 该任务所有需求的生成数量之和)
        const totalSlots = Math.min(6, (t.tasks || []).reduce((s, req) => s + (req.generate_count || 2), 0));
        const slots = Array(totalSlots).fill(null).map((_, i) => {
            const url = thumbs[i] || '';
            if (url) {
                return `<div class="w-[108px] h-[81px] rounded-lg border border-gray-200 overflow-hidden bg-gray-50 shrink-0"><img src="${url}" class="w-full h-full object-cover"/></div>`;
            }
            let inner;
            if (isQueued) {
                inner = `<span class="text-[9px] text-gray-400 text-center leading-tight">正在<br>排队</span>`;
            } else if (isPaused) {
                inner = `<span class="text-[9px] text-gray-400 text-center leading-tight">暂停<br>生成</span>`;
            } else {
                inner = `<img src="/static/loading.gif" style="width:96px;height:40px;" />`;
            }
            return `<div class="w-[108px] h-[81px] rounded-lg border border-gray-200 bg-gray-100 shrink-0 flex flex-col items-center justify-center">${inner}</div>`;
        }).join('');
        const numStr = String(t.taskNumber).padStart(2, '0');
        const pct = t.progressPct || 0;
        let statusText, barColor;
        if (isQueued)      { statusText = '正在排队'; barColor = 'bg-gray-300'; }
        else if (isPaused) { statusText = '已暂停';   barColor = 'bg-yellow-400'; }
        else               { statusText = '正在生成'; barColor = 'bg-blue-500'; }
        return `
<div class="bg-white rounded-xl border border-gray-200 shadow-sm px-5 py-4 flex items-center gap-3">
    <div class="w-16 shrink-0 font-bold text-gray-800 text-sm">任务 ${numStr}</div>
    <div class="flex gap-1.5 shrink-0">${slots}</div>
    <div class="shrink-0 flex flex-col gap-2 min-w-[120px] ml-auto">
        <button onclick="openTaskDetail(${t.taskNumber})" class="text-xs px-3 py-1.5 bg-blue-500 hover:bg-blue-600 text-white rounded-lg transition font-medium w-full text-center">查看详情</button>
        <div class="w-full">
            <div class="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                <div class="h-full ${barColor} rounded-full transition-all duration-500" style="width:${pct}%"></div>
            </div>
            <div class="text-[10px] mt-1 flex items-center justify-between gap-1">
                <span class="text-gray-400">${statusText}</span>
                <span class="text-gray-400">${pct}%</span>
            </div>
        </div>
    </div>
</div>`;
    }).join('');
}
// ─────────────────────────────────────────────────────────────────────────────

function toggleTlDropdown(id) {
    const container = document.getElementById(id);
    const menu = container.querySelector('.tl-dropdown-menu');
    // 关闭其他
    document.querySelectorAll('.tl-dropdown-menu').forEach(m => {
        if (m !== menu) m.classList.add('hidden');
    });
    menu.classList.toggle('hidden');
}

function closeTlDropdowns() {
    document.querySelectorAll('.tl-dropdown-menu').forEach(m => m.classList.add('hidden'));
}

function resetTlFilters() {
    document.querySelectorAll('.tl-progress-check, .tl-category-check').forEach(cb => cb.checked = false);
    tlSortState = { field: 'num', dir: 'desc' };
    renderTaskList();
}

function tlToggleSelectAll(cb) {
    document.querySelectorAll('.tl-row-check').forEach(c => c.checked = cb.checked);
    tlUpdateBatchBtns();
}

function tlUpdateSelectAll() {
    const all = document.querySelectorAll('.tl-row-check');
    const checked = document.querySelectorAll('.tl-row-check:checked');
    const selectAll = document.getElementById('tl-select-all');
    if (selectAll) selectAll.checked = all.length > 0 && all.length === checked.length;
    tlUpdateBatchBtns();
}

function tlUpdateBatchBtns() {
    const checkedNums = Array.from(document.querySelectorAll('.tl-row-check:checked')).map(c => Number(c.value));
    const batchBtns   = document.getElementById('tl-batch-btns');
    const pauseBtn    = document.getElementById('tl-batch-pause-btn');
    const resumeBtn   = document.getElementById('tl-batch-resume-btn');
    const deleteBtn   = document.getElementById('tl-batch-delete-btn');
    if (!batchBtns) return;

    if (checkedNums.length === 0) {
        batchBtns.classList.add('hidden');
        return;
    }

    const selected = checkedNums.map(n => allTasks.find(t => t.taskNumber === n)).filter(Boolean);
    const statuses = selected.map(t => t.status);

    const hasActiveOrQueued = statuses.some(s => s === '进行中' || s === '正在排队');
    const allPaused  = statuses.length > 0 && statuses.every(s => s === '已暂停');

    const showPause  = hasActiveOrQueued;
    const showResume = allPaused;

    // 有勾选就始终显示容器（删除按钮一直显示）
    batchBtns.classList.remove('hidden');
    if (pauseBtn)  pauseBtn.classList.toggle('hidden',  !showPause);
    if (resumeBtn) resumeBtn.classList.toggle('hidden', !showResume);
    if (deleteBtn) deleteBtn.classList.remove('hidden');
}

function tlBatchAction(action) {
    const checked = Array.from(document.querySelectorAll('.tl-row-check:checked')).map(c => Number(c.value));
    if (!checked.length) return;
    if (action === 'pause') {
        // 批量暂停：仅暂停「进行中」和「正在排队」的任务
        checked.forEach(num => {
            const t = allTasks.find(t => t.taskNumber === num);
            if (t && (t.status === '进行中' || t.status === '正在排队')) {
                tlRowAction(null, 'pause', num);
            }
        });
    } else if (action === 'resume') {
        // 批量开始：第 1 个已暂停任务激活，其余排队（利用现有 resume 逻辑的顺序特性）
        checked.forEach(num => {
            const t = allTasks.find(t => t.taskNumber === num);
            if (t && t.status === '已暂停') {
                tlRowAction(null, 'resume', num);
            }
        });
    } else {
        checked.forEach(num => tlRowAction(null, action, num));
    }
}

function tlRowAction(event, action, taskNumber) {
    if (event) event.stopPropagation();
    const t = allTasks.find(t => t.taskNumber === taskNumber);
    if (!t) return;

    if (action === 'pause') {
        // 通知后端跳过式暂停
        fetch('/api/pause', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ batch_id: taskNumber }) });
        // 暂停：若是活跃批次则停止轮询
        if (activeGenerationBatch && activeGenerationBatch.taskNumber === taskNumber) {
            if (pollingInterval) clearInterval(pollingInterval);
            pollingInterval = null;
            activeGenerationBatch = null;
            // 自动激活队列下一个
            if (pendingBatchQueue.length > 0) {
                const nextBatch = pendingBatchQueue.shift();
                activeGenerationBatch = nextBatch;
                currentGeneratingTaskId = 1;
                const nextTask = allTasks.find(t => t.taskNumber === nextBatch.taskNumber);
                if (nextTask) nextTask.status = '进行中';
                if (currentDetailTaskNumber === nextBatch.taskNumber) openTaskDetail(nextBatch.taskNumber);
                startPolling();
            }
        } else {
            // 在队列中，直接移除
            pendingBatchQueue = pendingBatchQueue.filter(b => b.taskNumber !== taskNumber);
        }
        t.status = '已暂停';
        saveTaskRecord(t);
        xyPausedAll = (xyCurrentDetailBatchNum === taskNumber) ? true : xyPausedAll;
        // 若当前在该任务进度页，同步更新UI（无论是从总任务页还是进度页触发）
        const pauseBtn = document.getElementById('btnPauseTask');
        if (pauseBtn) pauseBtn.classList.add('hidden');
        const xyPauseBtn2 = document.getElementById('btnXyPauseTask');
        if (xyPauseBtn2) xyPauseBtn2.classList.add('hidden');
        // JC 未完成的图片槽显示"暂停生成"
        document.querySelectorAll(`[id^="res-img-b${taskNumber}-task-"]`).forEach(slot => {
            const loader = slot.querySelector('.img-loader');
            if (loader && loader.style.display !== 'none') {
                const icon = loader.querySelector('i');
                if (icon) icon.remove();
                const span = loader.querySelector('span');
                if (span) span.innerText = '暂停生成';
                loader.style.opacity = '1';
                loader.style.display = '';
            }
        });
        // XY 未完成的图片槽显示"暂停生成"
        document.querySelectorAll(`[id^="xy-res-img-b${taskNumber}-task-"]`).forEach(slot => {
            const loader = slot.querySelector('.xy-img-loader');
            if (loader && loader.style.display !== 'none') {
                const icon = loader.querySelector('i');
                if (icon) icon.remove();
                const span = loader.querySelector('span');
                if (span) { span.innerText = '暂停生成'; span.className = 'text-xs text-gray-400'; }
                loader.style.opacity = '1';
                loader.style.display = '';
            }
        });

    } else if (action === 'resume') {
        // 通知后端恢复入队（发送完整任务列表重新生成）
        fetch('/api/resume', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ batch_id: taskNumber, tasks: t.tasks }) });
        // 开始：判断当前是否有进行中任务
        const hasActiveTask = activeGenerationBatch !== null;
        if (hasActiveTask) {
            // 有进行中任务，加入排队
            t.status = '正在排队';
            pendingBatchQueue.push({ taskNumber: t.taskNumber, tasks: t.tasks });
        } else {
            // 无进行中任务，直接激活
            t.status = '进行中';
            activeGenerationBatch = { taskNumber: t.taskNumber, tasks: t.tasks };
            currentGeneratingTaskId = 1;
            if (currentDetailTaskNumber === taskNumber) openTaskDetail(taskNumber);
            startPolling();
        }

    } else if (action === 'end') {
        t.status = '已完成';

    } else if (action === 'copy') {
        if (t.category === '百变小猿') {
            // ── 百变小猿：跳转到XY页面并填充需求 ──
            xyReqCounter = 0;
            document.getElementById('xy-req-container').innerHTML = '';
            t.tasks.forEach(task => {
                xyCreateRow(task.user_prompt || task.prompt || '', task.ref_image_urls || []);
            });
            const firstTask = t.tasks[0];
            if (firstTask) {
                if (firstTask.style_name) {
                    document.querySelectorAll('#xy-style-cards .xy-style-card').forEach(card => {
                        const label = card.querySelector('div:last-child')?.textContent?.trim();
                        if (label === firstTask.style_name) xySelectStyle(firstTask.style_name, card);
                    });
                }
                if (firstTask.generate_count) {
                    const btn = document.querySelector(`#xy-count-btns [data-count="${firstTask.generate_count}"]`);
                    if (btn) xySelectCount(firstTask.generate_count, btn);
                }
            }
            showView('view-xiaoyuan');
            return;
        }
        // ── 教材插画：原有逻辑，跳转到JC页面 ──
        saveToDraft();
        pendingSetupTimeouts.forEach(id => clearTimeout(id));
        pendingSetupTimeouts = [];
        document.getElementById('taskContainer').innerHTML = '';
        taskCounter = 0;
        t.tasks.forEach((task, tIdx) => {
            createTaskRow(task.user_prompt || task.prompt, task.ref_image_urls || []);
            const _tc = setTimeout(() => {
                pendingSetupTimeouts = pendingSetupTimeouts.filter(id => id !== _tc);
                const rows = document.querySelectorAll('.task-row');
                const row = rows[tIdx];
                if (!row) return;
                if (task.edit_image_url) row.querySelector('.edit-image-preview').innerHTML = createPreviewThumb(task.edit_image_url, 'edit');
                if (task.character_user_image_urls && task.character_user_image_urls.length) {
                    const charUserPreview = row.querySelector('.character-user-images-preview');
                    if (charUserPreview) charUserPreview.innerHTML = task.character_user_image_urls.map(imgUrl => createPreviewThumb(imgUrl, 'character')).join('');
                }
                if (task.style_user_image_urls && task.style_user_image_urls.length) {
                    const styleUserPreview = row.querySelector('.style-user-images-preview');
                    if (styleUserPreview) styleUserPreview.innerHTML = task.style_user_image_urls.map(imgUrl => createPreviewThumb(imgUrl, 'style')).join('');
                }
                if (task.character_ip_names && task.character_ip_names.length) {
                    row.dataset.characterIps = JSON.stringify(task.character_ip_names);
                    const charTags = row.querySelector('.character-ip-tags');
                    if (charTags) charTags.innerHTML = task.character_ip_names.map(ip => createIpTagThumb(ip, 'character')).join('');
                }
                if (task.style_ip_names && task.style_ip_names.length) {
                    row.dataset.styleIps = JSON.stringify(task.style_ip_names);
                    const styleTags = row.querySelector('.style-ip-tags');
                    if (styleTags) styleTags.innerHTML = task.style_ip_names.map(s => createIpTagThumb(s, 'style')).join('');
                    const styleText = row.querySelector('.style-text');
                    if (styleText) styleText.value = task.style_ip_names.join('、');
                }
            }, 100);
            pendingSetupTimeouts.push(_tc);
        });
        showView('view-input');
        checkGenerateButton();
        return;
    }
    renderTaskList();
}

document.addEventListener('click', function(e) {
    if (!e.target.closest('.tl-dropdown-menu') && !e.target.closest('[onclick*="toggleTlDropdown"]')) {
        closeTlDropdowns();
    }
});
let _deleteTargetNum = null;
let _deleteTargetNums = [];

function showDeleteConfirm(taskNumber) {
    _deleteTargetNum = taskNumber;
    _deleteTargetNums = [];
    document.getElementById('deleteConfirmModal').classList.remove('hidden');
}

function tlBatchDelete() {
    const checked = Array.from(document.querySelectorAll('.tl-row-check:checked')).map(c => Number(c.value));
    if (!checked.length) return;
    _deleteTargetNums = checked;
    _deleteTargetNum = null;
    document.getElementById('deleteConfirmModal').classList.remove('hidden');
}

function closeDeleteConfirm() {
    document.getElementById('deleteConfirmModal').classList.add('hidden');
    _deleteTargetNum = null;
    _deleteTargetNums = [];
}

function _deleteSingleTask(taskNumber) {
    // 中止生成流程
    if (activeGenerationBatch && activeGenerationBatch.taskNumber === taskNumber) {
        if (pollingInterval) clearInterval(pollingInterval);
        pollingInterval = null;
        activeGenerationBatch = null;
        if (pendingBatchQueue.length > 0) {
            const nextBatch = pendingBatchQueue.shift();
            activeGenerationBatch = nextBatch;
            currentGeneratingTaskId = 1;
            const nextTask = allTasks.find(t => t.taskNumber === nextBatch.taskNumber);
            if (nextTask) nextTask.status = '进行中';
            startPolling();
        }
    } else {
        pendingBatchQueue = pendingBatchQueue.filter(b => b.taskNumber !== taskNumber);
    }
    // 从列表中移除并同步删除服务端记录
    deleteTaskRecord(taskNumber);
    allTasks = allTasks.filter(t => t.taskNumber !== taskNumber);
    // 若当前在该任务进度页，退回总任务页
    if (currentDetailTaskNumber === taskNumber) {
        showView('view-task-list');
        isOnTaskOrProgressView = true;
        currentDetailTaskNumber = null;
    }
}

function executeDeleteTask() {
    const nums = _deleteTargetNums.length > 0
        ? [..._deleteTargetNums]
        : (_deleteTargetNum !== null ? [_deleteTargetNum] : []);
    closeDeleteConfirm();
    if (!nums.length) return;

    nums.forEach(n => _deleteSingleTask(n));

    // 调整 currentTaskNumber
    currentTaskNumber = allTasks.length > 0
        ? Math.max(...allTasks.map(t => t.taskNumber))
        : 0;

    renderTaskList();
    renderInProgressCards();
}

// ===== 总任务列表 END =====

// 菜单选项：选择人设IP后，在界面显示图片标签卡片，图片和提示词仅在生成时后台携带
function updateCharacterSelection() {
    if (!currentCharacterTaskId) return;
    const row = document.querySelector(`[data-id="${currentCharacterTaskId}"]`);
    if (!row) return;
    const checkboxes = document.querySelectorAll('#characterMenu input[type="checkbox"]:checked');
    const selectedIps = Array.from(checkboxes).map(cb => cb.value);

    row.dataset.characterIps = JSON.stringify(selectedIps);

    const tagsContainer = row.querySelector('.character-ip-tags');
    if (tagsContainer) tagsContainer.innerHTML = selectedIps.map(ip => createIpTagThumb(ip, 'character')).join('');
}

// 选择风格IP（来自菜单）：显示图片标签卡片
function updateStyleSelection(rowId) {
    const row = document.querySelector(`[data-id="${rowId}"]`);
    if (!row) return;
    const checkboxes = document.querySelectorAll('#styleMenu input[type="radio"]:checked');
    const selectedStyles = Array.from(checkboxes).map(cb => cb.value);
    row.dataset.styleIps = JSON.stringify(selectedStyles);

    const tagsContainer = row.querySelector('.style-ip-tags');
    if (tagsContainer) tagsContainer.innerHTML = selectedStyles.map(s => createIpTagThumb(s, 'style')).join('');
    // 同步到隐藏style-text
    const styleText = row.querySelector('.style-text');
    if (styleText) styleText.value = selectedStyles.join('、');
}

// 把第一个需求卡片的人设选择复制到所有其他需求
function copyCharacterToAll(sourceRowId) {
    const sourceRow = document.querySelector(`[data-id="${sourceRowId}"]`);
    if (!sourceRow) return;
    const ipsJson = sourceRow.dataset.characterIps || '[]';
    let selectedIps = [];
    try { selectedIps = JSON.parse(ipsJson); } catch(e) {}
    // 获取用户上传的人设图片HTML
    const srcUserImgs = sourceRow.querySelector('.character-user-images-preview');
    const userImgsHtml = srcUserImgs ? srcUserImgs.innerHTML : '';
    document.querySelectorAll('.task-row').forEach(row => {
        if (row.dataset.id === sourceRowId) return;
        // 复制IP标签（图片卡片形式）
        row.dataset.characterIps = ipsJson;
        const tagsContainer = row.querySelector('.character-ip-tags');
        if (tagsContainer) tagsContainer.innerHTML = selectedIps.map(ip => createIpTagThumb(ip, 'character')).join('');
        // 复制用户上传的图片缩略图
        const destUserImgs = row.querySelector('.character-user-images-preview');
        if (destUserImgs) destUserImgs.innerHTML = userImgsHtml;
    });
    showToast('人设参考已复制到所有需求');
}

// 把第一个需求卡片的风格选择复制到所有其他需求
function copyStyleToAll(sourceRowId) {
    const sourceRow = document.querySelector(`[data-id="${sourceRowId}"]`);
    if (!sourceRow) return;
    const stylesJson = sourceRow.dataset.styleIps || '[]';
    let selectedStyles = [];
    try { selectedStyles = JSON.parse(stylesJson); } catch(e) {}
    // 获取用户上传的风格图片HTML
    const srcUserImgs = sourceRow.querySelector('.style-user-images-preview');
    const userImgsHtml = srcUserImgs ? srcUserImgs.innerHTML : '';
    document.querySelectorAll('.task-row').forEach(row => {
        if (row.dataset.id === sourceRowId) return;
        // 复制IP标签（图片卡片形式）
        row.dataset.styleIps = stylesJson;
        const tagsContainer = row.querySelector('.style-ip-tags');
        if (tagsContainer) tagsContainer.innerHTML = selectedStyles.map(s => createIpTagThumb(s, 'style')).join('');
        // 复制用户上传的图片缩略图
        const destUserImgs = row.querySelector('.style-user-images-preview');
        if (destUserImgs) destUserImgs.innerHTML = userImgsHtml;
        const styleText = row.querySelector('.style-text');
        if (styleText) styleText.value = selectedStyles.join('、');
    });
    showToast('风格参考已复制到所有需求');
}

// 清除所有需求卡片的人设参考内容（标签 + 用户上传图片）
function deleteCharacterAll() {
    document.querySelectorAll('.task-row').forEach(row => {
        row.dataset.characterIps = '[]';
        const tagsContainer = row.querySelector('.character-ip-tags');
        if (tagsContainer) tagsContainer.innerHTML = '';
        const userImgs = row.querySelector('.character-user-images-preview');
        if (userImgs) userImgs.innerHTML = '';
    });
    showToast('所有需求的人设参考已清除');
}

// 清除所有需求卡片的风格参考内容（标签 + 用户上传图片）
function deleteStyleAll() {
    document.querySelectorAll('.task-row').forEach(row => {
        row.dataset.styleIps = '[]';
        const tagsContainer = row.querySelector('.style-ip-tags');
        if (tagsContainer) tagsContainer.innerHTML = '';
        const userImgs = row.querySelector('.style-user-images-preview');
        if (userImgs) userImgs.innerHTML = '';
        const styleText = row.querySelector('.style-text');
        if (styleText) styleText.value = '';
    });
    showToast('所有需求的风格参考已清除');
}

// 从row上获取选中的人设IPs及其设置信息（用于生成时后台携带）
function getCharacterSettingsForRow(row) {
    let selectedIps = [];
    try { selectedIps = JSON.parse(row.dataset.characterIps || '[]'); } catch(e) {}
    const result = { images: [], prompt: '' };
    const prompts = [];
    selectedIps.forEach(ip => {
        const item = getSettingsItem('教材插画', '人设参考', ip);
        if (item) {
            if (item.images) result.images.push(...item.images.filter(u => u));
            if (item.prompt) prompts.push(item.prompt);
        }
    });
    result.prompt = prompts.join('\n');
    return result;
}

// 从row上获取选中的风格IPs及其设置信息（用于生成时后台携带）
function getStyleSettingsForRow(row) {
    let selectedStyles = [];
    try { selectedStyles = JSON.parse(row.dataset.styleIps || '[]'); } catch(e) {}
    const result = { images: [], styleText: '' };
    selectedStyles.forEach(style => {
        const item = getSettingsItem('教材插画', '风格参考', style);
        if (item && item.images) result.images.push(...item.images.filter(u => u));
    });
    result.styleText = selectedStyles.join('、');
    return result;
}

// ===== 百变小猿 =====
let xyReqCounter = 0;
let xySelectedCount = 2;
let xySelectedStyle = '';
const XY_DRAFT_KEY = 'xyTaskDrafts';
let xyCurrentDetailBatchNum = null;
let xyPausedAll = false;

function xyInit() {
    xyReqCounter = 0;
    document.getElementById('xy-req-container').innerHTML = '';
    xyAddRow();
    xyRenderDrafts();
    // 关闭草稿箱面板（切换视图时重置）
    document.getElementById('xy-draft-panel').classList.add('hidden');
}

// 新建任务：清空所有配置恢复默认
function xyNewTask() {
    // 有内容则先自动存入草稿箱，并打开面板让用户看到
    const hasContent = Array.from(document.querySelectorAll('.xy-req-row')).some(row => {
        const promptEl = row.querySelector('.xy-prompt');
        const hasImg = row.querySelector('.xy-ref-preview .preview-thumb') !== null;
        return (promptEl && promptEl.value.trim()) || hasImg;
    });
    if (hasContent) {
        xySaveToDraft();
        xyRenderDrafts();
        const panel = document.getElementById('xy-draft-panel');
        if (panel) panel.classList.remove('hidden');
    }

    showView('view-xiaoyuan');
    xyReqCounter = 0;
    document.getElementById('xy-req-container').innerHTML = '';
    xyAddRow();
    xySelectedCount = 2;
    document.querySelectorAll('#xy-count-btns .xy-count-btn').forEach(b => {
        const isTwo = b.dataset.count === '2';
        b.classList.toggle('border-yellow-400', isTwo);
        b.classList.toggle('text-yellow-600', isTwo);
        b.classList.toggle('font-bold', isTwo);
        b.classList.toggle('bg-yellow-50', isTwo);
        b.classList.toggle('border-gray-200', !isTwo);
        b.classList.toggle('text-gray-600', !isTwo);
    });
    xySelectedStyle = '';
    document.querySelectorAll('#xy-style-cards .xy-style-card').forEach(c => {
        c.classList.remove('border-yellow-400', 'shadow-md');
        c.classList.add('border-transparent');
    });
}

function xyToggleDraftPanel(event) {
    event.stopPropagation();
    const panel = document.getElementById('xy-draft-panel');
    const isHidden = panel.classList.contains('hidden');
    if (isHidden) {
        xyRenderDrafts();
        panel.classList.remove('hidden');
    } else {
        panel.classList.add('hidden');
    }
}

function xyCloseDraftPanel() {
    const panel = document.getElementById('xy-draft-panel');
    if (panel) panel.classList.add('hidden');
}

document.addEventListener('click', function(e) {
    const wrap = document.getElementById('jc-draft-menu-wrap');
    if (wrap && !wrap.contains(e.target)) {
        closeDraftMenu();
    }
});

document.addEventListener('click', function(e) {
    const wrap = document.getElementById('xy-draft-panel-wrap');
    if (wrap && !wrap.contains(e.target)) {
        xyCloseDraftPanel();
    }
});

// ─── xyCreateRow: 创建一条新需求行（含 AI 解析按钮）─────────────────────
function xyCreateRow(promptText, refImages) {
    xyReqCounter++;
    const container = document.getElementById('xy-req-container');
    const id = xyReqCounter;
    const rowNum = container.querySelectorAll('.xy-req-row').length + 1;
    const hasText = !!(promptText && promptText.trim());
    const previewHtml = (refImages || []).map(src => createPreviewThumb(src, 'ref')).join('');
    const html = `
        <div class="xy-req-row flex items-start gap-4" data-xy-req-id="${id}">
            <div class="w-14 shrink-0 pt-2.5 text-sm font-medium text-gray-700 xy-req-number">需求${rowNum}</div>
            <div class="flex-1">
                <div class="relative">
                    <textarea class="xy-prompt w-full bg-gray-50 border border-gray-200 rounded-lg p-3 text-sm h-20 resize-none focus:outline-none focus:border-blue-400 focus:bg-white transition" placeholder="小猿穿红色消防服，手持灭火器……" oninput="onXyPromptInput(this, ${id})">${promptText || ''}</textarea>
                    <button class="ai-parse-btn ${hasText ? 'flex' : 'hidden'} absolute bottom-2 right-2 text-[11px] px-2 py-0.5 rounded-full bg-purple-500 hover:bg-purple-600 text-white transition shadow items-center gap-1" onclick="triggerXyAiParse(${id}, this)" onmouseenter="aiParseButtonEnter(${id}, 'xy', this)" onmouseleave="aiParseButtonLeave()" title="AI 润色需求文字">
                        <i class="fa-solid fa-wand-magic-sparkles text-[10px]"></i> AI 润色
                    </button>
                    <div class="ai-inline-panel hidden mt-2 p-3 rounded-lg border border-purple-100 bg-purple-50/60">
                        <div class="ai-inline-loading hidden items-center gap-2 text-xs text-purple-600">
                            <i class="fa-solid fa-spinner fa-spin"></i><span>AI 正在润色...</span>
                        </div>
                        <div class="ai-inline-text text-sm text-gray-700 whitespace-pre-wrap"></div>
                        <button class="ai-inline-adopt-btn hidden mt-2 text-xs px-2 py-1 rounded bg-purple-500 hover:bg-purple-600 text-white" onclick="adoptInlineAiResult(this, 'xy')">采用</button>
                    </div>
                </div>
            </div>
            <div class="w-[200px] shrink-0">
                <div class="border border-gray-200 rounded-lg p-3 bg-gray-50 min-h-[80px]" data-drop-zone="xy-ref">
                    <div class="flex gap-2 mb-2">
                        <button onclick="xyUploadImage(event, ${id}, 'ref')" class="px-3 py-1 bg-white border border-gray-200 hover:bg-gray-100 text-gray-600 text-xs rounded transition">上传</button>
                        <button onclick="openGalleryPicker(${id}, 'xy-ref')" class="px-3 py-1 bg-white border border-gray-200 hover:bg-gray-100 text-gray-600 text-xs rounded transition">图库</button>
                    </div>
                    <div class="xy-ref-preview flex gap-2 flex-wrap">${previewHtml}</div>
                </div>
            </div>
            <button onclick="xyDeleteRow(${id})" class="shrink-0 mt-2 text-gray-300 hover:text-red-500 transition text-xl leading-none px-1">×</button>
        </div>
    `;
    container.insertAdjacentHTML('beforeend', html);
    // 有需求行时显示顶部复制/删除按钮行
    const btnRow = document.getElementById('xy-row1-btn-row');
    if (btnRow) { btnRow.classList.remove('hidden'); btnRow.classList.add('flex'); }
    checkXyBatchAiBtn();
}

function xyAddRow() { xyCreateRow('', []); }
function xyAddRequirement() { xyAddRow(); }   // backward-compat alias

// ─── xyDeleteRow ─────────────────────────────────────────────────────────
function xyDeleteRow(id) {
    const rows = document.querySelectorAll('.xy-req-row');
    if (rows.length === 1) {
        const row = document.querySelector(`[data-xy-req-id="${id}"]`);
        if (row) {
            row.querySelector('.xy-prompt').value = '';
            row.querySelector('.xy-ref-preview').innerHTML = '';
            const parseBtn = row.querySelector('.ai-parse-btn');
            if (parseBtn) { parseBtn.classList.add('hidden'); parseBtn.classList.remove('flex'); }
        }
        checkXyBatchAiBtn();
        return;
    }
    const row = document.querySelector(`[data-xy-req-id="${id}"]`);
    if (row) row.remove();
    xyRenumberRequirements();
    checkXyBatchAiBtn();
}
function xyDeleteRequirement(id) { xyDeleteRow(id); }  // backward-compat alias

// ─── xyCopyRefToAll: 将需求1的参考图复制到所有其他需求行 ──────────────────
function xyCopyRefToAll() {
    const rows = document.querySelectorAll('.xy-req-row');
    if (rows.length < 2) return;
    const firstPreview = rows[0].querySelector('.xy-ref-preview');
    if (!firstPreview) return;
    const srcHtml = firstPreview.innerHTML;
    for (let i = 1; i < rows.length; i++) {
        const preview = rows[i].querySelector('.xy-ref-preview');
        if (preview) preview.innerHTML = srcHtml;
    }
}

// ─── xyDeleteRefAll: 清空所有需求行的参考图 ──────────────────────────────
function xyDeleteRefAll() {
    document.querySelectorAll('.xy-req-row .xy-ref-preview').forEach(p => {
        p.innerHTML = '';
    });
}

function xyRenumberRequirements() {
    document.querySelectorAll('.xy-req-row').forEach((row, idx) => {
        const numEl = row.querySelector('.xy-req-number');
        if (numEl) numEl.textContent = '需求' + (idx + 1);
    });
}

// ─── AI 解析（百变小猿专属）────────────────────────────────────────────
function onXyPromptInput(textarea, rowId) {
    const btn = textarea.parentElement.querySelector('.ai-parse-btn');
    if (btn) {
        const hasText = !!textarea.value.trim();
        btn.classList.toggle('hidden', !hasText);
        btn.classList.toggle('flex', hasText);
    }
    checkXyBatchAiBtn();
}

// 「一键 AI 解析」按钮显隐：≥2 个文本框有内容时显示
function checkXyBatchAiBtn() {
    const count = Array.from(document.querySelectorAll('.xy-req-row .xy-prompt'))
        .filter(ta => ta.value.trim()).length;
    const btn = document.getElementById('xy-batch-ai-polish-btn');
    if (!btn) return;
    if (count >= 2) {
        btn.classList.remove('hidden');
        btn.classList.add('flex');
    } else {
        btn.classList.add('hidden');
        btn.classList.remove('flex');
    }
}

// 批量 AI 润色（百变小猿）：展开所有行内联面板，并行请求
async function batchXyAiPolish(batchBtn) {
    const rows = Array.from(document.querySelectorAll('.xy-req-row:not([data-xy-req-id="modal"])'))
        .filter(row => row.querySelector('.xy-prompt')?.value.trim());
    if (rows.length === 0) return;
    if (batchBtn) {
        batchBtn.disabled = true;
        batchBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin text-[10px]"></i> 润色中';
    }
    // 关闭共享浮框，进入批量展开模式
    closeAiPopup();
    _aiBatchMode = true;
    // 展开所有内联面板（loading 状态）
    rows.forEach(row => {
        const panel = row.querySelector('.ai-inline-panel');
        if (!panel) return;
        panel.querySelector('.ai-inline-text').textContent = '';
        const loading = panel.querySelector('.ai-inline-loading');
        loading.classList.remove('hidden');
        loading.classList.add('flex');
        panel.querySelector('.ai-inline-adopt-btn').classList.add('hidden');
        panel.classList.remove('hidden');
    });
    await Promise.all(rows.map(row => {
        const rowId = parseInt(row.dataset.xyReqId);
        const btn = row.querySelector('.ai-parse-btn');
        return _silentXyAiPolish(rowId, btn);
    }));
    if (batchBtn) {
        batchBtn.disabled = false;
        batchBtn.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles text-[10px]"></i> 批量润色';
    }
}

// 单行静默 AI 润色（批量模式下更新内联面板，单行模式下仅缓存结果）
async function _silentXyAiPolish(rowId, btn) {
    const row = document.querySelector(`[data-xy-req-id="${rowId}"]`);
    if (!row) return;
    const prompt = row.querySelector('.xy-prompt').value.trim();
    if (!prompt) return;
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin text-[10px]"></i> 润色中';
    }
    try {
        const resp = await fetch('/api/ai-parse', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: prompt, mode: 'xy_polish' })
        });
        const data = await resp.json();
        if (data.success) {
            _aiPopupLastResult['xy_' + rowId] = data.result;
            if (_aiBatchMode) {
                const panel = row.querySelector('.ai-inline-panel');
                if (panel) {
                    const loading = panel.querySelector('.ai-inline-loading');
                    loading.classList.add('hidden');
                    loading.classList.remove('flex');
                    panel.querySelector('.ai-inline-text').textContent = data.result;
                    panel.querySelector('.ai-inline-adopt-btn').classList.remove('hidden');
                }
            }
        } else if (_aiBatchMode) {
            const panel = row.querySelector('.ai-inline-panel');
            if (panel) {
                const loading = panel.querySelector('.ai-inline-loading');
                loading.classList.add('hidden');
                loading.classList.remove('flex');
                panel.classList.add('hidden');
            }
        }
    } catch (e) {
        console.error('[batchXy] polish error for', rowId, e);
        if (_aiBatchMode) {
            const panel = row.querySelector('.ai-inline-panel');
            if (panel) {
                panel.querySelector('.ai-inline-loading').classList.add('hidden');
                panel.classList.add('hidden');
            }
        }
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles text-[10px]"></i> AI 润色';
        }
    }
}

async function triggerXyAiParse(rowId, btn) {
    const row = document.querySelector(`[data-xy-req-id="${rowId}"]`);
    if (!row) return;
    const prompt = row.querySelector('.xy-prompt').value.trim();
    if (!prompt) return;
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin text-[10px]"></i> 润色中';
    _positionAiPopup(btn);
    _applyAiPopupTheme('xy');
    document.getElementById('aiParsePopupText').textContent = '';
    document.getElementById('aiParseLoading').classList.remove('hidden');
    document.getElementById('aiParseAdoptBtn').classList.add('hidden');
    const popup = document.getElementById('aiParsePopup');
    popup.dataset.rowId = String(rowId);
    popup.dataset.source = 'xy';
    document.getElementById('ai-parse-popup-title').textContent = 'AI 润色结果';
    popup.classList.remove('hidden');
    _aiPopupPinned = true;
    try {
        const resp = await fetch('/api/ai-parse', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: prompt, mode: 'xy_polish' })
        });
        const data = await resp.json();
        if (data.success) {
            document.getElementById('aiParseLoading').classList.add('hidden');
            document.getElementById('aiParsePopupText').textContent = data.result;
            document.getElementById('aiParseAdoptBtn').classList.remove('hidden');
            _aiPopupLastResult['xy_' + rowId] = data.result;
        } else {
            closeAiPopup();
            alert('AI 润色失败：' + (data.error || '未知错误'));
        }
    } catch (e) {
        closeAiPopup();
        alert('请求失败：' + e.message);
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles text-[10px]"></i> AI 润色';
    }
}

function xySelectCount(n, btn) {
    xySelectedCount = n;
    document.querySelectorAll('#xy-count-btns .xy-count-btn').forEach(b => {
        b.classList.remove('border-blue-500', 'text-blue-600', 'font-bold', 'bg-blue-50');
        b.classList.add('border-gray-200', 'text-gray-600');
    });
    btn.classList.remove('border-gray-200', 'text-gray-600');
    btn.classList.add('border-blue-500', 'text-blue-600', 'font-bold', 'bg-blue-50');
}

function xySelectStyle(name, el) {
    xySelectedStyle = name;
    document.querySelectorAll('#xy-style-cards .xy-style-card').forEach(card => {
        card.classList.remove('border-blue-500', 'shadow-md');
        card.classList.add('border-transparent');
    });
    el.classList.remove('border-transparent');
    el.classList.add('border-blue-500', 'shadow-md');
}

function xyUploadImage(event, reqId, type) {
    event.preventDefault();
    const uploader = document.getElementById('globalImageUploadInput');
    uploader.dataset.uploadRowId = 'xy-' + reqId;
    uploader.dataset.uploadType = type === 'edit' ? 'xy-edit' : 'xy-ref';
    uploader.removeAttribute('multiple');
    uploader.value = '';
    uploader.click();
}

// 百变小猿风格名 → 设置页 IP 名
const XY_STYLE_IP_MAP = { '线图': '线图', '绘本': '绘本', '扁平': '扁平', '厚涂': '厚涂', '3D': '3D' };

function getXyStyleSettings() {
    const ipName = XY_STYLE_IP_MAP[xySelectedStyle] || '';
    if (!ipName) return { images: [], prompt: '' };
    const item = getSettingsItem('百变小猿', '风格参考', ipName);
    return item || { images: [], prompt: '' };
}

async function xyStartGeneration() {
    if (!xySelectedStyle) { alert('请选择一种风格'); return; }

    const rows = document.querySelectorAll('.xy-req-row');
    const tasks = [];
    let taskIdx = 0;
    const styleSettings = getXyStyleSettings();

    rows.forEach(row => {
        const promptEl = row.querySelector('.xy-prompt');
        const prompt = promptEl ? promptEl.value.trim() : '';
        if (!prompt) return;
        const imgs = Array.from(row.querySelectorAll('.xy-ref-preview .preview-thumb img')).map(img => img.src);
        const finalPrompt = styleSettings.prompt ? `${styleSettings.prompt}\n${prompt}` : prompt;
        const hasSizeKw = /\d+\s*[:x×\/]\s*\d+|尺寸|宽高|比例|横版|竖版|aspect|ratio|\d+px/i.test(prompt);
        taskIdx++;
        tasks.push({
            task_id: taskIdx,
            prompt: hasSizeKw ? finalPrompt : finalPrompt + '，画面比例为1:1',
            user_prompt: prompt,
            ref_image_urls: imgs,
            character_image_urls: [],
            character_user_image_urls: [],
            style_image_urls: styleSettings.images.slice(0, 10),
            style_user_image_urls: [],
            style_text: xySelectedStyle,
            edit_image_url: null,
            style_name: xySelectedStyle,
            generate_count: xySelectedCount,
            character_ip_names: [],
            style_ip_names: [xySelectedStyle]
        });
    });

    if (tasks.length === 0) { alert('请至少填写一条文字描述需求'); return; }

    xySaveToDraft();

    const thisTaskNumber = await reserveNextTaskNumber();
    const isFirstBatch = (activeGenerationBatch === null && pendingBatchQueue.length === 0);

    fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tasks, batch_id: thisTaskNumber, category: '百变小猿' })
    })
    .then(async response => {
        const responseText = await response.text();
        if (!response.ok) {
            console.error('百变小猿生成接口返回错误:', response.status, responseText);
            alert('生成请求失败，请检查后端接口或网络。');
            return;
        }
        console.log('百变小猿生成接口返回:', responseText);
        xyAddTaskToList(thisTaskNumber, tasks, isFirstBatch ? '进行中' : '正在排队');
        saveTaskRecord(allTasks.find(t => t.taskNumber === thisTaskNumber));
        // 重置需求区
        xyReqCounter = 0;
        document.getElementById('xy-req-container').innerHTML = '';
        xyAddRow();
        if (isFirstBatch) {
            activeGenerationBatch = { taskNumber: thisTaskNumber, tasks };
            currentGeneratingTaskId = 1;
            startPolling();
        } else {
            pendingBatchQueue.push({ taskNumber: thisTaskNumber, tasks });
        }
        renderInProgressCards();
    })
    .catch(error => {
        console.error('百变小猿生成请求异常:', error);
        alert('生成请求异常，请查看控制台日志。');
    });
}

function xyAddTaskToList(taskNumber, tasks, initialStatus) {
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const createdAt = `${pad(now.getMonth()+1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const allRefs = [];
    tasks.forEach(t => { (t.ref_image_urls || []).forEach(url => { if (url) allRefs.push(url); }); });
    const styleName = tasks.length > 0 ? (tasks[0].style_name || '') : '';
    const styleIconUrl = XY_STYLE_ICONS[styleName] || '';
    let previewImgs;
    if (allRefs.length >= 2) previewImgs = allRefs.slice(0, 2);
    else if (allRefs.length === 1) previewImgs = styleIconUrl ? [allRefs[0], styleIconUrl] : [allRefs[0]];
    else previewImgs = styleIconUrl ? [styleIconUrl, styleIconUrl] : [];
    allTasks.push({
        taskNumber, tasks,
        status: initialStatus || '进行中',
        category: '百变小猿',
        createdAt, createdAtMs: now.getTime(),
        previewImgs, progressPct: 0, resultSnapshots: []
    });
    renderTaskList();
}

function xySaveToDraft() {
    const rows = document.querySelectorAll('.xy-req-row');
    const requirements = [];
    rows.forEach(row => {
        const promptEl = row.querySelector('.xy-prompt');
        const prompt = promptEl ? promptEl.value.trim() : '';
        const imgs = Array.from(row.querySelectorAll('.xy-ref-preview .preview-thumb img')).map(img => img.src);
        if (prompt || imgs.length > 0) requirements.push({ prompt, refImages: imgs });
    });
    if (requirements.length === 0) return;

    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const savedTime = `${pad(now.getMonth()+1)}/${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const thumbImage = requirements[0].refImages[0] || null;
    const draft = {
        id: Date.now(),
        requirements,
        style: xySelectedStyle,
        count: xySelectedCount,
        savedTime,
        thumbImage
    };

    let drafts = JSON.parse(localStorage.getItem(XY_DRAFT_KEY) || '[]');
    drafts.unshift(draft);
    drafts = drafts.slice(0, 20);
    localStorage.setItem(XY_DRAFT_KEY, JSON.stringify(drafts));
    xyRenderDrafts();
}

function xyRenderDrafts() {
    const list = document.getElementById('xy-draft-list');
    if (!list) return;
    const drafts = JSON.parse(localStorage.getItem(XY_DRAFT_KEY) || '[]');
    if (drafts.length === 0) {
        list.innerHTML = '<div class="text-xs text-gray-400 p-2 text-center">暂无草稿</div>';
        return;
    }
    list.innerHTML = drafts.map(draft => {
        const allImgs = (draft.requirements || []).flatMap(r => r.refImages || []).filter(Boolean).slice(0, 3);
        const firstPrompt = (draft.requirements[0]?.prompt || '').substring(0, 20) || '无文字描述';
        const metaLine = [draft.style || '', draft.count ? draft.count + '张' : ''].filter(Boolean).join(' · ');
        const thumbsHtml = allImgs.length > 0
            ? `<div class="flex gap-1 shrink-0">${allImgs.map(img => `<img src="${img}" class="w-10 h-10 rounded object-cover">`).join('')}</div>`
            : '<div class="w-10 h-10 bg-gray-200 rounded shrink-0 flex items-center justify-center text-[9px] text-gray-400">无图</div>';
        return `
            <div class="border-b border-gray-100 hover:bg-gray-50 p-2 text-xs cursor-pointer group relative" onclick="xyLoadDraft(${draft.id})">
                <div class="flex gap-2 mb-1">
                    ${thumbsHtml}
                    <div class="flex-1 min-w-0">
                        <div class="text-gray-700 truncate font-medium">${firstPrompt}</div>
                        <div class="text-gray-400 text-[10px]">${draft.savedTime}${metaLine ? ' · ' + metaLine : ''}</div>
                    </div>
                </div>
                <button onclick="event.stopPropagation(); xyDeleteDraft(${draft.id})" class="absolute top-2 right-2 opacity-0 group-hover:opacity-100 text-gray-400 hover:text-red-500 transition text-sm">
                    <i class="fa-solid fa-trash"></i>
                </button>
            </div>
        `;
    }).join('');
}

function xyLoadDraft(draftId) {
    const drafts = JSON.parse(localStorage.getItem(XY_DRAFT_KEY) || '[]');
    const draft = drafts.find(d => d.id === draftId);
    if (!draft) return;

    const container = document.getElementById('xy-req-container');
    if (!container) return;
    container.innerHTML = '';
    xyReqCounter = 0;

    const reqs = (draft.requirements || []);
    if (reqs.length === 0) {
        xyAddRow();
    } else {
        reqs.forEach(req => { xyCreateRow(req.prompt || '', req.refImages || []); });
    }

    if (draft.count) {
        const btn = document.querySelector(`#xy-count-btns [data-count="${draft.count}"]`);
        if (btn) xySelectCount(draft.count, btn);
    }
    if (draft.style) {
        document.querySelectorAll('#xy-style-cards .xy-style-card').forEach(card => {
            const label = card.querySelector('div:last-child')?.textContent?.trim();
            if (label === draft.style) xySelectStyle(draft.style, card);
        });
    }

    xyCloseDraftPanel();
}

function xyDeleteDraft(draftId) {
    if (!confirm('确定要删除这条草稿吗？删除后无法恢复。')) return;
    let drafts = JSON.parse(localStorage.getItem(XY_DRAFT_KEY) || '[]');
    drafts = drafts.filter(d => d.id !== draftId);
    localStorage.setItem(XY_DRAFT_KEY, JSON.stringify(drafts));
    xyRenderDrafts();
}

// ===== 百变小猿生成结果页 =====

function xyOpenProgressView(taskNumber, tasksArg) {
    xyCurrentDetailBatchNum = taskNumber;
    xyPausedAll = false;
    const entry = allTasks.find(e => e.taskNumber === taskNumber);
    const taskList = tasksArg || (entry && entry.tasks) || [];
    const snapshots = (entry && entry.resultSnapshots) || [];
    const numEl = document.getElementById('xy-task-num-display');
    if (numEl) numEl.innerText = String(taskNumber).padStart(2, '0');
    const _xyCatEl = document.getElementById('xy-task-category-label');
    if (_xyCatEl) _xyCatEl.innerText = (entry && entry.category) || '百变小猿';
    const bar = document.getElementById('xy-prog-bar');
    const text = document.getElementById('xy-prog-text');
    if (bar) { bar.style.width = '0%'; bar.classList.remove('bg-green-500'); bar.classList.add('bg-blue-500'); }
    if (text) { text.innerText = '0%'; text.classList.remove('text-green-500'); text.classList.add('text-blue-500'); }
    xyRenderProgressCards(taskList, snapshots, taskNumber);
    // 根据任务状态决定是否显示暂停按钮
    const xyPauseBtn = document.getElementById('btnXyPauseTask');
    if (xyPauseBtn) {
        const isActiveXy = entry && entry.status === '进行中' && activeGenerationBatch && activeGenerationBatch.taskNumber === taskNumber;
        if (isActiveXy) xyPauseBtn.classList.remove('hidden');
        else xyPauseBtn.classList.add('hidden');
    }
    showView('view-xy-progress');
    isOnTaskOrProgressView = true;
}

function xyRenderProgressCards(tasks, snapshots, batchNum) {
    const container = document.getElementById('xy-prog-container');
    if (!container) return;
    if (!tasks || tasks.length === 0) {
        container.innerHTML = '<div class="bg-white rounded-xl border border-gray-200 p-8 text-center text-gray-400 text-sm">暂无任务</div>';
        return;
    }
    container.innerHTML = '';
    const sorted = [...tasks].sort((a, b) => (a.task_id || 0) - (b.task_id || 0));
    sorted.forEach((task, idx) => {
        const taskId = task.task_id;
        const generateCount = task.generate_count || 2;
        const promptFull = task.user_prompt || task.prompt || '未填写需求描述';
        const refs = task.ref_image_urls || [];
        const editImg = task.edit_image_url || null;
        const styleName = task.style_name || '';
        const snapshot = snapshots ? snapshots.find(r => r.task_id === taskId) : null;
        const isFirst = idx === 0;

        const gridCols = generateCount === 1 ? 'grid-cols-1' : generateCount === 2 ? 'grid-cols-2' : 'grid-cols-4';

        const thumbImages = [];
        if (editImg) thumbImages.push({ src: editImg, label: '改图' });
        refs.slice(0, 3).forEach(u => thumbImages.push({ src: u, label: '参考' }));

        const slotsHtml = Array.from({length: generateCount}, (_, i) => {
            const slotIdx = i + 1;
            const slotId = `xy-res-img-b${batchNum}-task-${taskId}-${slotIdx}`;
            const snapUrl = snapshot && snapshot.result_urls && snapshot.result_urls[i];
            const hasFinal = snapUrl && snapUrl !== 'failed' && snapUrl !== '';
            const isFailed = snapUrl === 'failed' || snapUrl === '';
            const isGenerating = isFirst && !snapshot;
            const statusText = isFailed ? '生成失败' : (isGenerating ? '' : (snapshot ? '生成失败' : '正在排队'));
            return `
            <div class="aspect-[4/3] bg-gray-50 rounded-lg border border-gray-100 flex items-center justify-center relative overflow-hidden group" id="${slotId}">
                <div class="xy-img-loader absolute inset-0 flex flex-col items-center justify-center text-gray-400 bg-gray-50 z-10 transition-opacity" style="${hasFinal ? 'display:none' : ''}">
                    ${isGenerating && !snapshot ? '<img src="/static/loading.gif" style="width:120px;height:50px;" />' : ''}
                    <span class="text-xs">${statusText}</span>
                </div>
                <img src="${hasFinal ? snapUrl : ''}" data-img-src="${hasFinal ? snapUrl : ''}" class="w-full h-full object-contain ${hasFinal ? 'opacity-100' : 'opacity-0'} transition-opacity duration-500 cursor-pointer" onclick="if(this.src)showImagePreview(this.src)">
                ${hasFinal ? `<label class="absolute top-1.5 left-1.5 z-20 cursor-pointer" onclick="event.stopPropagation()"><input type="checkbox" class="img-select-check w-4 h-4 rounded cursor-pointer" style="accent-color:#3b82f6" onchange="onImgCheckChange(this)"></label>` : ''}
                <div class="slot-actions absolute bottom-2 right-2 flex gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity z-20 ${hasFinal ? '' : 'hidden'}">
                    <button onclick="openXyEditSlotModal(event,'${slotId}',${taskId},${batchNum})" class="bg-purple-500/70 hover:bg-purple-600 text-white rounded-full w-7 h-7 flex items-center justify-center text-sm" title="以此图为参考重新生成"><i class="fa-solid fa-pen" style="font-size:11px;"></i></button>
                    <button onclick="xyDownloadSlot(event,'${slotId}')" class="bg-black/70 hover:bg-black text-white rounded-full w-7 h-7 flex items-center justify-center text-sm" title="下载"><i class="fa-solid fa-download"></i></button>
                    <button onclick="xySendSlotToNew(event,'${slotId}',${taskId},${batchNum})" class="bg-blue-500/70 hover:bg-blue-600 text-white rounded-full w-7 h-7 flex items-center justify-center text-sm" title="以改图文件发送至项目页"><i class="fa-solid fa-share"></i></button>
                </div>
            </div>`;
        }).join('');

        const card = `
        <div class="fade-enter bg-white rounded-xl border border-gray-200 shadow-sm p-6 mb-4" id="xy-task-card-${taskId}" data-task-id="${taskId}">
            <div class="flex gap-6">
                <div class="shrink-0 w-40">
                    <div class="flex items-start justify-between mb-2">
                        <div class="text-sm font-bold text-gray-700">需求${taskId}</div>
                        <div class="flex items-center gap-1.5">
                            <button onclick="openXyRegenModal(${batchNum},${taskId},event)" class="text-gray-400 hover:text-green-500 transition" title="重新生成">
                                <i class="fa-solid fa-rotate-right text-xs"></i>
                            </button>
                            <button onclick="xyCopyToNew(${taskId},${batchNum},this)" class="text-gray-400 hover:text-blue-500 transition" title="复制该需求至项目页">
                                <i class="fa-solid fa-copy"></i>
                            </button>
                        </div>
                    </div>
                    <p class="text-xs text-gray-500 mb-3 leading-relaxed">${promptFull}</p>
                    ${styleName ? (() => {
                        const iconPath = XY_STYLE_ICONS[styleName] || '';
                        const imgHtml = iconPath
                            ? `<img src="${iconPath}" alt="${styleName}" class="w-full h-full object-cover" onclick="showImagePreview('${iconPath}')">`
                            : `<div class="w-full h-full bg-gray-100 flex items-center justify-center text-gray-400 text-[9px]">${styleName[0]}</div>`;
                        return `<div class="text-[10px] text-gray-400 mb-1">风格：</div>
                        <div class="preview-thumb ip-tag-thumb relative h-12 w-12 rounded-lg overflow-hidden border border-gray-200 cursor-pointer group mb-2">
                            <div class="ip-name-bar absolute top-0 left-0 right-0 z-10 bg-black/50 overflow-hidden">
                                <span class="ip-name-label block text-[9px] text-white leading-[14px] whitespace-nowrap px-[3px]">${styleName}</span>
                            </div>
                            ${imgHtml}
                        </div>`;
                    })() : ''}
                    ${thumbImages.length > 0 ? `
                        <div class="border border-gray-200 rounded-lg p-2 bg-gray-50 mt-2">
                            <div class="text-[10px] text-gray-400 mb-1.5">参考图</div>
                            <div class="flex gap-1.5 flex-wrap">
                                ${thumbImages.map(t => `
                                    <div class="w-10 h-10 rounded overflow-hidden border border-gray-200 cursor-pointer shrink-0">
                                    <img src="${t.src}" class="w-full h-full object-cover" onclick="showImagePreview('${t.src}')">
                                </div>`).join('')}
                            </div>
                        </div>` : ''}
                </div>
                <div class="flex-1">
                    <div class="grid ${gridCols} gap-4">
                        ${slotsHtml}
                    </div>
                </div>
            </div>
        </div>`;
        container.insertAdjacentHTML('beforeend', card);
    });
}

function xyUpdateProgressUI(completed, total, progress) {
    const bar = document.getElementById('xy-prog-bar');
    const text = document.getElementById('xy-prog-text');
    if (bar) bar.style.width = progress + '%';
    if (text) text.innerText = progress + '% (' + completed + '/' + total + ')';
    const stats = document.getElementById('xy-batch-stats');
    if (stats) stats.innerText = `已完成 ${completed} / ${total} 个需求`;
}

function xyUpdateImagesInView(results, batchNum) {
    results.forEach(result => {
        const taskId = result.task_id;
        const urls = result.result_urls || [];
        const card = document.getElementById(`xy-task-card-${taskId}`);
        urls.forEach((imgUrl, i) => {
            const slotId = `xy-res-img-b${batchNum}-task-${taskId}-${i + 1}`;
            const slot = document.getElementById(slotId);
            if (!slot) return;
            const loader = slot.querySelector('.xy-img-loader');
            const img = slot.querySelector('img');
            if (!imgUrl || imgUrl === 'failed' || imgUrl === '') {
                if (loader) { const s = loader.querySelector('span'); if (s) { s.innerText = '生成失败'; s.className = 'text-xs text-red-400'; } }
            } else {
                if (img) {
                    img.src = imgUrl;
                    img.dataset.imgSrc = imgUrl;
                    img.classList.remove('opacity-0');
                    img.classList.add('opacity-100');
                    img.onclick = () => showImagePreview(imgUrl);
                }
                if (loader) { loader.style.opacity = '0'; setTimeout(() => loader.style.display = 'none', 300); }
                const _actionsDiv = slot.querySelector('.slot-actions');
                if (_actionsDiv) _actionsDiv.classList.remove('hidden');
                _addImgCheckbox(slot);
            }
        });
        if (card) {
            const statusEl = card.querySelector('.xy-task-status');
            const allDone = urls.length > 0 && urls.every(u => u && u !== 'failed');
            const anyFailed = urls.some(u => u === 'failed');
            if (statusEl) {
                if (allDone) { statusEl.innerText = '已完成'; statusEl.className = 'xy-task-status text-[10px] px-2 py-0.5 rounded-full bg-green-50 text-green-600 font-medium'; }
                else if (anyFailed) { statusEl.innerText = '部分失败'; statusEl.className = 'xy-task-status text-[10px] px-2 py-0.5 rounded-full bg-red-50 text-red-500 font-medium'; }
                else { statusEl.innerText = '生成中'; statusEl.className = 'xy-task-status text-[10px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-500 font-medium'; }
            }
        }
    });
}

function xyOnAllComplete(batchNum) {
    const bar = document.getElementById('xy-prog-bar');
    const text = document.getElementById('xy-prog-text');
    if (bar) { bar.style.width = '100%'; bar.classList.remove('bg-blue-500'); bar.classList.add('bg-green-500'); }
    if (text) { text.innerText = '生成完成！'; text.classList.remove('text-blue-500'); text.classList.add('text-green-500'); }
    document.querySelectorAll('.xy-img-loader').forEach(loader => {
        loader.style.opacity = '0';
        setTimeout(() => loader.style.display = 'none', 500);
    });
    // 隐藏暂停按钮
    const btn = document.getElementById('btnXyPauseTask');
    if (btn) btn.classList.add('hidden');
}

function xyPauseCurrent() {
    const batchNum = xyCurrentDetailBatchNum;
    if (!batchNum) return;
    const t = allTasks.find(t => t.taskNumber === batchNum);
    if (!t || (t.status !== '进行中' && t.status !== '正在排队')) return;

    // 通知后端跳过式暂停
    fetch('/api/pause', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ batch_id: batchNum }) });

    // 停止轮询
    if (pollingInterval) { clearInterval(pollingInterval); pollingInterval = null; }

    // 更新状态
    t.status = '已暂停';
    xyPausedAll = true;
    if (activeGenerationBatch && activeGenerationBatch.taskNumber === batchNum) {
        activeGenerationBatch = null;
        // 自动激活等待队列中的下一个
        if (pendingBatchQueue.length > 0) {
            const nextBatch = pendingBatchQueue.shift();
            activeGenerationBatch = nextBatch;
            currentGeneratingTaskId = 1;
            const nextTask = allTasks.find(t => t.taskNumber === nextBatch.taskNumber);
            if (nextTask) nextTask.status = '进行中';
            startPolling();
        }
    } else {
        pendingBatchQueue = pendingBatchQueue.filter(b => b.taskNumber !== batchNum);
    }

    // 所有未完成的图片槽显示"暂停生成"
    document.querySelectorAll(`[id^="xy-res-img-b${batchNum}-task-"]`).forEach(slot => {
        const loader = slot.querySelector('.xy-img-loader');
        if (loader && loader.style.display !== 'none') {
            const icon = loader.querySelector('i');
            if (icon) icon.remove();
            const span = loader.querySelector('span');
            if (span) { span.innerText = '暂停生成'; span.className = 'text-xs text-gray-400'; }
            loader.style.opacity = '1';
            loader.style.display = '';
        }
    });

    // 隐藏暂停按钮
    const btn = document.getElementById('btnXyPauseTask');
    if (btn) btn.classList.add('hidden');

    renderTaskList();
}

function xyStopAll() { xyPauseCurrent(); }
function xyPauseAll() { xyPauseCurrent(); }

function xyPauseTask(taskId, batchNum, btn) {
    const paused = btn.dataset.paused === '1';
    if (paused) {
        btn.dataset.paused = '0';
        btn.innerHTML = '<i class="fa-solid fa-pause w-3 text-center"></i>暂停';
        btn.className = btn.className.replace('text-yellow-500','text-gray-500');
    } else {
        btn.dataset.paused = '1';
        btn.innerHTML = '<i class="fa-solid fa-play w-3 text-center"></i>继续';
        btn.className = btn.className.replace('text-gray-500','text-yellow-500');
    }
}

function xyRetryTask(taskId, batchNum) {
    const t = allTasks.find(t => t.taskNumber === batchNum);
    if (!t) return;
    const task = t.tasks.find(tk => tk.task_id === taskId);
    if (!task) return;
    const generateCount = task.generate_count || 2;
    for (let i = 1; i <= generateCount; i++) {
        const slot = document.getElementById(`xy-res-img-b${batchNum}-task-${taskId}-${i}`);
        if (slot) {
            const loader = slot.querySelector('.xy-img-loader');
            const img = slot.querySelector('img');
            const badge = slot.querySelector('.xy-done-badge');
            if (loader) { loader.style.display = 'flex'; loader.style.opacity = '1'; const s = loader.querySelector('span'); if(s){s.innerText='排队中';s.className='text-xs text-gray-400';} }
            if (img) {
                img.src = '';
                img.dataset.imgSrc = '';
                img.classList.remove('opacity-100');
                img.classList.add('opacity-0');
            }
            if (badge) badge.remove();
        }
    }
    const statusEl = document.querySelector(`#xy-task-card-${taskId} .xy-task-status`);
    if (statusEl) { statusEl.innerText = '生成中'; statusEl.className = 'xy-task-status text-[10px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-500 font-medium'; }
    fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tasks: [task], batch_id: batchNum, category: '百变小猿' })
    }).then(() => { if (!pollingInterval) startPolling(); }).catch(console.error);
}

function xyCopyToNew(taskId, batchNum, btnEl) {
    const t = allTasks.find(t => t.taskNumber === batchNum);
    if (!t) return;
    const task = t.tasks.find(tk => tk.task_id === taskId);
    if (!task) return;
    const projectName = (t && t.category) || '百变小猿';

    // 后台填入百变小猿配置页，不跳转
    xyReqCounter = 0;
    document.getElementById('xy-req-container').innerHTML = '';
    xyAddRequirement();
    const rows = document.querySelectorAll('.xy-req-row');
    const row = rows[0];
    if (row) {
        const promptEl = row.querySelector('.xy-prompt');
        promptEl.value = task.user_prompt || task.prompt || '';
        const aiBtn = row.querySelector('.ai-parse-btn');
        if (aiBtn) {
            if (promptEl.value.trim()) { aiBtn.classList.remove('hidden'); aiBtn.classList.add('flex'); }
            else { aiBtn.classList.remove('flex'); aiBtn.classList.add('hidden'); }
        }
        const preview = row.querySelector('.xy-ref-preview');
        if (preview && task.ref_image_urls && task.ref_image_urls.length) {
            preview.innerHTML = task.ref_image_urls.map(u => createPreviewThumb(u, 'ref')).join('');
        }
    }
    if (task.generate_count) {
        const btn = document.querySelector(`#xy-count-btns [data-count="${task.generate_count}"]`);
        if (btn) xySelectCount(task.generate_count, btn);
    }
    if (task.style_name) {
        document.querySelectorAll('#xy-style-cards .xy-style-card').forEach(card => {
            const label = card.querySelector('div:last-child')?.textContent?.trim();
            if (label === task.style_name) xySelectStyle(task.style_name, card);
        });
    }
    _showInlineSuccess(btnEl, `已复制该需求至「${projectName}」中`);
}

function xyDownloadSlot(event, slotId) {
    event.stopPropagation();
    const slot = document.getElementById(slotId);
    if (!slot) return;
    const img = slot.querySelector('img');
    const src = img && (img.dataset.imgSrc || img.src);
    if (!src) return;
    downloadImage(event, src);
}

function xySendSlotToNew(event, slotId, taskId, batchNum) {
    event.stopPropagation();
    const slot = document.getElementById(slotId);
    if (!slot) return;
    const img = slot.querySelector('img');
    const src = img && (img.dataset.imgSrc || img.src);
    if (!src) return;

    const t = allTasks.find(t => t.taskNumber === batchNum);
    const projectName = (t && t.category) || '百变小猿';

    // 后台填入百变小猿配置页，不跳转
    xyReqCounter = 0;
    document.getElementById('xy-req-container').innerHTML = '';
    xyAddRequirement();
    const rows = document.querySelectorAll('.xy-req-row');
    const row = rows[0];
    if (row) {
        const preview = row.querySelector('.xy-ref-preview');
        if (preview) preview.innerHTML = createPreviewThumb(src, 'ref');
    }
    _showInlineSuccess(event.currentTarget, `已复制该图至「${projectName}」中`);
}

// ─── 进度页操作 内联成功提示 ────────────────────────────────────────────────
function _showInlineSuccess(el, msg) {
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const tip = document.createElement('div');
    tip.className = 'fixed z-50 text-xs text-green-700 bg-green-50 border border-green-200 rounded-md px-2.5 py-1.5 shadow-sm pointer-events-none whitespace-nowrap';
    tip.style.cssText = `top:${rect.top - 38}px;left:${rect.left}px;opacity:1;transition:opacity 0.3s`;
    tip.textContent = msg;
    document.body.appendChild(tip);
    // 防止超出屏幕右侧
    const tipRect = tip.getBoundingClientRect();
    if (tipRect.right > window.innerWidth - 8) {
        tip.style.left = (window.innerWidth - tipRect.width - 8) + 'px';
    }
    setTimeout(() => { tip.style.opacity = '0'; setTimeout(() => tip.remove(), 300); }, 2500);
}

// ===== 快捷任务 Modal =====

let _jcQuickCount = 4;
let _xyQuickCount = 2;
let _xyQuickStyle = '';

// ── JC Modal helpers ───────────────────────────────────────────────────────

function _resetJcModalRow() {
    const row = document.querySelector('[data-id="jc-modal-row"]');
    if (!row) return;
    row.querySelector('.prompt-input').value = '';
    row.querySelector('.ref-images-preview').innerHTML = '';
    row.querySelector('.edit-image-preview').innerHTML = '';
    row.querySelector('.character-user-images-preview').innerHTML = '';
    row.querySelector('.style-user-images-preview').innerHTML = '';
    row.querySelector('.character-ip-tags').innerHTML = '';
    row.querySelector('.style-ip-tags').innerHTML = '';
    row.dataset.characterIps = '[]';
    row.dataset.styleIps = '[]';
    const styleText = row.querySelector('.style-text');
    if (styleText) styleText.value = '';
    const parseBtn = row.querySelector('.ai-parse-btn');
    if (parseBtn) { parseBtn.classList.add('hidden'); parseBtn.classList.remove('flex'); }
}

function _fillJcModalRow(task) {
    const row = document.querySelector('[data-id="jc-modal-row"]');
    if (!row) return;
    const prompt = task.user_prompt || task.prompt || '';
    const promptEl = row.querySelector('.prompt-input');
    if (promptEl) {
        promptEl.value = prompt;
        const parseBtn = row.querySelector('.ai-parse-btn');
        if (parseBtn) { parseBtn.classList.toggle('hidden', !prompt.trim()); parseBtn.classList.toggle('flex', !!prompt.trim()); }
    }
    if (task.ref_image_urls && task.ref_image_urls.length > 0)
        row.querySelector('.ref-images-preview').innerHTML = task.ref_image_urls.map(u => createPreviewThumb(u, 'ref')).join('');
    if (task.edit_image_url)
        row.querySelector('.edit-image-preview').innerHTML = createPreviewThumb(task.edit_image_url, 'edit');
    if (task.character_user_image_urls && task.character_user_image_urls.length > 0) {
        const el = row.querySelector('.character-user-images-preview');
        if (el) el.innerHTML = task.character_user_image_urls.map(u => createPreviewThumb(u, 'character')).join('');
    }
    if (task.style_user_image_urls && task.style_user_image_urls.length > 0) {
        const el = row.querySelector('.style-user-images-preview');
        if (el) el.innerHTML = task.style_user_image_urls.map(u => createPreviewThumb(u, 'style')).join('');
    }
    if (task.character_ip_names && task.character_ip_names.length > 0) {
        row.dataset.characterIps = JSON.stringify(task.character_ip_names);
        const el = row.querySelector('.character-ip-tags');
        if (el) el.innerHTML = task.character_ip_names.map(n => createIpTagThumb(n, 'character')).join('');
    }
    if (task.style_ip_names && task.style_ip_names.length > 0) {
        row.dataset.styleIps = JSON.stringify(task.style_ip_names);
        const el = row.querySelector('.style-ip-tags');
        if (el) el.innerHTML = task.style_ip_names.map(n => createIpTagThumb(n, 'style')).join('');
        const styleText = row.querySelector('.style-text');
        if (styleText) styleText.value = task.style_ip_names.join('、');
    } else if (task.style_text) {
        const styleText = row.querySelector('.style-text');
        if (styleText) styleText.value = task.style_text;
    }
}

function jcModalSelectCount(n, btn) {
    _jcQuickCount = n;
    document.querySelectorAll('#jcModalCountBtns .jcm-count-btn').forEach(b => {
        const active = parseInt(b.dataset.count) === n;
        b.className = 'jcm-count-btn px-5 py-1.5 border-2 rounded-md text-sm transition font-medium ' +
            (active ? 'border-blue-500 text-blue-600 bg-blue-50' : 'border-gray-200 text-gray-600 hover:border-blue-400 hover:text-blue-600');
    });
}

function onJcModalPromptInput(textarea) {
    const btn = textarea.parentElement.querySelector('.ai-parse-btn');
    if (btn) {
        const hasText = !!textarea.value.trim();
        btn.classList.toggle('hidden', !hasText);
        btn.classList.toggle('flex', hasText);
    }
}

function openJcRegenModal(batchNum, taskId, event) {
    if (event) event.stopPropagation();
    const entry = allTasks.find(e => e.taskNumber === batchNum);
    if (!entry) return;
    const task = entry.tasks.find(t => t.task_id === taskId);
    if (!task) return;
    _resetJcModalRow();
    _fillJcModalRow(task);
    jcModalSelectCount(task.generate_count || 4, null);
    document.getElementById('jcQuickModal').classList.remove('hidden');
}

function openJcEditSlotModal(event, slotId) {
    if (event) event.stopPropagation();
    const slot = document.getElementById(slotId);
    if (!slot) return;
    const img = slot.querySelector('img');
    if (!img) return;
    const imgUrl = img.dataset.imgSrc || img.getAttribute('src');
    if (!imgUrl) return;
    _resetJcModalRow();
    const row = document.querySelector('[data-id="jc-modal-row"]');
    if (row) row.querySelector('.ref-images-preview').innerHTML = createPreviewThumb(imgUrl, 'ref');
    jcModalSelectCount(4, null);
    document.getElementById('jcQuickModal').classList.remove('hidden');
}

function openJcGalleryEditModal(imgUrl, prompt) {
    _resetJcModalRow();
    const row = document.querySelector('[data-id="jc-modal-row"]');
    if (row) {
        row.querySelector('.ref-images-preview').innerHTML = createPreviewThumb(imgUrl, 'ref');
        if (prompt) {
            const promptEl = row.querySelector('.prompt-input');
            if (promptEl) {
                promptEl.value = prompt;
                const parseBtn = row.querySelector('.ai-parse-btn');
                if (parseBtn) { parseBtn.classList.remove('hidden'); parseBtn.classList.add('flex'); }
            }
        }
    }
    jcModalSelectCount(4, null);
    document.getElementById('jcQuickModal').classList.remove('hidden');
}

function closeJcQuickModal() {
    document.getElementById('jcQuickModal').classList.add('hidden');
    _resetJcModalRow();
}

function submitJcQuickTask() {
    const row = document.querySelector('[data-id="jc-modal-row"]');
    if (!row) return;
    const prompt = row.querySelector('.prompt-input').value.trim();
    if (!prompt) { row.querySelector('.prompt-input').focus(); showToast('请输入需求描述'); return; }

    const refImages = Array.from(row.querySelectorAll('.ref-images-preview .preview-thumb img')).map(img => img.src);
    const editImages = Array.from(row.querySelectorAll('.edit-image-preview .preview-thumb img')).map(img => img.src);
    const charSettings = getCharacterSettingsForRow(row);
    const charUserImages = Array.from(row.querySelectorAll('.character-user-images-preview .preview-thumb img')).map(img => img.src);
    const styleSettings = getStyleSettingsForRow(row);
    const styleUserImages = Array.from(row.querySelectorAll('.style-user-images-preview .preview-thumb img')).map(img => img.src);
    const selectedCharIps = (() => { try { return JSON.parse(row.dataset.characterIps || '[]'); } catch(e) { return []; } })();
    const selectedStyleIps = (() => { try { return JSON.parse(row.dataset.styleIps || '[]'); } catch(e) { return []; } })();

    const finalPrompt = charSettings.prompt ? `${charSettings.prompt}\n${prompt}` : prompt;
    const hasSz = /\d+\s*[:x×\/]\s*\d+|尺寸|宽高|比例|横版|竖版|纵版|aspect|ratio|\d+px/i.test(prompt);
    const task = {
        task_id: 1,
        prompt: hasSz ? finalPrompt : finalPrompt + '，画面比例为4:3',
        user_prompt: prompt,
        ref_image_urls: refImages,
        character_image_urls: [...charSettings.images, ...charUserImages],
        character_user_image_urls: charUserImages,
        style_image_urls: [...styleSettings.images, ...styleUserImages].slice(0, 10),
        style_user_image_urls: styleUserImages,
        style_text: styleSettings.styleText,
        edit_image_url: editImages.length > 0 ? editImages[0] : null,
        generate_count: _jcQuickCount,
        character_ip_names: selectedCharIps,
        style_ip_names: selectedStyleIps
    };
    closeJcQuickModal();
    _submitQuickTask([task], 'jc');
}

// ── XY Modal helpers ───────────────────────────────────────────────────────

function _resetXyModalRow() {
    const row = document.querySelector('[data-xy-req-id="modal"]');
    if (!row) return;
    const promptEl = row.querySelector('.xy-prompt');
    if (promptEl) promptEl.value = '';
    row.querySelector('.xy-ref-preview').innerHTML = '';
    const parseBtn = row.querySelector('.ai-parse-btn');
    if (parseBtn) { parseBtn.classList.add('hidden'); parseBtn.classList.remove('flex'); }
}

function _setXyModalStyleCard(styleName) {
    document.querySelectorAll('#xyModalStyleCards .xym-style-card').forEach(card => {
        card.classList.remove('border-blue-500', 'shadow-md');
        card.classList.add('border-transparent');
        if (styleName && card.querySelector('div:last-child')?.textContent?.trim() === styleName) {
            card.classList.remove('border-transparent');
            card.classList.add('border-blue-500', 'shadow-md');
        }
    });
}

function xyModalSelectCount(n, btn) {
    _xyQuickCount = n;
    document.querySelectorAll('#xyModalCountBtns .xym-count-btn').forEach(b => {
        const active = parseInt(b.dataset.count) === n;
        b.className = 'xym-count-btn px-5 py-1.5 border-2 rounded-md text-sm transition font-medium ' +
            (active ? 'border-blue-500 text-blue-600 bg-blue-50' : 'border-gray-200 text-gray-600 hover:border-blue-500 hover:text-blue-600');
    });
}

function xyModalSelectStyle(name, el) {
    _xyQuickStyle = name;
    _setXyModalStyleCard(name);
}

function onXyModalPromptInput(textarea) {
    const btn = textarea.parentElement.querySelector('.ai-parse-btn');
    if (btn) {
        const hasText = !!textarea.value.trim();
        btn.classList.toggle('hidden', !hasText);
        btn.classList.toggle('flex', hasText);
    }
}

function openXyRegenModal(batchNum, taskId, event) {
    if (event) event.stopPropagation();
    const entry = allTasks.find(e => e.taskNumber === batchNum);
    if (!entry) return;
    const task = entry.tasks.find(t => t.task_id === taskId);
    if (!task) return;
    _resetXyModalRow();
    const row = document.querySelector('[data-xy-req-id="modal"]');
    if (row) {
        const promptEl = row.querySelector('.xy-prompt');
        const promptVal = task.user_prompt || '';
        if (promptEl) {
            promptEl.value = promptVal;
            const btn = promptEl.parentElement.querySelector('.ai-parse-btn');
            if (btn) { btn.classList.toggle('hidden', !promptVal.trim()); btn.classList.toggle('flex', !!promptVal.trim()); }
        }
        if (task.ref_image_urls && task.ref_image_urls.length > 0)
            row.querySelector('.xy-ref-preview').innerHTML = task.ref_image_urls.map(u => createPreviewThumb(u, 'ref')).join('');
    }
    xyModalSelectCount(task.generate_count || 2, null);
    const styleName = task.style_name || task.style_text || '';
    _xyQuickStyle = styleName;
    _setXyModalStyleCard(styleName);
    document.getElementById('xyQuickModal').classList.remove('hidden');
}

function openXyEditSlotModal(event, slotId, taskId, batchNum) {
    if (event) event.stopPropagation();
    const slot = document.getElementById(slotId);
    if (!slot) return;
    const img = slot.querySelector('img');
    if (!img) return;
    const imgUrl = img.dataset.imgSrc || img.getAttribute('src');
    if (!imgUrl) return;
    const entry = allTasks.find(e => e.taskNumber === batchNum);
    const task = entry && entry.tasks.find(t => t.task_id === taskId);
    const styleName = task ? (task.style_name || task.style_text || '') : '';
    _resetXyModalRow();
    const row = document.querySelector('[data-xy-req-id="modal"]');
    if (row) row.querySelector('.xy-ref-preview').innerHTML = createPreviewThumb(imgUrl, 'ref');
    xyModalSelectCount(2, null);
    _xyQuickStyle = styleName;
    _setXyModalStyleCard(styleName);
    document.getElementById('xyQuickModal').classList.remove('hidden');
}

function openXyGalleryEditModal(imgUrl, styleIps) {
    const styleName = (styleIps && styleIps.length > 0) ? styleIps[0] : '';
    _resetXyModalRow();
    const row = document.querySelector('[data-xy-req-id="modal"]');
    if (row) row.querySelector('.xy-ref-preview').innerHTML = createPreviewThumb(imgUrl, 'ref');
    xyModalSelectCount(2, null);
    _xyQuickStyle = styleName;
    _setXyModalStyleCard(styleName);
    document.getElementById('xyQuickModal').classList.remove('hidden');
}

function closeXyQuickModal() {
    document.getElementById('xyQuickModal').classList.add('hidden');
    _resetXyModalRow();
    _xyQuickStyle = '';
    _setXyModalStyleCard('');
}

function submitXyQuickTask() {
    const row = document.querySelector('[data-xy-req-id="modal"]');
    if (!row) return;
    const promptEl = row.querySelector('.xy-prompt');
    const prompt = promptEl ? promptEl.value.trim() : '';
    if (!prompt) { if (promptEl) promptEl.focus(); showToast('请输入需求描述'); return; }
    if (!_xyQuickStyle) { showToast('请选择一种风格'); return; }

    const imgs = Array.from(row.querySelectorAll('.xy-ref-preview .preview-thumb img')).map(img => img.src);
    const ipName = XY_STYLE_IP_MAP[_xyQuickStyle] || '';
    const styleSettings = ipName ? (getSettingsItem('百变小猿', '风格参考', ipName) || { images: [], prompt: '' }) : { images: [], prompt: '' };
    const finalPrompt = styleSettings.prompt ? `${styleSettings.prompt}\n${prompt}` : prompt;
    const hasSz = /\d+\s*[:x×\/]\s*\d+|尺寸|宽高|比例|横版|竖版|aspect|ratio|\d+px/i.test(prompt);
    const task = {
        task_id: 1,
        prompt: hasSz ? finalPrompt : finalPrompt + '，画面比例为1:1',
        user_prompt: prompt,
        ref_image_urls: imgs,
        character_image_urls: [], character_user_image_urls: [],
        style_image_urls: styleSettings.images.slice(0, 10),
        style_user_image_urls: [],
        style_text: _xyQuickStyle,
        edit_image_url: null,
        style_name: _xyQuickStyle,
        generate_count: _xyQuickCount,
        character_ip_names: [],
        style_ip_names: _xyQuickStyle ? [_xyQuickStyle] : []
    };
    closeXyQuickModal();
    _submitQuickTask([task], 'xy');
}

// ── 共用提交 ────────────────────────────────────────────────────────────────

async function _submitQuickTask(tasks, type) {
    const isFirstBatch = (activeGenerationBatch === null && pendingBatchQueue.length === 0);
    const thisTaskNumber = await reserveNextTaskNumber();

    fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tasks, batch_id: thisTaskNumber, category: type === 'xy' ? '百变小猿' : '教材插画' })
    })
    .then(async res => {
        const text = await res.text();
        if (!res.ok) {
            showToast('生成请求失败，请重试');
            return;
        }
        if (type === 'xy') {
            xyAddTaskToList(thisTaskNumber, tasks, isFirstBatch ? '进行中' : '正在排队');
        } else {
            addTaskToList(thisTaskNumber, tasks, isFirstBatch ? '进行中' : '正在排队');
        }
        saveTaskRecord(allTasks.find(t => t.taskNumber === thisTaskNumber));
        if (isFirstBatch) {
            activeGenerationBatch = { taskNumber: thisTaskNumber, tasks };
            currentGeneratingTaskId = 1;
            startPolling();
        } else {
            pendingBatchQueue.push({ taskNumber: thisTaskNumber, tasks });
        }
        renderInProgressCards();
        showToast('已提交生成任务');
    })
    .catch(() => {
        showToast('生成请求异常，请重试');
    });
}

// ─── 图片多选 通用工具 ────────────────────────────────────────────────────
function _addImgCheckbox(slot) {
    if (slot.querySelector('.img-select-check')) return;
    const label = document.createElement('label');
    label.className = 'absolute top-1.5 left-1.5 z-20 cursor-pointer';
    label.onclick = e => e.stopPropagation();
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.className = 'img-select-check w-4 h-4 rounded cursor-pointer';
    cb.style.accentColor = '#3b82f6';
    cb.addEventListener('change', function() { onImgCheckChange(this); });
    label.appendChild(cb);
    slot.appendChild(label);
    _syncBatchDownloadBar();
}

function onImgCheckChange(cb) {
    if (cb.closest('#xy-prog-container')) {
        _syncSelectAll('xy-select-all-check', '#xy-prog-container');
    } else {
        _syncSelectAll('jc-select-all-check', '#progressContainer');
    }
}

function _syncSelectAll(checkId, containerSel) {
    const el = document.getElementById(checkId);
    if (!el) return;
    const all = document.querySelectorAll(containerSel + ' .img-select-check');
    const checked = document.querySelectorAll(containerSel + ' .img-select-check:checked');
    if (all.length === 0 || checked.length === 0) {
        el.checked = false; el.indeterminate = false;
    } else if (checked.length === all.length) {
        el.checked = true; el.indeterminate = false;
    } else {
        el.checked = false; el.indeterminate = true;
    }
}

function _syncBatchDownloadBar() {
    const jcCtrl = document.getElementById('jc-download-controls');
    const xyCtrl = document.getElementById('xy-download-controls');
    if (jcCtrl) {
        const hasImgs = document.querySelectorAll('#progressContainer .img-select-check').length > 0;
        if (hasImgs) { jcCtrl.classList.remove('hidden'); jcCtrl.classList.add('flex'); }
        else { jcCtrl.classList.remove('flex'); jcCtrl.classList.add('hidden'); }
    }
    if (xyCtrl) {
        const hasImgs = document.querySelectorAll('#xy-prog-container .img-select-check').length > 0;
        if (hasImgs) { xyCtrl.classList.remove('hidden'); xyCtrl.classList.add('flex'); }
        else { xyCtrl.classList.remove('flex'); xyCtrl.classList.add('hidden'); }
    }
}

function jcToggleSelectAll(cb) {
    document.querySelectorAll('#progressContainer .img-select-check').forEach(c => c.checked = cb.checked);
    cb.indeterminate = false;
}

function xyToggleSelectAll(cb) {
    document.querySelectorAll('#xy-prog-container .img-select-check').forEach(c => c.checked = cb.checked);
    cb.indeterminate = false;
}

async function _batchDownloadImages(srcs, prefix) {
    for (let i = 0; i < srcs.length; i++) {
        await new Promise(resolve => {
            const src = srcs[i];
            const filename = `${prefix}-${i + 1}.png`;
            if (src.startsWith('data:')) {
                fetch(src).then(r => r.blob()).then(blob => {
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = filename;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    setTimeout(() => { URL.revokeObjectURL(url); resolve(); }, 400);
                }).catch(resolve);
            } else {
                const a = document.createElement('a');
                a.href = src;
                a.download = filename;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                setTimeout(resolve, 400);
            }
        });
    }
}

function jcBatchDownload() {
    const checked = Array.from(document.querySelectorAll('#progressContainer .img-select-check:checked'));
    if (!checked.length) { showToast('请先选择需要下载的图片'); return; }
    const srcs = checked.map(cb => {
        const slot = cb.closest('div[id]');
        const img = slot && slot.querySelector('img');
        return img ? (img.dataset.imgSrc || img.getAttribute('src') || '') : '';
    }).filter(s => s);
    if (!srcs.length) { showToast('未找到可下载的图片'); return; }
    showToast(`正在下载 ${srcs.length} 张图片`);
    _batchDownloadImages(srcs, 'jc-result');
}

function xyBatchDownload() {
    const checked = Array.from(document.querySelectorAll('#xy-prog-container .img-select-check:checked'));
    if (!checked.length) { showToast('请先选择需要下载的图片'); return; }
    const srcs = checked.map(cb => {
        const slot = cb.closest('div[id]');
        const img = slot && slot.querySelector('img');
        return img ? (img.dataset.imgSrc || img.getAttribute('src') || '') : '';
    }).filter(s => s);
    if (!srcs.length) { showToast('未找到可下载的图片'); return; }
    showToast(`正在下载 ${srcs.length} 张图片`);
    _batchDownloadImages(srcs, 'xy-result');
}

// ─── Gallery Picker (task row 图库按钮) ───────────────────────────────────────
let _galleryPickerRowId = null;
let _galleryPickerType = null;
let _galleryPickerSelectedUrls = new Set();
let _galleryPickerMulti = false;

function openGalleryPicker(rowId, type) {
    _galleryPickerRowId = rowId;
    _galleryPickerType = type;
    _galleryPickerSelectedUrls = new Set();
    _galleryPickerMulti = (type === 'character' || type === 'style' || type === 'settings');

    const modal = document.getElementById('galleryPickerModal');
    const grid = document.getElementById('galleryPickerGrid');
    const empty = document.getElementById('galleryPickerEmpty');
    const title = document.getElementById('galleryPickerTitle');
    if (!modal || !grid) return;

    const titleMap = {
        'ref': '从图库选择内容参考',
        'character': '从图库选择人设参考（可多选）',
        'style': '从图库选择风格参考（可多选）',
        'xy-ref': '从图库选择参考图',
        'settings': '从图库选择参考图（可多选）'
    };
    if (title) title.textContent = titleMap[type] || '从图库选择';

    // Combine all gallery collections so the user can pick any image
    const allImages = [
        ...(typeof galleryImages !== 'undefined' ? galleryImages : []),
        ...(typeof galleryImagesXiaoyuan !== 'undefined' ? galleryImagesXiaoyuan : []),
        ...(typeof galleryImagesBiaoqing !== 'undefined' ? galleryImagesBiaoqing : [])
    ];

    _updateGalleryPickerCount();

    if (!allImages.length) {
        grid.innerHTML = '';
        empty.classList.remove('hidden');
    } else {
        empty.classList.add('hidden');
        grid.innerHTML = allImages.map(item => `
            <button class="gallery-picker-item relative rounded-xl overflow-hidden border-2 border-transparent hover:border-blue-400 transition"
                    style="aspect-ratio:1/1;" data-url="${item.url}" onclick="toggleGalleryPickerItem(this)">
                <img src="${item.url}" class="w-full h-full object-cover" loading="lazy">
                <div class="gallery-picker-check hidden absolute top-1.5 right-1.5 w-5 h-5 rounded-full flex items-center justify-center" style="background: #0075de;">
                    <i class="fa-solid fa-check text-white" style="font-size: 9px;"></i>
                </div>
            </button>
        `).join('');
    }

    modal.classList.remove('hidden');
}

function toggleGalleryPickerItem(el) {
    const url = el.dataset.url;
    if (_galleryPickerSelectedUrls.has(url)) {
        _galleryPickerSelectedUrls.delete(url);
        el.classList.remove('border-blue-500');
        el.classList.add('border-transparent');
        el.querySelector('.gallery-picker-check').classList.add('hidden');
    } else {
        if (!_galleryPickerMulti) {
            _galleryPickerSelectedUrls.clear();
            document.querySelectorAll('#galleryPickerGrid .gallery-picker-item').forEach(item => {
                item.classList.remove('border-blue-500');
                item.classList.add('border-transparent');
                item.querySelector('.gallery-picker-check')?.classList.add('hidden');
            });
        }
        _galleryPickerSelectedUrls.add(url);
        el.classList.remove('border-transparent');
        el.classList.add('border-blue-500');
        el.querySelector('.gallery-picker-check').classList.remove('hidden');
    }
    _updateGalleryPickerCount();
}

function _updateGalleryPickerCount() {
    const el = document.getElementById('galleryPickerSelectedCount');
    if (!el) return;
    const n = _galleryPickerSelectedUrls.size;
    el.textContent = n ? `已选择 ${n} 张` : '未选择';
}

function closeGalleryPicker() {
    document.getElementById('galleryPickerModal')?.classList.add('hidden');
    _galleryPickerRowId = null;
    _galleryPickerType = null;
    _galleryPickerSelectedUrls = new Set();
}

function confirmGalleryPickerSelection() {
    if (!_galleryPickerSelectedUrls.size) {
        closeGalleryPicker();
        return;
    }
    const urls = Array.from(_galleryPickerSelectedUrls);

    if (_galleryPickerType === 'settings') {
        const selectedItems = getCurrentSelectedItems();
        if (!selectedItems.length) { alert('请先在左侧选择至少一个子项'); closeGalleryPicker(); return; }
        selectedItems.forEach(({ item }) => { item.images.push(...urls); });
        persistSettingsStore();
        renderSettingsPanel();
    } else if (_galleryPickerType === 'xy-ref') {
        const row = document.querySelector(`[data-xy-req-id="${_galleryPickerRowId}"]`);
        if (row) {
            const preview = row.querySelector('.xy-ref-preview');
            if (preview) preview.innerHTML = createPreviewThumb(urls[0], 'ref');
        }
    } else {
        const row = document.querySelector(`[data-id="${_galleryPickerRowId}"]`);
        if (row) {
            urls.forEach(url => addPreviewImage(row, _galleryPickerType, url));
        }
    }

    closeGalleryPicker();
}

// ===== 百变小猿 END =====

// ─────────────────────────────────────────────────────────────────────────────
// 拖拽上传：教材插画页 & 百变小猿页
// ─────────────────────────────────────────────────────────────────────────────
(function initDragDrop() {
    /**
     * 为指定容器开启委托式拖拽监听
     * @param {string}   containerId  父容器 ID
     * @param {Function} onDrop       (imageFiles, dropZoneEl) => void
     */
    function bindDrop(containerId, onDrop) {
        const container = document.getElementById(containerId);
        if (!container) return;

        container.addEventListener('dragover', function(e) {
            const zone = e.target.closest('[data-drop-zone]');
            if (!zone || !container.contains(zone)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
        });

        container.addEventListener('dragenter', function(e) {
            const zone = e.target.closest('[data-drop-zone]');
            if (!zone || !container.contains(zone)) return;
            zone._dndCount = (zone._dndCount || 0) + 1;
            zone.classList.add('jc-drag-over');
        });

        container.addEventListener('dragleave', function(e) {
            const zone = e.target.closest('[data-drop-zone]');
            if (!zone || !container.contains(zone)) return;
            zone._dndCount = (zone._dndCount || 0) - 1;
            if (zone._dndCount <= 0) {
                zone._dndCount = 0;
                zone.classList.remove('jc-drag-over');
            }
        });

        container.addEventListener('drop', function(e) {
            const zone = e.target.closest('[data-drop-zone]');
            if (!zone || !container.contains(zone)) return;
            e.preventDefault();
            zone._dndCount = 0;
            zone.classList.remove('jc-drag-over');

            const allFiles = Array.from(e.dataTransfer.files);
            const imageFiles = allFiles.filter(f => f.type.startsWith('image/'));
            const nonImage   = allFiles.filter(f => !f.type.startsWith('image/'));

            if (allFiles.length > 0 && imageFiles.length === 0) {
                showToast('仅支持图片格式上传');
                return;
            }
            if (nonImage.length > 0) {
                showToast('仅支持图片格式上传，已跳过非图片文件');
            }
            if (!imageFiles.length) return;

            onDrop(imageFiles, zone);
        });
    }

    // ── 教材插画页 ──────────────────────────────────────────────────────
    bindDrop('taskContainer', function(files, zone) {
        const row = zone.closest('.task-row');
        if (!row) return;
        const type = zone.dataset.dropZone; // 'ref' | 'character' | 'style'
        files.forEach(function(file) {
            var reader = new FileReader();
            reader.onload = function(e) { addPreviewImage(row, type, e.target.result); };
            reader.readAsDataURL(file);
        });
    });

    // ── 百变小猿页 ──────────────────────────────────────────────────────
    bindDrop('xy-req-container', function(files, zone) {
        if (zone.dataset.dropZone !== 'xy-ref') return;
        const row = zone.closest('.xy-req-row');
        if (!row) return;
        const preview = zone.querySelector('.xy-ref-preview');
        if (!preview) return;
        // xy-ref 只保留最新一张（与点击上传行为一致）
        var reader = new FileReader();
        reader.onload = function(e) {
            preview.innerHTML = createPreviewThumb(e.target.result, 'ref');
        };
        reader.readAsDataURL(files[0]);
    });
})();
