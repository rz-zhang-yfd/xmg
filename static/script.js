// ============================================================
// Supabase 认证
// ============================================================
const SUPABASE_URL = 'https://zzfvzsttzbgofitexhpk.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inp6ZnZ6c3R0emJnb2ZpdGV4aHBrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU4NTcyMTMsImV4cCI6MjA5MTQzMzIxM30.zM2f9bYIxRq_EdoZp-YJo2bpFoQnzFGudasEdLl1pBI';

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// 拦截所有发往 /api/ 的 fetch，自动注入 Authorization 头
const _originalFetch = window.fetch.bind(window);
window.fetch = async function(input, options = {}) {
    const url = typeof input === 'string' ? input : input.url;
    if (typeof url === 'string' && url.startsWith('/api/')) {
        const { data: { session } } = await supabaseClient.auth.getSession();
        if (session?.access_token) {
            const headers = {
                ...(options.headers instanceof Headers
                    ? Object.fromEntries(options.headers)
                    : (options.headers || {}))
            };
            headers['Authorization'] = `Bearer ${session.access_token}`;
            options.headers = headers;
        }
        if (url === '/api/gallery' && (!options.method || options.method === 'GET')) {
            console.log('[Fetch] GET /api/gallery, hasToken:', !!session?.access_token, ', guestMode:', _guestMode);
        }
    }
    return _originalFetch(input, options);
};

// ---- Account Modal (unified sign-in / profile) ----

let _authTab = 'signin';
let _guestMode = false;
let _pendingView = null;

// Opens the modal and shows the correct panel based on current auth state
function openAccountModal() {
    supabaseClient.auth.getSession().then(({ data: { session } }) => {
        if (session) {
            _showProfilePanel(session);
        } else {
            _showAuthPanel();
        }
        document.getElementById('accountModal').classList.remove('hidden');
    });
}

function closeAccountModal() {
    document.getElementById('accountModal').classList.add('hidden');
    _pendingView = null;
}

// Aliases kept so existing callers (goToView, enterGuestMode, onAuthStateChange) work unchanged
function showAuthModal() {
    _showAuthPanel();
    document.getElementById('accountModal').classList.remove('hidden');
}
function closeAuthModal() { closeAccountModal(); }
function openProfileModal() { openAccountModal(); }
function closeProfileModal() { closeAccountModal(); }

function _showAuthPanel() {
    document.getElementById('account-auth-panel').classList.remove('hidden');
    document.getElementById('account-profile-panel').classList.add('hidden');
}

function _showProfilePanel(session) {
    const avatarEl = document.getElementById('profile-avatar');
    const emailEl  = document.getElementById('profile-email');
    const badgeEl  = document.getElementById('profile-badge');
    const signinBtn = document.getElementById('profile-signin-btn');

    if (_guestMode) {
        avatarEl.textContent = '?';
        avatarEl.style.background = '#a39e98';
        emailEl.textContent = '访客';
        badgeEl.classList.remove('hidden');
        signinBtn.classList.remove('hidden');
    } else {
        const email = session?.user?.email || '';
        avatarEl.textContent = email ? email[0].toUpperCase() : '?';
        avatarEl.style.background = '#0075de';
        emailEl.textContent = email;
        badgeEl.classList.add('hidden');
        signinBtn.classList.add('hidden');
    }

    document.getElementById('account-auth-panel').classList.add('hidden');
    document.getElementById('account-profile-panel').classList.remove('hidden');
}

// Guest clicks "登录账号" inside the profile panel → switch to sign-in form
function switchToSignIn() {
    _guestMode = false;
    _showAuthPanel();
}

function goToView(viewId) {
    supabaseClient.auth.getSession().then(({ data: { session } }) => {
        if (session || _guestMode) {
            showView(viewId);
        } else {
            _pendingView = viewId;
            showAuthModal();
        }
    });
}

function switchAuthTab(tab) {
    _authTab = tab;
    const signinBtn = document.getElementById('auth-tab-signin');
    const signupBtn = document.getElementById('auth-tab-signup');
    const submitBtn = document.getElementById('auth-submit-btn');
    if (tab === 'signin') {
        signinBtn.style.cssText = 'background:#ffffff;color:rgba(0,0,0,0.95);box-shadow:var(--shadow-card);';
        signupBtn.style.cssText = 'background:transparent;color:#a39e98;box-shadow:none;';
        submitBtn.textContent = '登录';
    } else {
        signupBtn.style.cssText = 'background:#ffffff;color:rgba(0,0,0,0.95);box-shadow:var(--shadow-card);';
        signinBtn.style.cssText = 'background:transparent;color:#a39e98;box-shadow:none;';
        submitBtn.textContent = '注册账号';
    }
    document.getElementById('auth-error').classList.add('hidden');
    document.getElementById('auth-signup-hint').classList.add('hidden');
}

async function handleAuthSubmit() {
    const email = document.getElementById('auth-email').value.trim();
    const password = document.getElementById('auth-password').value;
    const errorEl = document.getElementById('auth-error');
    const submitBtn = document.getElementById('auth-submit-btn');

    errorEl.classList.add('hidden');
    document.getElementById('auth-signup-hint').classList.add('hidden');

    if (!email || !password) {
        errorEl.textContent = '请填写邮箱和密码';
        errorEl.classList.remove('hidden');
        return;
    }

    submitBtn.disabled = true;
    submitBtn.style.opacity = '0.7';
    submitBtn.textContent = _authTab === 'signin' ? '登录中...' : '注册中...';

    try {
        if (_authTab === 'signin') {
            const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
            if (error) throw error;
            // onAuthStateChange 会自动关闭弹窗
        } else {
            const { error } = await supabaseClient.auth.signUp({ email, password });
            if (error) throw error;
            document.getElementById('auth-signup-hint').classList.remove('hidden');
            submitBtn.textContent = '注册账号';
        }
    } catch (err) {
        errorEl.textContent = _formatAuthError(err.message);
        errorEl.classList.remove('hidden');
        submitBtn.textContent = _authTab === 'signin' ? '登录' : '注册账号';
    } finally {
        submitBtn.disabled = false;
        submitBtn.style.opacity = '1';
    }
}

function _formatAuthError(msg) {
    if (msg.includes('Invalid login credentials')) return '邮箱或密码不正确';
    if (msg.includes('Email not confirmed')) return '请先验证邮箱，再回来登录';
    if (msg.includes('User already registered')) return '该邮箱已注册，请直接登录';
    if (msg.includes('Password should be at least')) return '密码至少需要6位字符';
    if (msg.includes('Unable to validate email')) return '请输入有效的邮箱地址';
    return msg;
}

