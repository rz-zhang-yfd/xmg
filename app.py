"""
AI 小美工来喽 - Web 服务器 (前后端连接桥梁)
负责启动网页，并处理前端发来的生成请求与进度查询。
"""

from flask import Flask, render_template, request, jsonify
import threading
import sqlite3
import base64
import json
import os
import uuid
from datetime import datetime
import jwt as pyjwt
import requests as _requests
from task_manager import TaskManager
from test_api import parse_text_with_ai, analyze_image_with_ai, analyze_identity_with_ai

app = Flask(__name__)

# 实例化全局的大堂经理（任务排队机）
manager = TaskManager()

# 图库持久化存储配置
GALLERY_DIR = os.path.join(os.path.dirname(__file__), 'static', 'gallery')
DB_PATH = os.path.join(os.path.dirname(__file__), 'gallery.db')

# Supabase JWT 验证
SUPABASE_JWT_SECRET = os.getenv('SUPABASE_JWT_SECRET', 'LqvnKjRYP5yUlnUHBXCEF22vjWJWzLtsxgSmOaHXzEO0UArSBLeMBIc5OSgici42b+pquMHNejSBkRViTqxJcQ==')
SUPABASE_URL = os.getenv('SUPABASE_URL', 'https://zzfvzsttzbgofitexhpk.supabase.co')
ALLOW_INSECURE_JWT_FALLBACK = os.getenv('ALLOW_INSECURE_JWT_FALLBACK', 'true').lower() in ('1', 'true', 'yes')


def _decode_supabase_token(token):
    """验证 Supabase JWT。
    始终优先用项目 JWT secret（HS256）验证 —— Supabase auth token 总是
    支持 HS256 验签，即使 JWKS 端点同时发布了 ES256 公钥。
    只有在 HS256 明确失败时才 fallback 到 JWKS（带超时保护）。
    """
    # 第一优先：HS256（项目 JWT secret，最快且最可靠）
    try:
        return pyjwt.decode(
            token,
            SUPABASE_JWT_SECRET,
            algorithms=['HS256'],
            options={"verify_aud": False},
        )
    except pyjwt.exceptions.InvalidSignatureError:
        pass  # 签名不匹配 → 可能是 ES256/RS256 token，继续尝试 JWKS
    except pyjwt.exceptions.DecodeError:
        pass  # header 声明的 alg 与 HS256 不兼容 → 尝试 JWKS

    # 第二优先：按 header 中声明的算法通过 JWKS 验签（带超时保护）
    unverified_header = pyjwt.get_unverified_header(token)
    alg = (unverified_header.get('alg', 'HS256') or 'HS256').upper()
    try:
        import signal
        def _timeout_handler(signum, frame):
            raise TimeoutError('JWKS fetch timeout')
        old_handler = signal.signal(signal.SIGALRM, _timeout_handler)
        signal.alarm(5)  # 5 秒超时
        try:
            jwks_url = f"{SUPABASE_URL.rstrip('/')}/auth/v1/.well-known/jwks.json"
            jwk_client = pyjwt.PyJWKClient(jwks_url)
            signing_key = jwk_client.get_signing_key_from_jwt(token)
            result = pyjwt.decode(
                token,
                signing_key.key,
                algorithms=[alg],
                options={"verify_aud": False},
            )
            return result
        finally:
            signal.alarm(0)
            signal.signal(signal.SIGALRM, old_handler)
    except Exception as e:
        print(f'[DEBUG] JWKS verification failed: {e}')
        raise


def _decode_without_signature_check(token):
    """开发环境兜底：不验签，仅校验基础 claims。"""
    payload = pyjwt.decode(
        token,
        options={
            "verify_signature": False,
            "verify_aud": False,
            "verify_exp": True,
        },
    )
    if not payload.get('sub'):
        raise ValueError('JWT 缺少 sub')
    return payload


def get_current_user():
    """从 Authorization 头中提取并验证 Supabase JWT，返回 user_id 或 None。"""
    auth_header = request.headers.get('Authorization', '') or request.headers.get('authorization', '')
    if not auth_header.startswith('Bearer '):
        auth_header = request.headers.get('X-Access-Token', '') or request.args.get('access_token', '')
    if not auth_header.startswith('Bearer '):
        return None
    token = auth_header[7:]
    try:
        payload = _decode_supabase_token(token)
        return payload.get('sub')
    except Exception as e:
        if ALLOW_INSECURE_JWT_FALLBACK:
            try:
                payload = _decode_without_signature_check(token)
                print('[DEBUG] JWT strict verify failed, fallback accepted')
                return payload.get('sub')
            except Exception as fallback_e:
                e = fallback_e
        try:
            header = pyjwt.get_unverified_header(token)
            alg = header.get('alg')
            # 打印 token 的 payload 信息（不含签名）来帮助调试
            import json as _json
            parts = token.split('.')
            if len(parts) >= 2:
                import base64 as _b64
                padded = parts[1] + '=' * (4 - len(parts[1]) % 4)
                payload_info = _json.loads(_b64.urlsafe_b64decode(padded))
                print(f"[DEBUG] JWT payload sub={payload_info.get('sub')}, exp={payload_info.get('exp')}, role={payload_info.get('role')}")
        except Exception:
            alg = 'unknown'
        print(f"[DEBUG] JWT validation failed (alg={alg}): {e}")
        return None


