"""
AI 小美工来喽 - 任务队列调度器 (v4 多批次版)
支持每个任务并发发起多次 API 调用，收集 result_urls 数组
支持 batch_id、暂停/恢复、多批次追加队列
"""

import time
import json
from typing import List, Dict, Any
from concurrent.futures import ThreadPoolExecutor, as_completed

# 尝试从我们的核心引擎中导入生图函数
try:
    from test_api import generate_illustration
except ImportError:
    # 模拟函数：如果 test_api 还没准备好，保证调度器能跑通逻辑
    def generate_illustration(prompt, **kwargs):
        time.sleep(1)
        return {
            "success": True,
            "image_url": "https://ai.art/result.png",
            "raw_data": {"url": "https://ai.art/result.png", "status": "finished"}
        }

class TaskManager:
    def __init__(self):
        self.pending_queue = []   # 等待处理的任务（跨批次全局队列）
        self.in_progress = []     # 正在执行中的任务（已pop但未完成）
        self.completed_list = []  # 已处理完成的任务（跨批次累计）
        self.batch_totals = {}    # {batch_id: total_count} 每个批次的固定总数
        self.discarded_batches = set()  # 已暂停批次，正在跑的结果应丢弃
        self._lock = __import__('threading').Lock()
        self._running = False     # 是否已有线程在跑队列
        self._on_task_complete_callbacks = {}  # {batch_id: callable(completed_task)}

    def add_tasks(self, tasks: List[Dict[str, Any]], batch_id: int = 0, on_task_complete=None):
        """追加任务到全局队列，不清空已有任务和结果"""
        with self._lock:
            # 清掉同 batch_id 的旧结果，防止 batch_id 复用时返回过期数据
            self.completed_list = [t for t in self.completed_list if t.get('batch_id') != batch_id]
            # 清掉暂停标记（重新提交即视为恢复）
            self.discarded_batches.discard(batch_id)
            for task in tasks:
                task["status"] = "等待中 ⏳"
                task["batch_id"] = batch_id  # 标记所属批次
                self.pending_queue.append(task)
            self.batch_totals[batch_id] = len(tasks)  # 记录该批次固定总数
            if on_task_complete is not None:
                self._on_task_complete_callbacks[batch_id] = on_task_complete
        print(f"📦 调度中心：批次{batch_id}追加 {len(tasks)} 个任务，队列共 {len(self.pending_queue)} 个待处理")

    def pause_batch(self, batch_id: int):
        """跳过式暂停：移除队列中该批次的剩余任务，正在执行的结果也丢弃"""
        with self._lock:
            removed = [t for t in self.pending_queue if t.get('batch_id') == batch_id]
            self.pending_queue = [t for t in self.pending_queue if t.get('batch_id') != batch_id]
            self.discarded_batches.add(batch_id)
            self.completed_list = [t for t in self.completed_list if t.get('batch_id') != batch_id]
        print(f"⏸️ 批次{batch_id}暂停，{len(removed)}个待处理任务移出队列")

    def run_queue(self, model_type="flash"):
        """
        依次执行任务，每个任务并发发起多次 API 调用

        策略：
        - 使用较低并发数（max_workers=2）以降低 TPM 压力
        - 请求间添加小延迟（0.5s），避免突发请求
        - 内置重试机制处理限流异常
        - 支持多批次追加：已有线程在跑则直接复用，新任务会被自动消费
        """
        with self._lock:
            if self._running:
                # 已有线程在跑，任务已追加到队列，无需新线程
                print(f"ℹ️ 队列线程已在运行，新任务已追加，无需新线程")
                return
            self._running = True

        print(f"\n🎬 任务流启动！")

        try:
            while True:
                # 从队列取一个任务
                with self._lock:
                    if not self.pending_queue:
                        break
                    current_task = self.pending_queue.pop(0)

                # 记录正在执行中
                with self._lock:
                    self.in_progress.append(current_task)

                task_id = current_task.get("task_id", "Unknown")

                # 更新状态
                current_task["status"] = "生成中 🚀"
                progress = len(self.completed_list) + 1
                total = sum(self.batch_totals.values()) if self.batch_totals else '?'
                print(f"\n[{progress}/{total}] 🚀 正在处理批次{current_task.get('batch_id',0)}任务#{task_id}: {current_task['prompt'][:30]}...")

                # 并发调用 API
                start_ts = time.time()
                try:
                    ref_image_urls = current_task.get("ref_image_urls", [])
                    edit_image_url = current_task.get("edit_image_url")
                    generate_count = int(current_task.get("generate_count", 4))

                    result_urls = [None] * generate_count
                    success_count = 0

                    with ThreadPoolExecutor(max_workers=2) as executor:
                        futures = {}
                        for i in range(generate_count):
                            if i > 0:
                                time.sleep(0.5)
                            future = executor.submit(
                                generate_illustration,
                                prompt=current_task["prompt"],
                                ref_image_urls=ref_image_urls,
                                character_image_urls=current_task.get("character_image_urls", []),
                                style_image_urls=current_task.get("style_image_urls", []),
                                style_text=current_task.get("style_text", ""),
                                edit_image_url=edit_image_url,
                                model_type=model_type
                            )
                            futures[future] = i

                        for future in as_completed(futures):
                            idx = futures[future]
                            try:
                                api_res = future.result()
                                if api_res.get("success"):
                                    image_url = api_res.get("image_url") or \
                                               api_res.get("raw_data", {}).get("image_url", "")
                                    if image_url and not image_url.startswith("解析响应失败"):
                                        result_urls[idx] = image_url
                                        success_count += 1
                                        print(f"   ✨ 已完成 1 张，共 {success_count}/{generate_count}")
                                else:
                                    retry_exhausted = api_res.get("retry_exhausted", False)
                                    if retry_exhausted:
                                        print(f"   ⚠️ 第 {idx+1} 张超过重试次数，放弃处理")
                            except Exception as e:
                                print(f"   ⚠️ 并发任务 [{idx+1}] 错误: {e}")

                    cost = round(time.time() - start_ts, 2)
                    valid_urls = [url for url in result_urls if url]

                    if valid_urls:
                        current_task["status"] = "成功 ✅"
                        current_task["result_urls"] = valid_urls
                        current_task["raw_response"] = {"status": "completed"}
                        if len(valid_urls) == generate_count:
                            print(f"   ✨ {generate_count}张图生成成功！耗时: {cost}s")
                        else:
                            print(f"   ✨ 生成成功 {len(valid_urls)}/{generate_count} 张，耗时: {cost}s")
                    else:
                        current_task["status"] = "部分失败 ⚠️"
                        current_task["result_urls"] = []
                        print(f"   ⚠️ 部分生成失败，已完成 {len(valid_urls)}/{generate_count}")

                except Exception as e:
                    current_task["status"] = "系统报错 ⚠️"
                    current_task["error_msg"] = str(e)
                    current_task["result_urls"] = []
                    print(f"   ❌ 调度器内部错误: {e}")

                # 归档结果，从 in_progress 移到 completed（若批次已暂停则丢弃）
                with self._lock:
                    if current_task.get('batch_id') in self.discarded_batches:
                        if current_task in self.in_progress:
                            self.in_progress.remove(current_task)
                        print(f"   🗑️ 批次{current_task.get('batch_id')}已暂停，丢弃本次结果")
                    else:
                        self.completed_list.append(current_task)
                        if current_task in self.in_progress:
                            self.in_progress.remove(current_task)
                        callback = self._on_task_complete_callbacks.get(current_task.get('batch_id'))
                        if callback:
                            try:
                                callback(current_task)
                            except Exception as _cb_err:
                                print(f"   ⚠️ 完成回调异常: {_cb_err}")

                # 防频控保护
                with self._lock:
                    has_more = len(self.pending_queue) > 0
                if has_more:
                    time.sleep(2)

        finally:
            with self._lock:
                self._running = False

        print(f"\n" + "="*50)
        success_count = sum(1 for r in self.completed_list if r["status"] == "成功 ✅")
        total = sum(self.batch_totals.values()) if self.batch_totals else len(self.completed_list)
        print(f"🏁 队列作业结束！成功率: {success_count}/{total}")
        print("="*50)
        return self.completed_list