async function signOut() {
    closeAccountModal();
    _guestMode = true;
    await supabaseClient.auth.signOut();
    showView('view-landing');
}

function _updateUserDisplay(user) {
    const el = document.getElementById('header-user-email');
    if (el) el.textContent = user?.email || '';
    const btn = document.getElementById('header-auth-btn');
    if (btn) {
        if (user) {
            btn.textContent = '退出';
            btn.onclick = signOut;
        } else {
            btn.textContent = '登录';
            btn.onclick = openProfileModal;
        }
    }
}

// 页面加载时初始化认证状态
document.addEventListener('DOMContentLoaded', async () => {
    const { data: { session } } = await supabaseClient.auth.getSession();
    if (!session) _guestMode = true;
    _updateUserDisplay(session?.user || null);

    supabaseClient.auth.onAuthStateChange((event, session) => {
        console.log('[Auth] onAuthStateChange:', event, 'hasSession:', !!session, 'sub:', session?.user?.id);
        if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION') && session) {
            const wasGuest = _guestMode;
            _guestMode = false;
            _updateUserDisplay(session.user);

            if (event === 'SIGNED_IN') {
                const pending = _pendingView;
                closeAccountModal();
                if (pending) {
                    showView(pending);
                }
            }

            // 登入/恢复 session/token 刷新后预加载图库数据。
            // 使用 session 中的 access_token 直接传递，避免 getSession() 的时序竞争
            // （onAuthStateChange 回调时 Supabase 内部存储可能尚未更新完成）
            if (event === 'SIGNED_IN' || wasGuest) {
                // SIGNED_IN: 用户主动登入，总是加载
                // wasGuest: 之前是访客模式（含刷新页面后 INITIAL_SESSION 恢复），需要加载
                console.log('[Auth] 触发图库预加载, event:', event, 'wasGuest:', wasGuest);
                setTimeout(() => _fetchGalleryDirect(session.access_token), 300);
                // 登录后触发后端补偿同步：将登出期间完成的任务结果补写入图库
                setTimeout(() => {
                    fetch('/api/task-history/sync-gallery', { method: 'POST' })
                        .then(r => r.ok ? r.json() : null)
                        .then(data => {
                            if (data && typeof data.syncedCount === 'number') {
                                console.log('[Auth] task-history/sync-gallery synced:', data.syncedCount);
                            }
                            // 补同步后再刷新一次图库，确保 UI 可见
                            loadGalleryFromServer();
                        })
                        .catch(err => console.warn('[Auth] task-history/sync-gallery failed:', err?.message || err));
                }, 650);
                // 加载任务历史
                if (typeof resetTaskHistory === 'function') resetTaskHistory();
                setTimeout(() => { if (typeof loadTaskHistory === 'function') loadTaskHistory(); }, 500);
            } else if (event === 'INITIAL_SESSION') {
                // 页面刷新后 session 已恢复（wasGuest=false），也需要加载任务历史
                console.log('[Auth] INITIAL_SESSION with existing session, 加载任务历史');
                setTimeout(() => { if (typeof loadTaskHistory === 'function') loadTaskHistory(); }, 500);
            }
        } else if (event === 'SIGNED_OUT') {
            _guestMode = true;
            _updateUserDisplay(null);
            // 登出时清空图库内存缓存，防止下次登入时残留旧数据
            galleryImages = [];
            galleryImagesBiaoqing = [];
            galleryImagesXiaoyuan = [];
            // 清空任务列表，防止登出后残留数据（下次登入会从 DB 重新加载）
            if (typeof allTasks !== 'undefined') { allTasks = []; }
            if (typeof renderTaskList === 'function') renderTaskList();
            // 停止轮询并重置活跃批次
            if (typeof pollingInterval !== 'undefined' && pollingInterval) {
                clearInterval(pollingInterval); pollingInterval = null;
            }
            if (typeof activeGenerationBatch !== 'undefined') activeGenerationBatch = null;
            if (typeof pendingBatchQueue !== 'undefined') pendingBatchQueue = [];
            if (typeof currentTaskNumber !== 'undefined') currentTaskNumber = 0;
            // 清空任务历史标记，登出后不保留上一个用户的任务
            if (typeof resetTaskHistory === 'function') resetTaskHistory();
        }
    });

    // 表单支持 Enter 键提交
    ['auth-email', 'auth-password'].forEach(id => {
        document.getElementById(id).addEventListener('keydown', e => {
            if (e.key === 'Enter') handleAuthSubmit();
        });
    });

    // 初始化为登录页，确保风扇卡可以溢出到页面上方
    showView('view-landing');
});

// ============================================================
// 图库数据（从服务器加载，作为本地缓存）
// ============================================================
let galleryImages = [];
let galleryImagesBiaoqing = [];
let galleryImagesXiaoyuan = [];
let galleryFilter = 'all';           // type filter: 'all' | 'uploaded' | 'generated'
let gallerySourceFilter = 'all';     // source filter: 'all' | 'jiaocai' | 'biaoqing' | 'xiaoyuan'
let galleryCharFilter = [];          // [] = no filter; otherwise array of selected character IPs
let galleryStyleFilter = [];         // [] = no filter; otherwise array of selected style strings
let galleryPage = 1;
const GALLERY_PAGE_SIZE = 40;
let currentGalleryTab = 'tab-unified';
let _pendingDeleteId = null;
let _pendingDeleteCollection = null;
let _isGallerySelectMode = false;
window._isGallerySelectMode = false; // exposed for inline hover handler
let _selectedGalleryImageIds = new Set();


function showImagePreview(url) {
    const modal = document.getElementById('imagePreviewModal');
    const img = document.getElementById('imagePreviewModalImg');
    img.src = url;
    modal.classList.remove('hidden');
}

function closeImagePreview() {
    const modal = document.getElementById('imagePreviewModal');
    modal.classList.add('hidden');
}

function openDeleteGalleryModal(event, imageId, collection) {
    event.stopPropagation();
    _pendingDeleteId = imageId;
    _pendingDeleteCollection = collection || 'jiaocai';
    document.getElementById('deleteGalleryModal').classList.remove('hidden');
}

function closeDeleteGalleryModal() {
    _pendingDeleteId = null;
    _pendingDeleteCollection = null;
    document.getElementById('deleteGalleryModal').classList.add('hidden');
}