def init_db():
    """初始化 SQLite 数据库和图库文件夹"""
    os.makedirs(GALLERY_DIR, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.execute('''
        CREATE TABLE IF NOT EXISTS gallery_images (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            collection  TEXT    NOT NULL DEFAULT 'jiaocai',
            filename    TEXT    NOT NULL,
            prompt      TEXT    DEFAULT '',
            generated_at TEXT   DEFAULT '',
            image_type  TEXT    DEFAULT 'generated',
            created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    ''')
    # 迁移：为现有表添加缺失列（已存在则跳过）
    for col_def in [
        'ALTER TABLE gallery_images ADD COLUMN user_id TEXT DEFAULT NULL',
        "ALTER TABLE gallery_images ADD COLUMN character_ips TEXT DEFAULT '[]'",
        "ALTER TABLE gallery_images ADD COLUMN style_ips TEXT DEFAULT '[]'",
        'ALTER TABLE gallery_images ADD COLUMN source_url TEXT DEFAULT NULL',
    ]:
        try:
            conn.execute(col_def)
        except sqlite3.OperationalError:
            pass  # 列已存在

    # 任务历史表
    conn.execute('''
        CREATE TABLE IF NOT EXISTS task_batches (
            id                    INTEGER PRIMARY KEY AUTOINCREMENT,
            batch_id              INTEGER NOT NULL,
            user_id               TEXT    NOT NULL,
            category              TEXT    DEFAULT '教材插画',
            status                TEXT    DEFAULT '进行中',
            tasks_json            TEXT    DEFAULT '[]',
            result_snapshots_json TEXT    DEFAULT '[]',
            progress_pct          INTEGER DEFAULT 0,
            completed_count       INTEGER DEFAULT 0,
            total_count           INTEGER DEFAULT 0,
            created_at            TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at            TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(batch_id, user_id)
        )
    ''')
    conn.commit()
    conn.close()


def _ensure_task_batches_table(conn):
    """确保 task_batches 表存在（兼容未重启的旧进程）"""
    conn.execute('''
        CREATE TABLE IF NOT EXISTS task_batches (
            id                    INTEGER PRIMARY KEY AUTOINCREMENT,
            batch_id              INTEGER NOT NULL,
            user_id               TEXT    NOT NULL,
            category              TEXT    DEFAULT '教材插画',
            status                TEXT    DEFAULT '进行中',
            tasks_json            TEXT    DEFAULT '[]',
            result_snapshots_json TEXT    DEFAULT '[]',
            progress_pct          INTEGER DEFAULT 0,
            completed_count       INTEGER DEFAULT 0,
            total_count           INTEGER DEFAULT 0,
            created_at            TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at            TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(batch_id, user_id)
        )
    ''')


def _save_task_batch(batch_id, user_id, category, tasks):
    """在任务开始时插入或更新任务批次记录"""
    conn = sqlite3.connect(DB_PATH)
    _ensure_task_batches_table(conn)
    conn.execute('''
        INSERT INTO task_batches (batch_id, user_id, category, status, tasks_json, total_count)
        VALUES (?, ?, ?, '进行中', ?, ?)
        ON CONFLICT(batch_id, user_id) DO UPDATE SET
            category=excluded.category,
            status='进行中',
            tasks_json=excluded.tasks_json,
            total_count=excluded.total_count,
            result_snapshots_json='[]',
            completed_count=0,
            progress_pct=0,
            updated_at=CURRENT_TIMESTAMP
    ''', (batch_id, user_id, category, json.dumps(tasks), len(tasks)))
    conn.commit()
    conn.close()


def _category_to_collection(category):
    if category == '百变小猿':
        return 'xiaoyuan'
    if (category or '').startswith('表情动态'):
        return 'biaoqing'
    return 'jiaocai'


def _persist_generated_image(
    user_id,
    collection,
    image_url,
    prompt='',
    generated_at=None,
    character_ips=None,
    style_ips=None,
):
    """将生成结果图持久化到图库（带 source_url 去重）。"""
    if not image_url or image_url == 'failed':
        return None

    generated_at = generated_at or datetime.now().strftime('%Y-%m-%d %H:%M')
    character_ips = character_ips or []
    style_ips = style_ips or []

    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        existed = conn.execute(
            'SELECT * FROM gallery_images WHERE user_id = ? AND source_url = ? ORDER BY id DESC LIMIT 1',
            (user_id, image_url)
        ).fetchone()
        if existed:
            return existed['id']

        if image_url.startswith('/static/gallery/'):
            filename = image_url.split('/')[-1]
        elif image_url.startswith('http'):
            from urllib.parse import urlparse
            import urllib.request

            parsed = urlparse(image_url)
            ext = os.path.splitext(parsed.path)[1].lower()
            if ext not in ('.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'):
                ext = '.jpg'
            filename = f'{uuid.uuid4().hex}{ext}'
            filepath = os.path.join(GALLERY_DIR, filename)
            urllib.request.urlretrieve(image_url, filepath)
        else:
            return None

        cursor = conn.execute(
            'INSERT INTO gallery_images (collection, filename, prompt, generated_at, image_type, user_id, character_ips, style_ips, source_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            (
                collection,
                filename,
                prompt,
                generated_at,
                'generated',
                user_id,
                json.dumps(character_ips),
                json.dumps(style_ips),
                image_url,
            )
        )
        conn.commit()
        return cursor.lastrowid
    finally:
        conn.close()


def _sync_batch_results_to_gallery(user_id, batch_row):
    """将一个 task_batches 记录中的结果图补同步到图库（幂等）。"""
    category = batch_row['category']
    collection = _category_to_collection(category)
    tasks = json.loads(batch_row['tasks_json'] or '[]')
    snaps = json.loads(batch_row['result_snapshots_json'] or '[]')
    task_map = {int(t.get('task_id', 0)): t for t in tasks}
    synced = 0

    for snap in snaps:
        task_id = int(snap.get('task_id', 0) or 0)
        task = task_map.get(task_id, {})
        prompt = task.get('prompt') or task.get('user_prompt') or ''
        character_ips = task.get('character_ip_names') or []
        style_ips = task.get('style_ip_names') or []
        for image_url in (snap.get('result_urls') or []):
            if not image_url or image_url == 'failed':
                continue
            try:
                _persist_generated_image(
                    user_id=user_id,
                    collection=collection,
                    image_url=image_url,
                    prompt=prompt,
                    character_ips=character_ips,
                    style_ips=style_ips,
                )
                synced += 1
            except Exception as e:
                print(f'[GallerySync] batch={batch_row["batch_id"]} task={task_id} sync failed: {e}')

    return synced


def _make_batch_callback(batch_id, user_id):
    """返回一个回调函数，当某任务完成时更新 DB 中的批次记录"""
    def callback(completed_task):
        try:
            conn = sqlite3.connect(DB_PATH)
            conn.row_factory = sqlite3.Row
            _ensure_task_batches_table(conn)
            conn.commit()
            row = conn.execute(
                'SELECT * FROM task_batches WHERE batch_id=? AND user_id=?',
                (batch_id, user_id)
            ).fetchone()
            if row:
                snapshots = json.loads(row['result_snapshots_json'] or '[]')
                task_id = completed_task.get('task_id')
                snap = {
                    'task_id': task_id,
                    'result_urls': completed_task.get('result_urls', []),
                    'status': completed_task.get('status', '')
                }
                idx = next((i for i, s in enumerate(snapshots) if s.get('task_id') == task_id), None)
                if idx is not None:
                    snapshots[idx] = snap
                else:
                    snapshots.append(snap)
                completed_count = len(snapshots)
                total_count = row['total_count'] or 0
                pct = int(completed_count / total_count * 100) if total_count > 0 else 0
                status = '已完成' if completed_count >= total_count else '进行中'
                conn.execute('''
                    UPDATE task_batches
                    SET result_snapshots_json=?, completed_count=?, progress_pct=?, status=?, updated_at=CURRENT_TIMESTAMP
                    WHERE batch_id=? AND user_id=?
                ''', (json.dumps(snapshots), completed_count, pct, status, batch_id, user_id))
                conn.commit()

                # 后端即时同步到图库：即使用户已登出，也能在完成时落库。
                batch_row = conn.execute(
                    'SELECT * FROM task_batches WHERE batch_id=? AND user_id=?',
                    (batch_id, user_id)
                ).fetchone()
                if batch_row:
                    _sync_batch_results_to_gallery(user_id, batch_row)
        except Exception as e:
            print(f'[DB] 批次{batch_id}更新失败: {e}')
        finally:
            try:
                conn.close()
            except Exception:
                pass
    return callback


# 1. 访问首页时，把网页发送给用户的浏览器
@app.route('/')
def home():
    return render_template('index.html')