function confirmDeleteGalleryImage() {
    if (_pendingDeleteId == null) return;
    const id = _pendingDeleteId;
    const col = _pendingDeleteCollection;

    const _applyLocalDelete = () => {
        if (col === 'biaoqing') {
            galleryImagesBiaoqing = galleryImagesBiaoqing.filter(item => item.id !== id);
            renderGalleryBiaoqing();
        } else if (col === 'xiaoyuan') {
            galleryImagesXiaoyuan = galleryImagesXiaoyuan.filter(item => item.id !== id);
            renderGalleryXiaoyuan();
        } else {
            galleryImages = galleryImages.filter(item => item.id !== id);
            renderGalleryJiaocai();
        }
        closeDeleteGalleryModal();
        showToast('图片已删除');
    };

    // 访客模式：只删内存
    if (_guestMode) {
        _applyLocalDelete();
        return;
    }

    fetch(`/api/gallery/${id}`, { method: 'DELETE' })
        .then(r => r.json())
        .then(_applyLocalDelete)
        .catch(() => {
            closeDeleteGalleryModal();
            showToast('删除失败，请重试');
        });
}

function openClearGalleryModal() {
    const srcNameMap = { 'jiaocai': '教材插画', 'biaoqing': '表情动态', 'xiaoyuan': '百变小猿' };
    const name = gallerySourceFilter === 'all' ? '全部图库' : (srcNameMap[gallerySourceFilter] || '当前图库');
    document.getElementById('clearGalleryModalTabName').textContent = name;
    document.getElementById('clearGalleryModal').classList.remove('hidden');
}

function closeClearGalleryModal() {
    document.getElementById('clearGalleryModal').classList.add('hidden');
}

function confirmClearGallery() {
    const collection = gallerySourceFilter === 'all' ? null : gallerySourceFilter;

    const _applyLocalClear = () => {
        if (collection === 'biaoqing') {
            galleryImagesBiaoqing = [];
        } else if (collection === 'xiaoyuan') {
            galleryImagesXiaoyuan = [];
        } else if (collection === 'jiaocai') {
            galleryImages = [];
        } else {
            // clear all
            galleryImages = [];
            galleryImagesBiaoqing = [];
            galleryImagesXiaoyuan = [];
        }
        galleryPage = 1;
        renderGallery();
        closeClearGalleryModal();
        showToast('图库已清空');
    };

    // 访客模式：只清内存
    if (_guestMode) {
        _applyLocalClear();
        return;
    }

    const url = collection ? `/api/gallery/collection/${collection}` : '/api/gallery/all';
    fetch(url, { method: 'DELETE' })
        .then(r => r.json())
        .then(_applyLocalClear)
        .catch(() => {
            closeClearGalleryModal();
            showToast('清空失败，请重试');
        });
}

function buildGalleryCard(entry, collection) {
    const col = collection || 'jiaocai';
    const filename = (entry.url.split('/').pop() || 'image.jpg').replace(/\?.*$/, '');

    const card = document.getElementById('gallery-card-template').content.cloneNode(true).firstElementChild;

    card.dataset.imageId = String(entry.id);

    card.addEventListener('click', () => {
        if (_isGallerySelectMode) {
            const id = String(entry.id);
            if (_selectedGalleryImageIds.has(id)) {
                _selectedGalleryImageIds.delete(id);
            } else {
                _selectedGalleryImageIds.add(id);
            }
            _applyCardSelectionState(card, _selectedGalleryImageIds.has(id));
            _updateBatchBtnState();
        } else {
            showImagePreview(entry.url);
        }
    });

    const deleteBtn = card.querySelector('.gallery-card-delete');
    deleteBtn.addEventListener('click', e => openDeleteGalleryModal(e, entry.id, col));

    // Apply select mode state to this card
    const selectCircle = card.querySelector('.gallery-card-select-circle');
    if (_isGallerySelectMode) {
        deleteBtn.classList.add('hidden');
        if (selectCircle) selectCircle.classList.remove('hidden');
        if (_selectedGalleryImageIds.has(String(entry.id))) {
            _applyCardSelectionState(card, true);
        }
    }

    card.querySelector('.gallery-card-img').src = entry.url;

    const dlBtn = card.querySelector('.gallery-card-download');
    dlBtn.addEventListener('click', e => downloadGalleryImage(e, entry.url, filename));
    dlBtn.addEventListener('mouseover', () => { dlBtn.style.background = '#f0f0f0'; });
    dlBtn.addEventListener('mouseout', () => { dlBtn.style.background = '#ffffff'; });

    const editBtn = card.querySelector('.gallery-card-edit');
    editBtn.addEventListener('click', e => { e.stopPropagation(); useAsReference(entry.url, col); });
    editBtn.addEventListener('mouseover', () => { editBtn.style.background = '#f0f0f0'; });
    editBtn.addEventListener('mouseout', () => { editBtn.style.background = '#ffffff'; });

    const regenBtn = card.querySelector('.gallery-card-regen');
    if (regenBtn) {
        regenBtn.addEventListener('click', e => {
            e.stopPropagation();
            if (col === 'xiaoyuan') {
                if (typeof openXyGalleryEditModal === 'function') openXyGalleryEditModal(entry.url, entry.styleIps || []);
            } else {
                if (typeof openJcGalleryEditModal === 'function') openJcGalleryEditModal(entry.url, entry.prompt || '');
            }
        });
        regenBtn.addEventListener('mouseover', () => { regenBtn.style.background = '#f0f0f0'; });
        regenBtn.addEventListener('mouseout', () => { regenBtn.style.background = '#ffffff'; });
    }

    return card;
}