# 2. 接收前端点击"开始生成"发来的任务数据
@app.route('/api/generate', methods=['POST'])
def generate():
    data = request.json
    tasks = data.get('tasks', [])
    batch_id = data.get('batch_id', 0)
    category = data.get('category', '教材插画')
    user_id = get_current_user()
    callback = None
    if user_id:
        try:
            _save_task_batch(batch_id, user_id, category, tasks)
            callback = _make_batch_callback(batch_id, user_id)
        except Exception as e:
            print(f'[DB] 批次{batch_id}保存失败（不影响生成）: {e}')
    manager.add_tasks(tasks, batch_id=batch_id, on_task_complete=callback)
    threading.Thread(target=manager.run_queue, args=("flash",), daemon=True).start()
    return jsonify({"message": "任务已开始生成"})


# 3. 前端每隔 2 秒来这里问一次："经理，进度怎么样了？"
@app.route('/api/status', methods=['GET'])
def status():
    batch_id = request.args.get('batch_id', type=int, default=None)
    with manager._lock:
        completed_list = list(manager.completed_list)

    if batch_id is not None:
        total = manager.batch_totals.get(batch_id, 0)
        batch_completed = [t for t in completed_list if t.get('batch_id') == batch_id]
        completed = len(batch_completed)
        results = sorted(batch_completed, key=lambda x: x.get('task_id', 0))
    else:
        total = sum(manager.batch_totals.values()) if manager.batch_totals else 0
        completed = len(completed_list)
        results = sorted(completed_list, key=lambda x: x.get('task_id', 0))

    return jsonify({
        "total": total,
        "completed": completed,
        "results": results
    })


@app.route('/api/pause', methods=['POST'])
def pause_task():
    batch_id = request.json.get('batch_id')
    if batch_id is None:
        return jsonify({"error": "batch_id required"}), 400
    manager.pause_batch(int(batch_id))
    user_id = get_current_user()
    if user_id:
        try:
            conn = sqlite3.connect(DB_PATH)
            conn.execute(
                "UPDATE task_batches SET status='已暂停', updated_at=CURRENT_TIMESTAMP WHERE batch_id=? AND user_id=?",
                (int(batch_id), user_id)
            )
            conn.commit()
            conn.close()
        except Exception as e:
            print(f'[DB] pause更新失败: {e}')
    return jsonify({"message": f"批次{batch_id}已暂停"})


@app.route('/api/resume', methods=['POST'])
def resume_task():
    data = request.json
    batch_id = data.get('batch_id')
    tasks = data.get('tasks', [])
    if batch_id is None:
        return jsonify({"error": "batch_id required"}), 400
    user_id = get_current_user()
    callback = None
    if user_id:
        callback = _make_batch_callback(int(batch_id), user_id)
        try:
            conn = sqlite3.connect(DB_PATH)
            conn.execute(
                "UPDATE task_batches SET status='进行中', updated_at=CURRENT_TIMESTAMP WHERE batch_id=? AND user_id=?",
                (int(batch_id), user_id)
            )
            conn.commit()
            conn.close()
        except Exception as e:
            print(f'[DB] resume更新失败: {e}')
    manager.add_tasks(tasks, batch_id=int(batch_id), on_task_complete=callback)
    threading.Thread(target=manager.run_queue, args=("flash",), daemon=True).start()
    return jsonify({"message": f"批次{batch_id}已恢复入队"})


@app.route('/api/task-history', methods=['GET'])
def get_task_history():
    """返回当前登录用户的全部任务批次历史"""
    user_id = get_current_user()
    if not user_id:
        return jsonify({'error': '未登录'}), 401
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    _ensure_task_batches_table(conn)
    conn.commit()
    rows = conn.execute(
        'SELECT * FROM task_batches WHERE user_id=? ORDER BY created_at DESC LIMIT 200',
        (user_id,)
    ).fetchall()
    conn.close()
    result = []
    for row in rows:
        result.append({
            'batch_id': row['batch_id'],
            'category': row['category'],
            'status': row['status'],
            'tasks': json.loads(row['tasks_json'] or '[]'),
            'resultSnapshots': json.loads(row['result_snapshots_json'] or '[]'),
            'progressPct': row['progress_pct'],
            'completedCount': row['completed_count'],
            'totalCount': row['total_count'],
            'createdAt': row['created_at'],
        })
    return jsonify(result)


@app.route('/api/task-history/sync-gallery', methods=['POST'])
def sync_task_history_to_gallery():
    """按当前用户的任务历史批量补同步生成图到图库（幂等）。"""
    user_id = get_current_user()
    if not user_id:
        return jsonify({'error': '未登录'}), 401
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    _ensure_task_batches_table(conn)
    conn.commit()
    rows = conn.execute(
        'SELECT * FROM task_batches WHERE user_id=? ORDER BY created_at DESC LIMIT 500',
        (user_id,)
    ).fetchall()
    conn.close()

    synced = 0
    for row in rows:
        try:
            synced += _sync_batch_results_to_gallery(user_id, row)
        except Exception as e:
            print(f'[GallerySync] history batch={row["batch_id"]} failed: {e}')
    return jsonify({'success': True, 'syncedCount': synced})


@app.route('/api/task-next-batch-id', methods=['GET'])
def get_next_task_batch_id():
    """返回当前登录用户可用的下一个 batch_id，避免前端编号冲突覆盖历史。"""
    user_id = get_current_user()
    if not user_id:
        return jsonify({'error': '未登录'}), 401
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    _ensure_task_batches_table(conn)
    conn.commit()
    row = conn.execute(
        'SELECT COALESCE(MAX(batch_id), 0) AS max_batch_id FROM task_batches WHERE user_id=?',
        (user_id,)
    ).fetchone()
    conn.close()
    next_batch_id = int((row['max_batch_id'] if row else 0) or 0) + 1
    return jsonify({'nextBatchId': next_batch_id})


@app.route('/api/task-batch', methods=['POST'])
def save_task_batch_endpoint():
    """前端主动保存/更新任务批次记录（镜像图库保存方式）"""
    user_id = get_current_user()
    if not user_id:
        return jsonify({'error': '未登录'}), 401
    data = request.json or {}
    batch_id = data.get('batchId')
    if batch_id is None:
        return jsonify({'error': 'batchId required'}), 400
    category           = data.get('category', '教材插画')
    status             = data.get('status', '进行中')
    tasks              = data.get('tasks', [])
    result_snapshots   = data.get('resultSnapshots', [])
    progress_pct       = int(data.get('progressPct', 0))
    created_at_ms      = data.get('createdAtMs')
    total_count        = len(tasks)
    completed_count    = len([s for s in result_snapshots if s.get('result_urls')])

    conn = sqlite3.connect(DB_PATH)
    try:
        _ensure_task_batches_table(conn)
        # Derive a stable created_at from the frontend timestamp so the
        # row keeps its original creation time even on subsequent upserts.
        if created_at_ms:
            created_at = datetime.fromtimestamp(created_at_ms / 1000).strftime('%Y-%m-%d %H:%M:%S')
        else:
            created_at = datetime.now().strftime('%Y-%m-%d %H:%M:%S')

        conn.execute('''
            INSERT INTO task_batches
                (batch_id, user_id, category, status, tasks_json,
                 result_snapshots_json, progress_pct, completed_count, total_count, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(batch_id, user_id) DO UPDATE SET
                status               = excluded.status,
                tasks_json           = excluded.tasks_json,
                result_snapshots_json= excluded.result_snapshots_json,
                progress_pct         = excluded.progress_pct,
                completed_count      = excluded.completed_count,
                total_count          = excluded.total_count,
                updated_at           = CURRENT_TIMESTAMP
        ''', (batch_id, user_id, category, status,
              json.dumps(tasks), json.dumps(result_snapshots),
              progress_pct, completed_count, total_count, created_at))
        conn.commit()
    except Exception as e:
        conn.close()
        print(f'[DB] save_task_batch_endpoint 失败: {e}')
        return jsonify({'error': str(e)}), 500
    conn.close()
    return jsonify({'success': True})