function useAsReference(imageUrl, collection) {
    if (collection === 'jiaocai') {
        // Save existing content to draft if any
        const allTaskRows = document.querySelectorAll('.task-row');
        const hasContent = Array.from(allTaskRows).some(row => {
            const prompt = row.querySelector('.prompt-input') && row.querySelector('.prompt-input').value.trim();
            const hasRef = row.querySelector('.ref-images-preview .preview-thumb') !== null;
            const hasEdit = row.querySelector('.edit-image-preview .preview-thumb') !== null;
            return prompt || hasRef || hasEdit;
        });
        if (hasContent && typeof saveToDraft === 'function') saveToDraft();

        // Cancel any pending setup timeouts
        if (typeof pendingSetupTimeouts !== 'undefined') {
            pendingSetupTimeouts.forEach(id => clearTimeout(id));
            pendingSetupTimeouts = [];
        }

        // Navigate to 教材插画 and create new task with image as ref
        showView('view-input');
        document.getElementById('taskContainer').innerHTML = '';
        if (typeof taskCounter !== 'undefined') taskCounter = 0;
        document.getElementById('emptyTip').style.display = 'none';
        createTaskRow('', [imageUrl]);
        if (typeof checkGenerateButton === 'function') checkGenerateButton();

    } else if (collection === 'xiaoyuan') {
        // Save existing content to draft if any
        const hasContent = Array.from(document.querySelectorAll('.xy-req-row')).some(row => {
            const promptEl = row.querySelector('.xy-prompt');
            const hasImg = row.querySelector('.xy-ref-preview .preview-thumb') !== null;
            return (promptEl && promptEl.value.trim()) || hasImg;
        });
        if (hasContent && typeof xySaveToDraft === 'function') {
            xySaveToDraft();
            if (typeof xyRenderDrafts === 'function') xyRenderDrafts();
        }

        // Navigate to 百变小猿 and create new task with image as ref
        showView('view-xiaoyuan');
        xyReqCounter = 0;
        document.getElementById('xy-req-container').innerHTML = '';
        xyCreateRow('', [imageUrl]);

        // Reset count and style selections
        xySelectedCount = 2;
        document.querySelectorAll('#xy-count-btns .xy-count-btn').forEach(b => {
            const isTwo = b.dataset.count === '2';
            b.classList.toggle('border-blue-500', isTwo);
            b.classList.toggle('text-blue-600', isTwo);
            b.classList.toggle('font-bold', isTwo);
            b.classList.toggle('bg-blue-50', isTwo);
            b.classList.toggle('border-gray-200', !isTwo);
            b.classList.toggle('text-gray-600', !isTwo);
        });
        xySelectedStyle = '';
        document.querySelectorAll('#xy-style-cards .xy-style-card').forEach(c => {
            c.classList.remove('border-blue-500', 'shadow-md');
            c.classList.add('border-transparent');
        });

        if (typeof xyRenderDrafts === 'function') xyRenderDrafts();
    }
}

function downloadGalleryImage(event, url, filename) {
    event.stopPropagation();
    const a = document.createElement('a');
    a.download = filename || 'image.jpg';
    if (url.startsWith('data:')) {
        a.href = url;
        a.click();
    } else {
        fetch(url)
            .then(r => r.blob())
            .then(blob => {
                a.href = URL.createObjectURL(blob);
                a.click();
                URL.revokeObjectURL(a.href);
            })
            .catch(() => showToast('下载失败，请重试'));
    }
}

function renderGalleryPagination(containerId, total, currentPage, totalPages, onPageChange) {
    const container = document.getElementById(containerId);
    if (!container) return;
    container.innerHTML = '';
    if (totalPages <= 1) return;
    const wrapper = document.createElement('div');
    wrapper.className = 'flex items-center gap-2 mt-4';
    const prev = document.createElement('button');
    prev.textContent = '上一页';
    prev.disabled = currentPage <= 1;
    prev.style.cssText = `padding: 4px 12px; border-radius: 6px; border: 1px solid rgba(0,0,0,0.1); background: ${currentPage <= 1 ? '#f6f5f4' : '#ffffff'}; color: ${currentPage <= 1 ? '#a39e98' : '#615d59'}; cursor: ${currentPage <= 1 ? 'default' : 'pointer'}; font-size: 13px; font-weight: 500;`;
    prev.addEventListener('click', () => { if (currentPage > 1) onPageChange(currentPage - 1); });
    const info = document.createElement('span');
    info.textContent = `第 ${currentPage} / ${totalPages} 页（共 ${total} 张）`;
    info.style.cssText = 'color: #a39e98; font-size: 12px; padding: 0 4px;';
    const next = document.createElement('button');
    next.textContent = '下一页';
    next.disabled = currentPage >= totalPages;
    next.style.cssText = `padding: 4px 12px; border-radius: 6px; border: 1px solid rgba(0,0,0,0.1); background: ${currentPage >= totalPages ? '#f6f5f4' : '#ffffff'}; color: ${currentPage >= totalPages ? '#a39e98' : '#615d59'}; cursor: ${currentPage >= totalPages ? 'default' : 'pointer'}; font-size: 13px; font-weight: 500;`;
    next.addEventListener('click', () => { if (currentPage < totalPages) onPageChange(currentPage + 1); });
    wrapper.appendChild(prev);
    wrapper.appendChild(info);
    wrapper.appendChild(next);
    container.appendChild(wrapper);
}

function renderGallery() {
    const grid = document.getElementById('gallery-grid-unified');
    if (!grid) return;
    grid.innerHTML = '';

    // Merge sources based on source filter
    let merged = [];
    if (gallerySourceFilter === 'jiaocai') {
        merged = galleryImages.map(e => Object.assign({}, e, { collection: 'jiaocai' }));
    } else if (gallerySourceFilter === 'biaoqing') {
        merged = galleryImagesBiaoqing.map(e => Object.assign({}, e, { collection: 'biaoqing' }));
    } else if (gallerySourceFilter === 'xiaoyuan') {
        merged = galleryImagesXiaoyuan.map(e => Object.assign({}, e, { collection: 'xiaoyuan' }));
    } else {
        merged = [
            ...galleryImages.map(e => Object.assign({}, e, { collection: 'jiaocai' })),
            ...galleryImagesXiaoyuan.map(e => Object.assign({}, e, { collection: 'xiaoyuan' })),
            ...galleryImagesBiaoqing.map(e => Object.assign({}, e, { collection: 'biaoqing' })),
        ];
        // Sort newest first (by id descending, assuming higher id = newer)
        merged.sort((a, b) => (b.id > a.id ? 1 : b.id < a.id ? -1 : 0));
    }

    // Apply type filter
    if (galleryFilter === 'uploaded') {
        merged = merged.filter(e => e.imageType === 'uploaded');
    } else if (galleryFilter === 'generated') {
        merged = merged.filter(e => e.imageType === 'generated' || !e.imageType);
    }

    // Apply character filter
    if (galleryCharFilter.length > 0) {
        merged = merged.filter(e => {
            const ips = e.characterIps || [];
            // All 百变小猿 images implicitly belong to 小猿
            if (e.collection === 'xiaoyuan' && galleryCharFilter.includes('小猿')) return true;
            return galleryCharFilter.some(f => ips.includes(f));
        });
    }

    // Apply style filter
    if (galleryStyleFilter.length > 0) {
        merged = merged.filter(e => galleryStyleFilter.some(f => (e.styleIps || []).includes(f)));
    }

    if (merged.length === 0) {
        const msg = galleryFilter === 'uploaded'
            ? '暂无上传图片，通过「上传」按钮添加图片后将显示在这里'
            : galleryFilter === 'generated'
            ? '暂无生成图片，完成任务后图片将自动出现在这里'
            : '暂无图片';
        grid.innerHTML = `<div class="col-span-full text-center py-10" style="font-size: 14px; color: #a39e98;">${msg}</div>`;
        renderGalleryPagination('gallery-pagination-unified', 0, 1, 1, () => {});
        return;
    }
    const totalPages = Math.ceil(merged.length / GALLERY_PAGE_SIZE);
    galleryPage = Math.min(galleryPage, totalPages);
    const pageEntries = merged.filter(entry => entry.url && entry.url !== '').slice((galleryPage - 1) * GALLERY_PAGE_SIZE, galleryPage * GALLERY_PAGE_SIZE);
    window._galleryRenderedUrls = pageEntries.map(e => e.url);
    pageEntries.forEach(entry => {
        grid.appendChild(buildGalleryCard(entry, entry.collection));
    });
    renderGalleryPagination('gallery-pagination-unified', merged.length, galleryPage, totalPages, (p) => {
        galleryPage = p;
        renderGallery();
    });
}