@app.route('/api/task-batch/<int:batch_id>', methods=['DELETE'])
def delete_task_batch_endpoint(batch_id):
    """前端删除任务批次记录"""
    user_id = get_current_user()
    if not user_id:
        return jsonify({'error': '未登录'}), 401
    conn = sqlite3.connect(DB_PATH)
    try:
        _ensure_task_batches_table(conn)
        conn.execute(
            'DELETE FROM task_batches WHERE batch_id=? AND user_id=?',
            (batch_id, user_id)
        )
        conn.commit()
    except Exception as e:
        conn.close()
        return jsonify({'error': str(e)}), 500
    conn.close()
    return jsonify({'success': True})


@app.route('/api/system-ip-image', methods=['POST'])
def upload_system_ip_image():
    """保存系统默认IP图片到本地 static/images/system_ips/ 目录"""
    data = request.json
    image_data = data.get('image_data', '')
    ip_name = data.get('ip_name', '')
    if not ip_name or not image_data:
        return jsonify({"error": "缺少参数"}), 400
    if ',' in image_data:
        image_data = image_data.split(',')[1]
    safe_name = ''.join(c for c in ip_name if c not in r'/\:*?"<>|')
    if not safe_name:
        return jsonify({"error": "无效的IP名称"}), 400
    save_dir = os.path.join(os.path.dirname(__file__), 'static', 'images', 'system_ips')
    os.makedirs(save_dir, exist_ok=True)
    file_path = os.path.join(save_dir, f'{safe_name}.png')
    with open(file_path, 'wb') as f:
        f.write(base64.b64decode(image_data))
    from urllib.parse import quote
    encoded_name = quote(f'{safe_name}.png')
    return jsonify({"url": f"/static/images/system_ips/{encoded_name}", "message": "保存成功"})


@app.route('/api/ai-parse', methods=['POST'])
def ai_parse():
    """调用文本大模型，将用户需求扩写为高质量绘画提示词"""
    data = request.json
    text = (data.get('text') or '').strip()
    mode = (data.get('mode') or 'default').strip()
    if not text:
        return jsonify({"error": "文本不能为空"}), 400
    result = parse_text_with_ai(text, mode=mode)
    return jsonify(result)


@app.route('/api/analyze-image', methods=['POST'])
def analyze_image():
    """分析参考图中的服装、配饰等外在元素，供形象生成参考。"""
    data = request.json or {}
    image = (data.get('image') or '').strip()
    if not image:
        return jsonify({"success": False, "error": "图片不能为空"}), 400
    result = analyze_image_with_ai(image)
    if result.get('success'):
        return jsonify({"success": True, "analysis": result.get('result', '')})
    return jsonify({"success": False, "error": result.get('error', '分析失败')}), 500


@app.route('/api/analyze-identity', methods=['POST'])
def analyze_identity():
    """分析真人主图外貌关键词，回填到自定义提示词。"""
    data = request.json or {}
    image = (data.get('image') or '').strip()
    if not image:
        return jsonify({"success": False, "error": "图片不能为空"}), 400
    result = analyze_identity_with_ai(image)
    if result.get('success'):
        return jsonify({"success": True, "analysis": result.get('result', '')})
    return jsonify({"success": False, "error": result.get('error', '分析失败')}), 500


@app.route('/api/generate-emoji', methods=['POST'])
def generate_emoji():
    """表情动态模块的生成接口，支持 avatar/sticker/gif 三种模式"""
    data = request.json
    tasks = data.get('tasks', [])
    batch_id = data.get('batch_id', 0)
    mode = data.get('mode', 'avatar')  # avatar | sticker | gif
    model_type = (data.get('model_type') or 'flash').strip().lower()
    if model_type not in ('flash', 'pro'):
        model_type = 'flash'
    category = data.get('category', '表情动态')
    user_id = get_current_user()
    callback = None
    if user_id:
        try:
            _save_task_batch(batch_id, user_id, category, tasks)
            callback = _make_batch_callback(batch_id, user_id)
        except Exception as e:
            print(f'[DB] 表情批次{batch_id}保存失败（不影响生成）: {e}')
    manager.add_tasks(tasks, batch_id=batch_id, on_task_complete=callback)
    threading.Thread(target=manager.run_queue, args=(model_type,), daemon=True).start()
    return jsonify({"message": "表情任务已开始生成"})


# 4. 获取图库中所有图片（按加入时间倒序）
@app.route('/api/gallery', methods=['GET'])
def get_gallery():
    user_id = get_current_user()
    auth_header = request.headers.get('Authorization', '') or request.headers.get('authorization', '')
    has_token = auth_header.startswith('Bearer ') and len(auth_header) > 20
    print(f"[Gallery GET] user_id={user_id}, has_token={has_token}")
    if not user_id:
        if has_token:
            # 有 token 但验证失败 → 返回 401，前端可以区分"未登录"和"token 无效"
            return jsonify({'error': 'token_invalid'}), 401
        return jsonify([])  # 无 token（访客）→ 返回空列表
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    rows = conn.execute(
        'SELECT * FROM gallery_images WHERE user_id = ? ORDER BY created_at DESC',
        (user_id,)
    ).fetchall()
    conn.close()
    items = []
    for row in rows:
        filepath = os.path.join(GALLERY_DIR, row['filename'])
        if not os.path.exists(filepath):
            continue  # 文件已被手动删除，跳过
        items.append({
            'id': row['id'],
            'collection': row['collection'],
            'url': f'/static/gallery/{row["filename"]}',
            'prompt': row['prompt'],
            'generatedAt': row['generated_at'],
            'imageType': row['image_type'],
            'sourceUrl': row['source_url'],
            'characterIps': json.loads(row['character_ips'] or '[]'),
            'styleIps': json.loads(row['style_ips'] or '[]'),
        })
    return jsonify(items)