// Backward-compat stubs so existing callers still work
function renderGalleryJiaocai() { renderGallery(); }
function renderGalleryBiaoqing() { renderGallery(); }
function renderGalleryXiaoyuan() { renderGallery(); }

/**
 * 从服务器加载所有图库图片，填充本地缓存数组并刷新渲染。
 * 在进入图库页或新增/删除操作后调用。
 */
function loadGalleryFromServer() {
    _updateStyleDropdown();
    // 检查实际 session 状态（不仅依赖 _guestMode 标志，防止状态不同步）
    supabaseClient.auth.getSession().then(({ data: { session } }) => {
        if (!session) {
            // 确实没有 session → 访客模式，只渲染内存数据
            console.log('[Gallery] 无 session，渲染内存数据');
            _guestMode = true;  // 同步修正 _guestMode 状态
            renderGallery();
            return;
        }
        // 有 session → 确保 _guestMode 为 false，从服务端加载
        if (_guestMode) {
            console.warn('[Gallery] 检测到 session 存在但 _guestMode=true，自动修正');
            _guestMode = false;
        }
        console.log('[Gallery] 登录模式，从服务端加载... sub:', session.user?.id);
        // 使用 session 中的 token 直接请求，避免 getSession 缓存问题
        _fetchGalleryDirect(session.access_token);
    });
}

/**
 * 直接使用指定的 access_token 从服务端加载图库。
 * 用于 onAuthStateChange SIGNED_IN 回调中，避免 getSession() 时序竞争。
 * @param {string} accessToken - Supabase 的 access_token
 * @param {boolean} [retried] - 是否为重试（内部使用）
 */
function _fetchGalleryDirect(accessToken, retried) {
    console.log('[Gallery] _fetchGalleryDirect called, hasToken:', !!accessToken, 'retried:', !!retried);
    // 使用原始 fetch 绕过拦截器，手动带 token
    _originalFetch('/api/gallery', {
        headers: { 'Authorization': `Bearer ${accessToken}` }
    })
        .then(async r => {
            console.log('[Gallery] 服务端响应:', r.status);
            if (r.status === 401 && !retried) {
                // Token 无效 → 尝试刷新 session 后重试一次
                console.warn('[Gallery] Token 无效 (401)，尝试刷新 session...');
                const { data, error } = await supabaseClient.auth.refreshSession();
                if (data?.session) {
                    console.log('[Gallery] Session 刷新成功，重试加载...');
                    _fetchGalleryDirect(data.session.access_token, true);
                } else {
                    console.warn('[Gallery] Session 刷新失败，保持当前数据:', error?.message);
                    renderGallery();
                }
                return null;
            }
            if (!r.ok) {
                console.warn('[Gallery] 非 200 响应:', r.status);
                renderGallery();
                return null;
            }
            return r.json();
        })
        .then(items => _applyGalleryData(items))
        .catch(err => {
            console.warn('[Gallery] 请求失败:', err.message);
            renderGallery();
        });
}

function _fetchGalleryWithRetry(retried) {
    fetch('/api/gallery')
        .then(async r => {
            console.log('[Gallery] 服务端响应:', r.status);
            if (r.status === 401 && !retried) {
                // Token 无效 → 尝试刷新 session 后重试一次
                console.warn('[Gallery] Token 无效，尝试刷新 session...');
                const { data, error } = await supabaseClient.auth.refreshSession();
                if (data?.session) {
                    console.log('[Gallery] Session 刷新成功，重试加载...');
                    _fetchGalleryWithRetry(true);
                } else {
                    console.warn('[Gallery] Session 刷新失败，保持当前数据:', error?.message);
                    renderGallery();
                }
                return null;  // 中断当前 Promise 链
            }
            if (!r.ok) {
                console.warn('[Gallery] 非 200 响应，保持当前数据');
                renderGallery();
                return null;
            }
            return r.json();
        })
        .then(items => _applyGalleryData(items))
        .catch(() => {
            // 服务器不可达时保持当前缓存，不清空图库
            renderGallery();
        });
}

/**
 * 将服务端返回的图片数据应用到本地缓存数组并渲染。
 * 供 _fetchGalleryDirect 和 _fetchGalleryWithRetry 共用。
 */
function _applyGalleryData(items) {
    if (!items) return;  // 被 return null 中断
    console.log('[Gallery] 服务端返回图片数:', items.length);
    const serverJiaocai = items.filter(i => i.collection === 'jiaocai');
    const serverBiaoqing = items.filter(i => i.collection === 'biaoqing');
    const serverXiaoyuan = items.filter(i => i.collection === 'xiaoyuan');

    // 保留内存中尚未持久化的临时条目（正在异步上传中的图片）
    const memJiaocai = galleryImages.filter(e => String(e.id).startsWith('mem_'));
    const memBiaoqing = galleryImagesBiaoqing.filter(e => String(e.id).startsWith('mem_'));
    const memXiaoyuan = galleryImagesXiaoyuan.filter(e => String(e.id).startsWith('mem_'));

    galleryImages = [...memJiaocai, ...serverJiaocai];
    galleryImagesBiaoqing = [...memBiaoqing, ...serverBiaoqing];
    galleryImagesXiaoyuan = [...memXiaoyuan, ...serverXiaoyuan];
    console.log('[Gallery] 数据已更新 - jiaocai:', galleryImages.length, 'biaoqing:', galleryImagesBiaoqing.length, 'xiaoyuan:', galleryImagesXiaoyuan.length);
    renderGallery();
}