# 5. 将一张图片保存到图库
@app.route('/api/gallery', methods=['POST'])
def add_to_gallery():
    user_id = get_current_user()
    if not user_id:
        return jsonify({'error': '未登录'}), 401
    data = request.json or {}
    collection    = data.get('collection', 'jiaocai')
    image_data    = data.get('imageData', '')   # base64 data URL 或 http URL
    prompt        = data.get('prompt', '')
    generated_at  = data.get('generatedAt', datetime.now().strftime('%Y-%m-%d %H:%M'))
    image_type    = data.get('imageType', 'generated')
    source_url    = (data.get('sourceUrl') or '').strip()
    character_ips = json.dumps(data.get('characterIps') or [])
    style_ips     = json.dumps(data.get('styleIps') or [])

    if not image_data:
        return jsonify({'error': '缺少图片数据'}), 400

    # 若前端未显式传 sourceUrl，则对 URL 型图片自动补齐去重键
    if not source_url and (image_data.startswith('http') or image_data.startswith('/static/gallery/')):
        source_url = image_data

    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row

    # 去重：同一用户同一 source_url 只保存一次，避免补偿同步时重复入库
    if source_url:
        existed = conn.execute(
            'SELECT * FROM gallery_images WHERE user_id = ? AND source_url = ? ORDER BY id DESC LIMIT 1',
            (user_id, source_url)
        ).fetchone()
        if existed:
            conn.close()
            return jsonify({
                'id': existed['id'],
                'collection': existed['collection'],
                'url': f'/static/gallery/{existed["filename"]}',
                'prompt': existed['prompt'],
                'generatedAt': existed['generated_at'],
                'imageType': existed['image_type'],
                'sourceUrl': existed['source_url'],
                'characterIps': json.loads(existed['character_ips'] or '[]'),
                'styleIps': json.loads(existed['style_ips'] or '[]'),
            })

    # 已经是本站 /static/gallery/ 路径，无需重复保存
    if image_data.startswith('/static/gallery/'):
        filename = image_data.split('/')[-1]
    elif image_data.startswith('data:'):
        # base64 data URL → 写入文件
        try:
            header, b64 = image_data.split(',', 1)
            ext = 'png' if 'png' in header else 'jpg'
            filename = f'{uuid.uuid4().hex}.{ext}'
            filepath = os.path.join(GALLERY_DIR, filename)
            with open(filepath, 'wb') as f:
                f.write(base64.b64decode(b64))
        except Exception as e:
            return jsonify({'error': f'图片解码失败: {e}'}), 400
    elif image_data.startswith('http'):
        # 外部 URL → 下载后保存
        try:
            import urllib.request
            filename = f'{uuid.uuid4().hex}.jpg'
            filepath = os.path.join(GALLERY_DIR, filename)
            urllib.request.urlretrieve(image_data, filepath)
        except Exception as e:
            return jsonify({'error': f'图片下载失败: {e}'}), 400
    else:
        return jsonify({'error': '不支持的图片格式'}), 400

    cursor = conn.execute(
        'INSERT INTO gallery_images (collection, filename, prompt, generated_at, image_type, user_id, character_ips, style_ips, source_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        (collection, filename, prompt, generated_at, image_type, user_id, character_ips, style_ips, source_url or None)
    )
    row_id = cursor.lastrowid
    conn.commit()
    conn.close()

    return jsonify({
        'id': row_id,
        'collection': collection,
        'url': f'/static/gallery/{filename}',
        'prompt': prompt,
        'generatedAt': generated_at,
        'imageType': image_type,
        'sourceUrl': source_url or None,
        'characterIps': json.loads(character_ips),
        'styleIps': json.loads(style_ips),
    })


# 6. 从图库删除一张图片（同时删文件和数据库记录）
@app.route('/api/gallery/<int:image_id>', methods=['DELETE'])
def delete_from_gallery(image_id):
    user_id = get_current_user()
    if not user_id:
        return jsonify({'error': '未登录'}), 401
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    row = conn.execute(
        'SELECT * FROM gallery_images WHERE id = ? AND user_id = ?',
        (image_id, user_id)
    ).fetchone()
    if row:
        filepath = os.path.join(GALLERY_DIR, row['filename'])
        if os.path.exists(filepath):
            os.remove(filepath)
        conn.execute('DELETE FROM gallery_images WHERE id = ? AND user_id = ?', (image_id, user_id))
        conn.commit()
    conn.close()
    return jsonify({'success': True})


@app.route('/api/gallery/collection/<collection>', methods=['DELETE'])
def clear_gallery_collection(collection):
    if collection not in ('jiaocai', 'biaoqing', 'xiaoyuan'):
        return jsonify({'error': '无效分类'}), 400
    user_id = get_current_user()
    if not user_id:
        return jsonify({'error': '未登录'}), 401
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    rows = conn.execute(
        'SELECT filename FROM gallery_images WHERE collection = ? AND user_id = ?',
        (collection, user_id)
    ).fetchall()
    for row in rows:
        filepath = os.path.join(GALLERY_DIR, row['filename'])
        if os.path.exists(filepath):
            os.remove(filepath)
    conn.execute('DELETE FROM gallery_images WHERE collection = ? AND user_id = ?', (collection, user_id))
    conn.commit()
    conn.close()
    return jsonify({'success': True})


# 石墨内置 API Key（已清除，如需填写请在此处设置）
_SHIMO_DEFAULT_API_KEY = ''

import re as _re_shimo
from urllib.parse import quote as _urlquote


def _css_px(style, prop):
    """从 CSS style 字符串提取属性的 px 数值，返回 float 或 None。"""
    m = _re_shimo.search(rf'(?:^|;)\s*{prop}\s*:\s*(-?\d+(?:\.\d+)?)\s*px', style, _re_shimo.IGNORECASE)
    return float(m.group(1)) if m else None


def _parse_html_row_images(html_text, data_start_row=4):
    """
    解析 Shimo HTML 导出，构建 {数据行索引(0-based): image_url} 映射。

    策略 A：CSS 绝对定位（top/left px）
    策略 B：HTML 表格结构（图片在 <td> 里）
    """
    html_sample = html_text[:2000]
    row_images = {}
    seen_urls = set()

    positioned = []

    div_re = _re_shimo.compile(
        r'<div[^>]+style=["\']([^"\']*)["\'][^>]*>'
        r'(?:(?!</div>).){0,600}?'
        r'<img[^>]+src=["\']([^"\']+)["\']',
        _re_shimo.DOTALL | _re_shimo.IGNORECASE,
    )
    for m in div_re.finditer(html_text):
        style, url = m.group(1), m.group(2)
        top = _css_px(style, 'top')
        left = _css_px(style, 'left')
        if top is not None and url not in seen_urls:
            seen_urls.add(url)
            positioned.append((top, left or 0.0, url))

    img_style_re = _re_shimo.compile(
        r'<img[^>]+src=["\']([^"\']+)["\'][^>]*style=["\']([^"\']*)["\']'
        r'|<img[^>]+style=["\']([^"\']*)["\'][^>]*src=["\']([^"\']+)["\']',
        _re_shimo.IGNORECASE,
    )
    for m in img_style_re.finditer(html_text):
        url = m.group(1) or m.group(4) or ''
        style = m.group(2) or m.group(3) or ''
        if not url or url in seen_urls:
            continue
        top = _css_px(style, 'top')
        left = _css_px(style, 'left')
        if top is not None:
            seen_urls.add(url)
            positioned.append((top, left or 0.0, url))

    if positioned:
        positioned.sort(key=lambda x: (x[0], x[1]))
        tops = sorted({round(t) for t, _, _ in positioned})
        row_height = 24.0
        if len(tops) >= 2:
            diffs = sorted(b - a for a, b in zip(tops, tops[1:]) if b - a > 3)
            if diffs:
                row_height = float(diffs[0])
        data_top_min = (data_start_row - 1) * row_height
        half = row_height * 0.6
        for top, left, url in positioned:
            if top < data_top_min - half:
                continue
            row_idx = round((top - data_top_min) / row_height)
            if row_idx >= 0 and row_idx not in row_images:
                row_images[row_idx] = url
        print(f'[ShimoProxy] parse_html A: {len(positioned)} imgs, row_height={row_height:.0f}, row_images={row_images}')

    if not row_images:
        tr_list = _re_shimo.findall(
            r'<tr[^>]*>(.*?)</tr>', html_text, _re_shimo.DOTALL | _re_shimo.IGNORECASE,
        )
        data_row_idx = 0
        for tr_abs_idx, tr_html in enumerate(tr_list):
            if tr_abs_idx < data_start_row - 1:
                continue
            tds = _re_shimo.findall(
                r'<td[^>]*>(.*?)</td>', tr_html, _re_shimo.DOTALL | _re_shimo.IGNORECASE,
            )
            for c_td_idx in (2, 3):
                d_td_idx = c_td_idx + 1
                if len(tds) <= d_td_idx:
                    continue
                c_text = _re_shimo.sub(r'<[^>]+>', '', tds[c_td_idx]).strip()
                if not c_text:
                    continue
                img_m = _re_shimo.search(
                    r'<img[^>]+src=["\']([^"\']+)["\']',
                    tds[d_td_idx],
                    _re_shimo.IGNORECASE,
                )
                if img_m:
                    url = img_m.group(1)
                    if url not in seen_urls:
                        seen_urls.add(url)
                        row_images[data_row_idx] = url
                data_row_idx += 1
                break
        print(f'[ShimoProxy] parse_html B (table): row_images={row_images}')

    return row_images, html_sample


def _collect_urls_from_obj(obj, seen, result, depth=0):
    """递归遍历任意 JSON 对象，收集所有看起来像图片的 http(s) URL。"""
    if depth > 12:
        return
    if isinstance(obj, str):
        s = obj.strip()
        if s.startswith('http://') or s.startswith('https://'):
            s = s.rstrip('.,;)')
            if s not in seen:
                seen.add(s)
                result.append(s)
        for m in _re_shimo.finditer(r'https?://[^\s"\'<>\\]{8,}', s):
            url = m.group(0).rstrip('.,;)')
            if url not in seen:
                seen.add(url)
                result.append(url)
    elif isinstance(obj, dict):
        for k in ('src', 'url', 'imageUrl', 'imgUrl', 'image', 'img', 'href', 'downloadUrl', 'previewUrl', 'attachUrl'):
            if k in obj:
                _collect_urls_from_obj(obj[k], seen, result, depth + 1)
        for k, v in obj.items():
            if k not in ('src', 'url', 'imageUrl', 'imgUrl', 'image', 'img', 'href', 'downloadUrl', 'previewUrl', 'attachUrl'):
                _collect_urls_from_obj(v, seen, result, depth + 1)
    elif isinstance(obj, (list, tuple)):
        for item in obj:
            _collect_urls_from_obj(item, seen, result, depth + 1)