/**
 * 将一张图片保存到服务器图库。
 * 调用方示例：
 *   addToGallery({
 *     imageData: 'data:image/jpeg;base64,...',  // 或 http URL
 *     prompt: '一只小猫',
 *     generatedAt: '2024-01-01 12:00',
 *     imageType: 'generated'   // 或 'uploaded'
 *   }, 'jiaocai');
 *
 * 返回 Promise<{ id, url, collection, prompt, generatedAt, imageType }>
 */
async function addToGallery(entry, collection) {
    const col = collection || 'jiaocai';
    const generatedAt = entry.generatedAt || new Date().toLocaleString('zh-CN', { hour12: false }).replace(/\//g, '-').slice(0, 16);

    // 第一步：无论登录还是访客，都先存入内存（保证图库页立即可见）
    const memEntry = {
        id: 'mem_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
        collection: col,
        url: entry.url || entry.imageData || '',
        sourceUrl: entry.sourceUrl || entry.url || '',
        prompt: entry.prompt || '',
        generatedAt,
        imageType: entry.imageType || 'generated',
        characterIps: entry.characterIps || [],
        styleIps: entry.styleIps || [],
    };
    if (col === 'biaoqing') {
        galleryImagesBiaoqing.unshift(memEntry);
    } else if (col === 'xiaoyuan') {
        galleryImagesXiaoyuan.unshift(memEntry);
    } else {
        galleryImages.unshift(memEntry);
    }
    renderGallery();

    // 第二步：访客模式到此结束（只存内存，刷新后不保留）
    if (_guestMode) {
        return memEntry;
    }

    // 第三步：登录用户异步持久化到服务端（失败不影响内存中的图片显示）
    const payload = {
        collection: col,
        imageData: entry.url || entry.imageData || '',
        sourceUrl: entry.sourceUrl || entry.url || '',
        prompt: entry.prompt || '',
        generatedAt,
        imageType: entry.imageType || 'generated',
        characterIps: entry.characterIps || [],
        styleIps: entry.styleIps || [],
    };

    const _doPost = async (retried) => {
        try {
            const r = await fetch('/api/gallery', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            if (r.ok) {
                const saved = await r.json();
                // 用服务器返回的稳定 URL 和 ID 替换内存中的临时条目
                memEntry.id = saved.id;
                memEntry.url = saved.url;  // /static/gallery/xxx.jpg 替换 base64
                renderGallery();
            } else if (r.status === 401 && !retried) {
                // Token 无效 → 刷新 session 后重试一次
                console.warn('[Gallery] POST 401，刷新 session 重试...');
                const { data } = await supabaseClient.auth.refreshSession();
                if (data?.session) {
                    await _doPost(true);
                } else {
                    console.warn('[Gallery] Session 刷新失败，图片仅存于内存');
                }
            } else {
                console.warn('[Gallery] 服务端保存失败，图片仅存于内存:', r.status);
            }
        } catch (err) {
            console.warn('[Gallery] 服务端保存异常，图片仅存于内存:', err.message);
        }
    };
    await _doPost(false);
    return memEntry;
}


function handleGalleryUpload(input) {
    const allFiles = Array.from(input.files);
    if (!allFiles.length) return;

    const allowed = ['image/jpeg', 'image/png'];
    const rejected = allFiles.filter(f => !allowed.includes(f.type));
    if (rejected.length) {
        showToast(`仅支持 JPG / PNG 格式，已跳过 ${rejected.length} 个文件`);
    }
    const files = allFiles.filter(f => allowed.includes(f.type));
    if (!files.length) return;

    // Use the current source filter to determine which collection uploads go into
    const collection = (gallerySourceFilter === 'all') ? 'jiaocai' : gallerySourceFilter;

    const timestamp = new Date().toLocaleString('zh-CN', { hour12: false }).replace(/\//g, '-').slice(0, 16);
    let completed = 0;

    files.forEach(file => {
        const reader = new FileReader();
        reader.onload = function(e) {
            addToGallery({
                imageData: e.target.result,
                prompt: file.name,
                generatedAt: timestamp,
                imageType: 'uploaded',
            }, collection)
                .then(() => {
                    completed++;
                    if (completed === files.length) {
                        showToast(files.length === 1 ? '已上传 1 张图片' : `已上传 ${files.length} 张图片`);
                    }
                })
                .catch(err => {
                    console.error('Upload error:', err);
                    showToast(`上传失败: ${err.message || '请重试'}`);
                });
        };
        reader.readAsDataURL(file);
    });

    input.value = ''; // allow re-selecting the same file
}

function showView(viewId) {
    if (viewId !== 'view-gallery' && _isGallerySelectMode) {
        _isGallerySelectMode = false;
        window._isGallerySelectMode = false;
        _selectedGalleryImageIds.clear();
        _updateGallerySelectModeUI();
    }
    ['view-landing', 'view-input', 'view-progress', 'view-gallery', 'view-task-list', 'view-biaoqing', 'view-bq-progress', 'view-xiaoyuan', 'view-xy-progress'].forEach(id => {
        document.getElementById(id).classList.add('hidden');
    });
    document.getElementById(viewId).classList.remove('hidden');
    if (viewId === 'view-gallery') {
        loadGalleryFromServer();
    }
    if (viewId === 'view-task-list') {
        if (typeof loadTaskHistory === 'function') loadTaskHistory();
    }
    const isLanding = viewId === 'view-landing';
    // Allow fan cards to overflow above main into the header area on the landing page.
    // Other views need overflow-y: auto for scrolling, so restore it when navigating away.
    document.querySelector('main').style.overflowY = isLanding ? 'visible' : '';
    document.getElementById('main-navbar').classList.toggle('invisible', isLanding);
    document.getElementById('navbar-handle').classList.toggle('invisible', isLanding);
    document.getElementById('header-title').style.visibility = isLanding ? 'hidden' : 'visible';
    document.body.style.background = isLanding ? '#ffffff' : '#f6f5f4';
    document.querySelectorAll('.nav-link').forEach(link => {
        link.classList.toggle('nav-active', link.dataset.view === viewId);
    });
}

// Navbar auto-hide with pull handle
(function() {
    const navbar = document.getElementById('main-navbar');
    const handle = document.getElementById('navbar-handle');
    const handleIcon = document.getElementById('handle-icon');
    const NAVBAR_W = 192; // w-48 = 192px
    let hideTimer = null;
    let navOpen = false;

    function openNavbar() {
        clearTimeout(hideTimer);
        if (navOpen) return;
        navOpen = true;
        navbar.classList.remove('-translate-x-full');
        handle.style.left = NAVBAR_W + 'px';
        handle.style.opacity = '0';
        handle.style.pointerEvents = 'none';
        handleIcon.textContent = '×';
    }

    function closeNavbar() {
        if (!navOpen) return;
        navOpen = false;
        navbar.classList.add('-translate-x-full');
        handle.style.left = '0px';
        handle.style.opacity = '1';
        handle.style.pointerEvents = '';
        handleIcon.textContent = '+';
    }

    function scheduleHide() {
        hideTimer = setTimeout(closeNavbar, 300);
    }

    handle.addEventListener('click', () => navOpen ? closeNavbar() : openNavbar());
    handle.addEventListener('mouseenter', openNavbar);
    navbar.addEventListener('mouseenter', () => { clearTimeout(hideTimer); openNavbar(); });
    navbar.addEventListener('mouseleave', scheduleHide);
    handle.addEventListener('mouseleave', scheduleHide);
})();

// showGalleryTab kept as stub for any remaining callers; tabs have been merged into unified gallery
function showGalleryTab(_tabId) {
    if (_isGallerySelectMode) {
        _isGallerySelectMode = false;
        window._isGallerySelectMode = false;
        _selectedGalleryImageIds.clear();
        _updateGallerySelectModeUI();
    }
    renderGallery();
}

function toggleGalleryDropdown(id) {
    const container = document.getElementById(id);
    const menu = container.querySelector('.dropdown-menu');
    menu.classList.toggle('hidden');
}

function setGalleryFilter(btn, filter) {
    btn.closest('div').querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    galleryFilter = filter;
    galleryPage = 1;
    renderGallery();
}

document.addEventListener('click', function(e) {
    ['renshe-dropdown-gallery', 'fengge-dropdown-unified'].forEach(function(id) {
        const container = document.getElementById(id);
        if (container && !container.contains(e.target)) {
            const menu = container.querySelector('.dropdown-menu');
            if (menu) menu.classList.add('hidden');
        }
    });
});

// Syncs active/inactive state of the IP filter buttons
function _updateIpFilterBtnState() {
    const hasFilter = galleryCharFilter.length > 0 || galleryStyleFilter.length > 0;
    document.getElementById('ip-all-btn-unified')?.classList.toggle('active', !hasFilter);
    document.getElementById('renshe-btn-unified')?.classList.toggle('active', galleryCharFilter.length > 0);
    document.getElementById('fengge-btn-unified')?.classList.toggle('active', galleryStyleFilter.length > 0);
}

// Called when any 人设参考 checkbox changes
function applyJiaocaiCharFilter() {
    galleryCharFilter = [...document.querySelectorAll('#renshe-dropdown-gallery .renshe-checkbox:checked')].map(cb => cb.value);
    galleryPage = 1;
    _updateIpFilterBtnState();
    renderGallery();
}

// Called when any 风格参考 checkbox changes
function applyGalleryStyleFilter() {
    galleryStyleFilter = [...document.querySelectorAll('#fengge-dropdown-unified-menu .fengge-checkbox:checked')].map(cb => cb.value);
    galleryPage = 1;
    _updateIpFilterBtnState();
    renderGallery();
}

// Called when the "全部" button in the IP filter group is clicked
function clearGalleryIpFilters(_tab) {
    galleryCharFilter = [];
    galleryStyleFilter = [];
    document.querySelectorAll('#renshe-dropdown-gallery .renshe-checkbox').forEach(cb => { cb.checked = false; });
    document.querySelectorAll('#fengge-dropdown-unified-menu .fengge-checkbox').forEach(cb => { cb.checked = false; });
    galleryPage = 1;
    _updateIpFilterBtnState();
    renderGallery();
}

// Called when a 来源 filter button is clicked
function setGallerySourceFilter(btn, source) {
    document.querySelectorAll('#source-all-btn, #source-jiaocai-btn, #source-xiaoyuan-btn, #source-biaoqing-btn')
        .forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    gallerySourceFilter = source;
    galleryPage = 1;
    // Reset style filter since styles differ per source
    galleryStyleFilter = [];
    _updateIpFilterBtnState();
    _updateStyleDropdown();
    renderGallery();
}

// Populates the style dropdown based on the current source filter
function _updateStyleDropdown() {
    const menu = document.getElementById('fengge-dropdown-unified-menu');
    if (!menu) return;
    const stylesBySource = {
        jiaocai: [['线图','线图'],['绘本','绘本'],['写实','写实'],['实景','实景']],
        biaoqing: [['卡通','卡通'],['漫画','漫画'],['3D','3D']],
        xiaoyuan: [['线图','线图'],['绘本','绘本'],['扁平','扁平'],['3D','3D'],['厚涂','厚涂']],
        all: [['线图','线图'],['绘本','绘本'],['写实','写实'],['实景','实景'],
              ['扁平','扁平'],['3D','3D'],['厚涂','厚涂'],['卡通','卡通'],['漫画','漫画']],
    };
    const entries = stylesBySource[gallerySourceFilter] || stylesBySource.all;
    menu.innerHTML = entries.map(([val, label]) =>
        `<label class="flex items-center gap-2 px-4 py-2 cursor-pointer transition" style="font-size: 13px; color: #615d59; white-space: nowrap;" onmouseover="this.style.background='#f6f5f4'" onmouseout="this.style.background=''">
            <input type="checkbox" class="fengge-checkbox" value="${val}" style="accent-color: #0075de;" onchange="applyGalleryStyleFilter()"> ${label}
        </label>`
    ).join('');
}

// ============================================================
// 图库选择模式
// ============================================================

function toggleGallerySelectMode() {
    _isGallerySelectMode = !_isGallerySelectMode;
    window._isGallerySelectMode = _isGallerySelectMode;
    if (!_isGallerySelectMode) {
        _selectedGalleryImageIds.clear();
    }
    _updateGallerySelectModeUI();
    _rerenderCurrentGalleryTab();
}

function _rerenderCurrentGalleryTab() {
    renderGallery();
}

function _updateGallerySelectModeUI() {
    const selectBtn = document.getElementById('gallery-select-btn');
    const selectLabel = document.getElementById('gallery-select-btn-label');
    const batchDeleteBtn = document.getElementById('gallery-batch-delete-btn');
    const batchDownloadBtn = document.getElementById('gallery-batch-download-btn');
    if (!selectBtn) return;

    if (_isGallerySelectMode) {
        selectBtn.style.background = 'rgba(0,0,0,0.1)';
        if (selectLabel) selectLabel.textContent = '取消';
        batchDeleteBtn.classList.remove('hidden');
        batchDeleteBtn.style.display = 'flex';
        batchDownloadBtn.classList.remove('hidden');
        batchDownloadBtn.style.display = 'flex';
        _updateBatchBtnState();
    } else {
        selectBtn.style.background = 'rgba(0,0,0,0.05)';
        if (selectLabel) selectLabel.textContent = '多选';
        batchDeleteBtn.classList.add('hidden');
        batchDeleteBtn.style.display = '';
        batchDownloadBtn.classList.add('hidden');
        batchDownloadBtn.style.display = '';
    }
}

function _updateBatchBtnState() {
    const count = _selectedGalleryImageIds.size;
    const batchDeleteBtn = document.getElementById('gallery-batch-delete-btn');
    const batchDownloadBtn = document.getElementById('gallery-batch-download-btn');
    if (!batchDeleteBtn || !batchDownloadBtn) return;

    if (count > 0) {
        batchDeleteBtn.style.opacity = '1';
        batchDeleteBtn.disabled = false;
        batchDeleteBtn.style.cursor = 'pointer';
        batchDownloadBtn.style.opacity = '1';
        batchDownloadBtn.disabled = false;
        batchDownloadBtn.style.cursor = 'pointer';
    } else {
        batchDeleteBtn.style.opacity = '0.4';
        batchDeleteBtn.disabled = true;
        batchDeleteBtn.style.cursor = 'default';
        batchDownloadBtn.style.opacity = '0.4';
        batchDownloadBtn.disabled = true;
        batchDownloadBtn.style.cursor = 'default';
    }
}

function _applyCardSelectionState(card, isSelected) {
    const circle = card.querySelector('.gallery-card-select-circle');
    const check = card.querySelector('.gallery-card-select-check');
    if (isSelected) {
        card.style.outline = '2.5px solid #0075de';
        card.style.outlineOffset = '0px';
        if (circle) {
            circle.style.background = '#0075de';
            circle.style.borderColor = '#0075de';
        }
        if (check) check.classList.remove('hidden');
    } else {
        card.style.outline = 'none';
        if (circle) {
            circle.style.background = 'rgba(0,0,0,0.3)';
            circle.style.borderColor = 'white';
        }
        if (check) check.classList.add('hidden');
    }
}

function openBatchDeleteGalleryModal() {
    const count = _selectedGalleryImageIds.size;
    if (count === 0) return;
    const countEl = document.getElementById('batchDeleteGalleryCount');
    if (countEl) countEl.textContent = `确定要删除选中的 ${count} 张图片吗？此操作无法撤销。`;
    document.getElementById('batchDeleteGalleryModal').classList.remove('hidden');
}

function closeBatchDeleteGalleryModal() {
    document.getElementById('batchDeleteGalleryModal').classList.add('hidden');
}

async function confirmBatchDeleteGallery() {
    const ids = Array.from(_selectedGalleryImageIds);

    // Local delete — remove from whichever sub-array each image belongs to
    ids.forEach(id => {
        galleryImages = galleryImages.filter(item => String(item.id) !== id);
        galleryImagesBiaoqing = galleryImagesBiaoqing.filter(item => String(item.id) !== id);
        galleryImagesXiaoyuan = galleryImagesXiaoyuan.filter(item => String(item.id) !== id);
    });

    const deletedCount = ids.length;
    _selectedGalleryImageIds.clear();
    _isGallerySelectMode = false;
    window._isGallerySelectMode = false;
    closeBatchDeleteGalleryModal();
    _updateGallerySelectModeUI();
    renderGallery();
    showToast(`已删除 ${deletedCount} 张图片`);

    if (!_guestMode) {
        await Promise.all(ids.map(id =>
            fetch(`/api/gallery/${id}`, { method: 'DELETE' }).catch(() => {})
        ));
    }
}

function openBatchDownloadGalleryModal() {
    const count = _selectedGalleryImageIds.size;
    if (count === 0) return;
    const countEl = document.getElementById('batchDownloadGalleryCount');
    if (countEl) countEl.textContent = `即将下载选中的 ${count} 张图片。`;
    document.getElementById('batchDownloadGalleryModal').classList.remove('hidden');
}

function closeBatchDownloadGalleryModal() {
    document.getElementById('batchDownloadGalleryModal').classList.add('hidden');
}

async function confirmBatchDownloadGallery() {
    const ids = Array.from(_selectedGalleryImageIds);
    const allEntries = [...galleryImages, ...galleryImagesBiaoqing, ...galleryImagesXiaoyuan];
    const entries = allEntries.filter(e => ids.includes(String(e.id)));

    closeBatchDownloadGalleryModal();
    showToast(`开始下载 ${entries.length} 张图片…`);

    for (const entry of entries) {
        const filename = (entry.url.split('/').pop() || 'image.jpg').replace(/\?.*$/, '');
        await _downloadFileSilent(entry.url, filename);
        await new Promise(r => setTimeout(r, 120));
    }

    _selectedGalleryImageIds.clear();
    _isGallerySelectMode = false;
    window._isGallerySelectMode = false;
    _updateGallerySelectModeUI();
    _rerenderCurrentGalleryTab();
}

function _downloadFileSilent(url, filename) {
    return new Promise(resolve => {
        const a = document.createElement('a');
        a.download = filename || 'image.jpg';
        if (url.startsWith('data:')) {
            a.href = url;
            a.click();
            resolve();
        } else {
            fetch(url)
                .then(r => r.blob())
                .then(blob => {
                    a.href = URL.createObjectURL(blob);
                    a.click();
                    URL.revokeObjectURL(a.href);
                    resolve();
                })
                .catch(() => resolve());
        }
    });
}

function showToast(message) {
    const toast = document.createElement('div');
    toast.className = 'fixed bottom-4 right-6 fade-enter';
    toast.style.cssText = 'background: #1aae39; color: #ffffff; padding: 8px 16px; border-radius: 10px; font-size: 14px; font-weight: 500; box-shadow: rgba(0,0,0,0.04) 0px 4px 18px, rgba(0,0,0,0.027) 0px 2.025px 7.85px; z-index: 9999;';
    toast.innerText = message;
    document.body.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transition = 'opacity 0.5s ease-out';
        setTimeout(() => toast.remove(), 500);
    }, 2000);
}