@app.route('/api/shimo-proxy')
def shimo_proxy():
    """代理石墨 API 请求，规避浏览器 CORS 限制"""
    base_url = request.args.get('base_url', '').strip().rstrip('/')
    file_id = request.args.get('file_id', '').strip()
    range_str = request.args.get('range', 'C4:D100').strip()
    token = request.args.get('token', '').strip()
    if not base_url or not file_id or not token:
        return jsonify({'error': 'missing params'}), 400
    # 只允许访问 shimo 相关域名，防止 SSRF
    if not _re_shimo.match(r'^https://[\w.-]*shimo[\w.-]*\.(?:com|cn|im|net)$', base_url):
        return jsonify({'error': 'invalid base_url'}), 400

    bearer_headers = {
        'Authorization': 'Bearer ' + token,
        'x-shimo-api-key': _SHIMO_DEFAULT_API_KEY
    }
    raw_headers = {
        'Authorization': token,
        'x-shimo-api-key': _SHIMO_DEFAULT_API_KEY
    }

    try:
        # 第一步：获取 sheet 名称列表，依次尝试多个 endpoint
        _content_candidates = [
            (base_url + '/lizard-api/files/' + file_id + '/content', bearer_headers),
            (base_url + '/api/sas/files/' + file_id + '/content', raw_headers),
            (base_url + '/api/files/' + file_id + '/content', bearer_headers),
            (base_url + '/api/v2/files/' + file_id + '/content', bearer_headers),
        ]
        content_resp = None
        content_text = ''
        for _curl, _chdrs in _content_candidates:
            try:
                _cr = _requests.get(_curl, headers=_chdrs, timeout=15)
                print(f'[ShimoProxy] content {_curl} -> HTTP {_cr.status_code}')
                if _cr.status_code in (401, 403):
                    return jsonify({'error': 'unauthorized'}), _cr.status_code
                if _cr.ok:
                    content_resp = _cr
                    content_text = _cr.text
                    break
                # 记录但继续尝试
            except Exception as _ce:
                print(f'[ShimoProxy] content endpoint {_curl} error: {_ce}')
        if content_resp is None:
            return jsonify({'error': 'content fetch failed: all endpoints returned non-2xx'}), 502

        # 从返回内容里解析 sheet 名称（格式 "B:SheetName"）
        sheet_names = _re_shimo.findall(r'"B:([^"]+)"', content_text)
        print(f'[ShimoProxy] found sheets: {sheet_names}')
        if not sheet_names:
            return jsonify({'error': 'no sheets found'}), 400

        first_sheet = sheet_names[0]

        # 打印 content 原始片段（用于诊断）
        print(f'[ShimoProxy] content_text length: {len(content_text)}')
        print(f'[ShimoProxy] content_text sample (0-200): {content_text[:200]}')

        seen_imgs = set()
        content_images = []
        float_api_debug = {}

        _ct_norm = content_text.replace('\\/', '/')
        _img_ext_re = _re_shimo.compile(r'\.(jpg|jpeg|png|gif|webp|bmp|svg)(\?|$)', _re_shimo.IGNORECASE)
        _shimo_cdn_re = _re_shimo.compile(r'uploader\.shimo\.|cdn\.shimo\.|shimo\.im/f/', _re_shimo.IGNORECASE)
        for _m in _re_shimo.finditer(r'https?://[^\s"\'<>\\]{10,}', _ct_norm):
            _u = _m.group(0).rstrip('.,;)')
            if _img_ext_re.search(_u) or _shimo_cdn_re.search(_u):
                if _u not in seen_imgs:
                    seen_imgs.add(_u)
                    content_images.append(_u)
        print(f'[ShimoProxy] content_images from content scan: {len(content_images)}')

        ot_url_ctx = {}
        _ot_img_row_map = {}
        _range_start_row_early = 4
        try:
            _m_early = _re_shimo.match(r'[A-Z]+(\d+)', range_str)
            if _m_early:
                _range_start_row_early = int(_m_early.group(1))
        except Exception:
            pass

        for _img_url in content_images:
            _pos = _ct_norm.find(_img_url)
            if _pos < 0:
                continue
            _ctx_before = _ct_norm[max(0, _pos - 400): _pos]
            _ctx_after = _ct_norm[_pos + len(_img_url): _pos + len(_img_url) + 100]
            _rows_j = _re_shimo.findall(r'"row"\s*:\s*(\d+)', _ctx_before[-300:])
            _cols_j = _re_shimo.findall(r'"col"\s*:\s*(\d+)', _ctx_before[-300:])
            _rows_r = _re_shimo.findall(r'"r"\s*:\s*(\d+)', _ctx_before[-300:])
            _cols_c = _re_shimo.findall(r'"c"\s*:\s*(\d+)', _ctx_before[-300:])
            _cell_refs = _re_shimo.findall(r'"([A-Z])(\d{1,3})"', _ctx_before[-300:])

            def _printable(s):
                return ''.join(c if 32 <= ord(c) < 127 else '·' for c in s)

            ot_url_ctx[_img_url] = {
                'pos': _pos,
                'before_tail': _printable(_ctx_before[-150:]),
                'after_head': _printable(_ctx_after[:80]),
                'row_json': _rows_j,
                'col_json': _cols_j,
                'r_json': _rows_r,
                'c_json': _cols_c,
                'cell_refs': _cell_refs,
            }
            print(f'[ShimoProxy] OT ctx url={_img_url[-30:]} row_j={_rows_j} col_j={_cols_j} r_j={_rows_r} c_j={_cols_c} cell_refs={_cell_refs}')

            _all_cols = [int(x) for x in _cols_j + _cols_c]
            _all_rows = [int(x) for x in _rows_j + _rows_r]
            if 3 in _all_cols and _all_rows:
                _sheet_row = _all_rows[-1]
                _ot_img_row_map[_img_url] = (_sheet_row, 3)
                print(f'[ShimoProxy] OT inferred D-col image: url=...{_img_url[-20:]} sheet_row={_sheet_row}')
            elif _cell_refs:
                for _col_letter, _row_num in _cell_refs:
                    if _col_letter == 'D':
                        _ot_img_row_map[_img_url] = (int(_row_num) - 1, 3)
                        print(f'[ShimoProxy] OT cell ref D{_row_num}: url=...{_img_url[-20:]}')
                        break

        for _i, (_iu, _iv) in enumerate(ot_url_ctx.items()):
            float_api_debug[f'_ot[{_i}]url'] = _iu[-50:]
            float_api_debug[f'_ot[{_i}]before'] = _iv['before_tail']
            float_api_debug[f'_ot[{_i}]after'] = _iv['after_head']
            float_api_debug[f'_ot[{_i}]found'] = (
                f'row_j={_iv["row_json"]} col_j={_iv["col_json"]} '
                f'r_j={_iv["r_json"]} c_j={_iv["c_json"]} refs={_iv["cell_refs"]}'
            )
        print(f'[ShimoProxy] OT row map: {_ot_img_row_map}')

        _enc_sheet = _urlquote(first_sheet)
        _float_endpoints = [
            (f'/api/sas/files/{file_id}/sheets/{_enc_sheet}/images', False, {}),
            (f'/api/sas/files/{file_id}/sheets/{_enc_sheet}/floatObjects', False, {}),
            (f'/api/sas/files/{file_id}/sheets/{_enc_sheet}/floatobjects', False, {}),
            (f'/api/sas/files/{file_id}/sheets/{_enc_sheet}/pictures', False, {}),
            (f'/api/sas/files/{file_id}/sheets/images', False, {'sheet': first_sheet}),
            (f'/api/sas/files/{file_id}/sheets/images', False, {'sheetName': first_sheet}),
            (f'/api/sas/files/{file_id}/sheets/floatObjects', False, {'sheet': first_sheet}),
            (f'/api/sas/files/{file_id}/sheets/floatObjects', False, {'sheetName': first_sheet}),
            (f'/api/sas/files/{file_id}/sheets/floatobjects', False, {'sheet': first_sheet}),
            (f'/api/sas/files/{file_id}/sheets/pictures', False, {'sheet': first_sheet}),
            (f'/api/sas/files/{file_id}/images', False, {}),
            (f'/api/sas/files/{file_id}/attachments', False, {}),
            (f'/api/sas/files/{file_id}/sheets/{_enc_sheet}/drawings', False, {}),
            (f'/api/sas/files/{file_id}/sheets/{_enc_sheet}/shapes', False, {}),
            (f'/api/sas/files/{file_id}/sheets/{_enc_sheet}/objects', False, {}),
            (f'/api/sas/files/{file_id}/sheets/{_enc_sheet}/floatImages', False, {}),
            (f'/api/sas/files/{file_id}/sheets/{_enc_sheet}/floatPictures', False, {}),
            (f'/api/sas/files/{file_id}/sheets/drawings', False, {'sheet': first_sheet}),
            (f'/api/sas/files/{file_id}/sheets/shapes', False, {'sheet': first_sheet}),
            (f'/api/sas/files/{file_id}/sheets/floatImages', False, {'sheet': first_sheet}),
            (f'/api/sas/files/{file_id}/sheets/0/images', False, {}),
            (f'/api/sas/files/{file_id}/sheets/0/floatObjects', False, {}),
            (f'/api/sas/files/{file_id}/sheets/0/drawings', False, {}),
            (f'/api/sas/files/{file_id}/sheets/0/shapes', False, {}),
            (f'/lizard-api/files/{file_id}/images', True, {}),
            (f'/lizard-api/files/{file_id}/content/images', True, {}),
            (f'/lizard-api/files/{file_id}/blobs', True, {}),
            (f'/lizard-api/files/{file_id}/media', True, {}),
            (f'/lizard-api/files/{file_id}/sheets/0/images', True, {}),
            (f'/lizard-api/files/{file_id}/sheets/0/floatObjects', True, {}),
            (f'/lizard-api/files/{file_id}/snapshot', True, {}),
            (f'/api/files/{file_id}/content', True, {}),
            (f'/api/sas/files/{file_id}/content', False, {}),
            (f'/api/files/{file_id}/attachments', True, {}),
            (f'/api/files/{file_id}/image-list', True, {}),
            (f'/api/files/{file_id}/resources', True, {}),
            (f'/api/v2/files/{file_id}/images', True, {}),
            (f'/api/v2/files/{file_id}/sheets/0/images', True, {}),
        ]

        for _suffix, _use_bearer, _params in _float_endpoints:
            if content_images:
                float_api_debug[_suffix] = 'skipped'
                continue
            _ep_url = base_url + _suffix
            try:
                _h = bearer_headers if _use_bearer else raw_headers
                _r = _requests.get(_ep_url, headers=_h, params=_params or None, timeout=10)
                float_api_debug[_suffix] = _r.status_code
                print(f'[ShimoProxy] float endpoint {_suffix} -> {_r.status_code}')
                if _r.status_code == 200:
                    float_api_debug[_suffix] = f'200 | {_r.text[:300]}'
                    try:
                        _data = _r.json()
                        _collect_urls_from_obj(_data, seen_imgs, content_images)
                        print(f'[ShimoProxy]   -> parsed JSON, found {len(content_images)} URLs so far')
                    except Exception as _je:
                        print(f'[ShimoProxy]   -> JSON parse failed: {_je}')
                        _rt = _r.text.replace('\\/', '/')
                        for _url in _re_shimo.findall(r'https?://[^\s"\'<>\\]{10,}', _rt):
                            _url = _url.rstrip('.,;)')
                            if _url not in seen_imgs:
                                seen_imgs.add(_url)
                                content_images.append(_url)
            except Exception as _req_e:
                float_api_debug[_suffix] = f'error:{_req_e}'
                print(f'[ShimoProxy] float endpoint {_suffix} error: {_req_e}')

        print(f'[ShimoProxy] content_images after float APIs: {len(content_images)}')

        row_images = {}
        html_sample = ''
        _range_start_row = 4
        try:
            _m = _re_shimo.match(r'[A-Z]+(\d+)', range_str)
            if _m:
                _range_start_row = int(_m.group(1))
        except Exception:
            pass

        if not row_images:
            _html_ep = base_url + f'/api/files/{file_id}/export'
            try:
                _hr = _requests.get(_html_ep, headers=bearer_headers, params={'type': 'html'}, timeout=3)
                float_api_debug['html_export'] = _hr.status_code
                if _hr.status_code == 200:
                    _html = _hr.text.replace('\\/', '/')
                    row_images, html_sample = _parse_html_row_images(_html, _range_start_row)
                    if row_images:
                        for _ri in sorted(row_images):
                            _u = row_images[_ri]
                            if _u not in seen_imgs:
                                seen_imgs.add(_u)
                                content_images.append(_u)
                        print(f'[ShimoProxy] row_images from html: {row_images}')
                    elif not content_images:
                        for _im in _re_shimo.findall(r'<img[^>]+src=["\']([^"\']+)["\']', _html, _re_shimo.IGNORECASE):
                            if _im not in seen_imgs:
                                seen_imgs.add(_im)
                                content_images.append(_im)
            except Exception as _he:
                float_api_debug['html_export'] = f'err:{str(_he)[:60]}'

        if not row_images and _ot_img_row_map:
            _ot_hdr = _range_start_row_early - 1
            for _u, (_sr, _sc) in sorted(_ot_img_row_map.items(), key=lambda x: x[1][0]):
                if _sc == 3:
                    _dr = _sr - _ot_hdr
                    if _dr >= 0 and _dr not in row_images:
                        row_images[_dr] = _u
            float_api_debug['_ot_ctx_row_images'] = list(row_images.keys())
            print(f'[ShimoProxy] row_images from OT ctx: {row_images}')

        print(f'[ShimoProxy] final: content_images={len(content_images)}, row_images={row_images}')

        # 第二步：用 SheetName!C4:D100 格式读取单元格文字
        full_range = first_sheet + '!' + range_str
        values_url = base_url + '/api/sas/files/' + file_id + '/sheets/values?range=' + _urlquote(full_range)
        values_resp = _requests.get(values_url, headers=raw_headers, timeout=15)
        print(f'[ShimoProxy] values {values_url} -> HTTP {values_resp.status_code}')
        print(f'[ShimoProxy] body: {values_resp.text[:300]}')
        if not values_resp.ok:
            return jsonify({'error': f'values fetch failed: {values_resp.status_code}'}), values_resp.status_code
        try:
            values_json = values_resp.json()
        except Exception:
            values_json = []

        if not content_images:
            _collect_urls_from_obj(values_json, seen_imgs, content_images)
            print(f'[ShimoProxy] content_images after values_json scan: {len(content_images)}')

        _vtext_norm = values_resp.text.replace('\\/', '/')
        _vtext_images = []
        _vtext_seen = set()
        for _m in _re_shimo.finditer(r'https?://[^\s"\'<>\\]{10,}', _vtext_norm):
            _u = _m.group(0).rstrip('.,;)')
            if (_img_ext_re.search(_u) or _shimo_cdn_re.search(_u)) and _u not in _vtext_seen:
                _vtext_seen.add(_u)
                _vtext_images.append(_u)
                if _u not in seen_imgs:
                    seen_imgs.add(_u)
                    content_images.append(_u)
        float_api_debug['_vtext_images'] = str(_vtext_images)
        print(f'[ShimoProxy] values text images: {_vtext_images}')

        _range_specific_urls = [u for u in content_images if u in _vtext_seen]
        float_api_debug['_range_specific_count'] = len(_range_specific_urls)
        print(f'[ShimoProxy] range_specific_urls: {_range_specific_urls}')

        if not content_images:
            for _rv_suffix in [
                f'/api/sas/files/{file_id}/sheets/richvalues',
                f'/api/sas/files/{file_id}/sheets/cells',
                f'/api/sas/files/{file_id}/sheets/{_enc_sheet}/richvalues',
                f'/api/sas/files/{file_id}/sheets/{_enc_sheet}/cells',
            ]:
                _rv_url = base_url + _rv_suffix
                try:
                    _rv_params = {'range': _urlquote(full_range), 'sheet': first_sheet}
                    _rv = _requests.get(_rv_url, headers=raw_headers, params=_rv_params, timeout=10)
                    float_api_debug[_rv_suffix] = _rv.status_code
                    if _rv.status_code == 200:
                        float_api_debug[_rv_suffix] = f'200 | {_rv.text[:200]}'
                        try:
                            _collect_urls_from_obj(_rv.json(), seen_imgs, content_images)
                        except Exception:
                            pass
                        if content_images:
                            print(f'[ShimoProxy] richvalues/cells got {len(content_images)} URLs')
                            break
                except Exception as _rve:
                    float_api_debug[_rv_suffix] = f'error:{_rve}'

        debug_d_cells = []
        try:
            _rows = values_json if isinstance(values_json, list) else (values_json.get('values') or values_json.get('data') or [])
            if isinstance(_rows, dict):
                _rows = _rows.get('values') or _rows.get('data') or []
            for _r in _rows[:8]:
                if isinstance(_r, list) and len(_r) > 1:
                    debug_d_cells.append(_r[1])
                elif isinstance(_r, dict):
                    debug_d_cells.append(_r.get('d') or _r.get('D'))
        except Exception:
            pass

        def _truncate_uri(v):
            if isinstance(v, str) and v.startswith('data:'):
                return v[:60] + '...[base64 截断]'
            return v

        _debug_row_images = {k: _truncate_uri(v) for k, v in row_images.items()}
        _debug_content_images = [_truncate_uri(u) for u in content_images]

        return jsonify({
            'values': values_json,
            'contentImages': content_images,
            'rowImages': row_images,
            '_debug': {
                'contentSample': content_text[:600],
                'contentLength': len(content_text),
                'contentImagesCount': len(content_images),
                'contentImagesAll': _debug_content_images,
                'rowImages': _debug_row_images,
                'htmlSample': html_sample[:1500] if html_sample else '',
                'dCellsSample': debug_d_cells,
                'sheetName': first_sheet,
                'allSheets': sheet_names,
                'floatApiResults': float_api_debug,
            },
        })
    except Exception as e:
        print(f'[ShimoProxy] exception: {e}')
        return jsonify({'error': str(e)}), 502


if __name__ == '__main__':
    init_db()
    print("="*50)
    print("AI 小美工来喽服务器已启动！")
    print("请在浏览器中打开: http://0.0.0.0:8000")
    print("="*50)
    app.run(debug=True, host='0.0.0.0', port=8000)


# 确保在通过 flask run 或 gunicorn 启动时也初始化数据库
init_db()