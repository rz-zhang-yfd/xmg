"""
AI 小美工来喽 - 核心生图 API (公司内部 Gemini 代理版)
对接公司内部代理服务，兼容 OpenAI ChatCompletion 协议
图片通过 choices[0].message.inline_data 返回
"""

import requests
import time
import os
import base64
from typing import Optional, Dict, Any, List, Union

# ==========================================
# 你的生图主力密钥
YOUR_GEMINI_IMAGE_KEY = "tutor_ai_competition_gemini_3_1_flash_image"

# 公司内部代理端点
API_URL = "https://tutor-gpt-external-service.zhenguanyu.com/tutor-gpt/api/external/model-chat/v1/chat/completions"
# ==========================================


def generate_illustration(
    prompt: str,
    ref_image_urls: Union[str, List[str], None] = None,
    character_image_urls: Union[str, List[str], None] = None,
    style_image_urls: Union[str, List[str], None] = None,
    style_text: Optional[str] = None,
    edit_image_url: Optional[str] = None,
    model_type: str = "flash",
    retry_count: int = 0,
    max_retries: int = 2
) -> Dict[str, Any]:
    """
    生成插图，支持指数退避重试机制
    
    Args:
        retry_count: 当前重试次数
        max_retries: 最大重试次数
    """
    model_type = model_type.lower().strip()

    ref_list = []
    if isinstance(ref_image_urls, str) and ref_image_urls:
        ref_list = [ref_image_urls]
    elif isinstance(ref_image_urls, list):
        ref_list = [img for img in ref_image_urls if img.strip()]

    if edit_image_url:
        mode = "局部重绘"
    elif len(ref_list) > 1 or (style_image_urls and len(style_image_urls) > 0) or (character_image_urls and len(character_image_urls) > 0):
        mode = "多图融合生图"
    elif len(ref_list) == 1:
        mode = "单图垫图"
    else:
        mode = "纯文生图"

    retry_info = f"[重试 {retry_count + 1}/{max_retries + 1}]" if retry_count > 0 else ""
    print(f"🚀 准备用【{mode}】模式调用【Gemini {model_type}】...{retry_info}")

    try:
        return _call_api(
            mode,
            prompt,
            ref_list,
            character_image_urls,
            style_image_urls,
            style_text,
            edit_image_url,
            model_type
        )
    except Exception as e:
        error_msg = f"API 请求错误: {str(e)}"
        
        # 检测是否为限流错误
        is_rate_limit = any(keyword in str(e).lower() for keyword in ['429', 'rate limit', 'tpm', 'throttled', 'timeout'])
        
        if is_rate_limit and retry_count < max_retries:
            # 指数退避：2秒、4秒、8秒...
            wait_time = 2 ** (retry_count + 1)
            print(f"⏳ 触发 TPM 限流，等待 {wait_time}s 后重试...")
            time.sleep(wait_time)
            
            # 递归重试
            return generate_illustration(
                prompt=prompt,
                ref_image_urls=ref_image_urls,
                edit_image_url=edit_image_url,
                model_type=model_type,
                retry_count=retry_count + 1,
                max_retries=max_retries
            )
        else:
            print(f"❌ {error_msg}")
            return {"success": False, "mode": mode, "error": error_msg, "retry_exhausted": retry_count >= max_retries}


def _url_to_base64(url: str) -> str:
    """将网络图片下载并转为 Base64 编码"""
    if not url:
        return ""
    if url.startswith("data:image"):
        return url.split(",")[-1]

    base_dir = os.path.dirname(__file__)

    # 优先支持前端内嵌的站内静态路径（如 /static/images/...）
    # 避免 requests.get('/static/...') 报 MissingSchema。
    if url.startswith("/"):
        local_path = os.path.join(base_dir, url.lstrip("/"))
        if os.path.exists(local_path) and os.path.isfile(local_path):
            try:
                with open(local_path, "rb") as f:
                    return base64.b64encode(f.read()).decode("utf-8")
            except Exception as e:
                print(f"⚠️ 本地图片读取失败，原因: {e}")

    try:
        resp = requests.get(url, timeout=10)
        if resp.status_code == 200:
            return base64.b64encode(resp.content).decode('utf-8')
    except Exception as e:
        print(f"⚠️ 图片转换 Base64 失败，原因: {e}")
    return ""


def _call_api(
    mode: str,
    prompt: str,
    ref_list: List[str],
    character_image_urls: List[str],
    style_image_urls: List[str],
    style_text: Optional[str],
    edit_img: str,
    model_type: str
) -> dict:
    api_key = os.getenv("GEMINI_IMAGE_KEY", YOUR_GEMINI_IMAGE_KEY)
    model_name = "gemini-3.1-flash-image-preview"

    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {api_key}",
    }

    # 构建消息内容，支持多模态（文字 + 图片）
    content = []

    # 优先处理改图文件（编辑模式）
    if edit_img:
        print(f"🪄 正在加载改图文件进行修改...")
        b64_data = _url_to_base64(edit_img)
        if b64_data:
            content.append({
                "type": "image_url",
                "image_url": {"url": f"data:image/jpeg;base64,{b64_data}"}
            })

    # 添加内容参考图
    if ref_list:
        print(f"🪄 正在将 {len(ref_list)} 张内容参考图打包装载...")
        for img_url in ref_list:
            b64_data = _url_to_base64(img_url)
            if b64_data:
                content.append({
                    "type": "image_url",
                    "image_url": {"url": f"data:image/jpeg;base64,{b64_data}"}
                })

    # 添加人设参考图
    if character_image_urls:
        print(f"🪄 正在将 {len(character_image_urls)} 张人设参考图打包装载...")
        for img_url in character_image_urls:
            b64_data = _url_to_base64(img_url)
            if b64_data:
                content.append({
                    "type": "image_url",
                    "image_url": {"url": f"data:image/jpeg;base64,{b64_data}"}
                })

    # 添加风格参考图
    if style_image_urls:
        print(f"🪄 正在将 {len(style_image_urls)} 张风格参考图打包装载...")
        for img_url in style_image_urls:
            b64_data = _url_to_base64(img_url)
            if b64_data:
                content.append({
                    "type": "image_url",
                    "image_url": {"url": f"data:image/jpeg;base64,{b64_data}"}
                })

    prompt_text = prompt
    if edit_img:
        prompt_text += "\n你正在执行图片编辑任务：必须依据本次编辑描述对基图进行实质修改，输出结果必须与基图有清晰可见的差异，禁止直接返回原图或仅做几乎不可见的微小变化。"
    if style_text:
        prompt_text += f"\n请参考风格参考：{style_text}。"
    if character_image_urls:
        prompt_text += "\n请以真人主图作为最高优先级的人物身份参考，严格保留五官、脸型、发际线、发型、年龄感和整体辨识度。"
    if ref_list and character_image_urls:
        prompt_text += "\n副图可用于服装、配饰、宠物、道具、颜色和其他外在元素参考，不得改变主图人物的脸部身份特征。"
    if style_image_urls and character_image_urls:
        prompt_text += "\n风格参考图（对话中最后几张图片）：请仔细分析这些风格参考图的绘画风格，严格匹配其人物比例风格（Q版/写实）、描线方式（描边颜色与粗细）、上色技法（平涂/渐变/赛璐珞）、发肤衣服的渲染质感，以及整体插画美学风格。风格参考图只用于控制画风，绝不影响主图人物的外貌特征和身份辨识度。"
    if ref_list and not character_image_urls:
        prompt_text += "\n参考图仅用于提取角色外貌特征（脸型、五官、发型、服装等），参考图中角色的姿势、朝向对生成结果没有任何约束，动作和朝向完全由上方指令决定。"

    content.append({"type": "text", "text": prompt_text})

    payload = {
        "model": model_name,
        "messages": [{"role": "user", "content": content}],
    }

    start_time = time.time()
    resp = requests.post(API_URL, headers=headers, json=payload, timeout=180)  # 增加到 180 秒
    cost = round(time.time() - start_time, 2)

    result_data = resp.json()

    if resp.status_code == 200:
        try:
            message = result_data["choices"][0]["message"]
            inline_data = message.get("inline_data", [])
            if inline_data:
                blob = inline_data[0]
                image_url = f"data:{blob['mime_type']};base64,{blob['data']}"
            else:
                image_url = message.get("content", "生成成功，但响应中无图片数据")
        except Exception as e:
            image_url = f"解析响应失败: {e}"

        return {
            "success": True,
            "mode": mode,
            "engine": f"Gemini ({model_name})",
            "image_url": image_url,
            "cost_time": cost,
            "raw_data": result_data
        }
    else:
        return {"success": False, "mode": mode, "engine": "Gemini", "error": result_data}


# ─── 文本解析模型配置 ────────────────────────────────────────────────────────
YOUR_GEMINI_TEXT_KEY  = "tutor_ai_competition_gemini_3_flash"
GEMINI_TEXT_MODEL     = "gemini-3.0-flash"

AI_PARSE_SYSTEM_PROMPT = (
    "你是一个顶级的 AI 绘画提示词工程师。请将用户输入的简单需求，规范文字书写结构、整理优化为适合 Gemini 3.1 Flash 生图模型理解的高质量提示词。\n"
    "要求：\n"
    "1. 仅基于用户输入的内容进行整理，不扩写、不添加任何用户未提及的信息（包括主体、环境、光影、构图、风格等）；\n"
    "2. 提炼用户输入中的核心主体、环境、光影、构图、风格（用户未提及的维度不补充）；\n"
    "3. 去除用户输入中的口语化废话（如\"帮我画一个\"、\"我想要\"、\"麻烦做一个\"等）；\n"
    "4. 使用富有画面感的描述性语言，优化表达逻辑与结构，提升模型理解度；\n"
    "5. 解析结果需与用户输入的语言保持一致（用户写中文则返回中文，不自动翻译为其他语言）；\n"
    "6. 直接返回润色后的提示词文本，不要包含任何多余的解释、开头语或结尾语；\n"
    "7. 【IP名称保护】\"小猿\"是固定的 IP 角色名称，禁止将其改写、替换或翻译为任何其他描述（如\"幼年的猿\"、\"小猴子\"、\"ape\"等），出现时必须原样保留\"小猿\"。"
)

XY_AI_POLISH_SYSTEM_PROMPT = (
    "你是一个顶级的 AI 绘画提示词工程师。请将用户输入的简单需求，扩写为适合 Gemini 3.1 Flash 生图模型理解的高质量提示词。\n"
    "要求：\n"
    "1. 提炼核心主体、环境、光影、构图、风格；\n"
    "2. 去除用户输入中的口语化废话（如\"帮我画一个\"、\"我想要\"等）；\n"
    "3. 使用富有画面感的描述性语言；\n"
    "4. 直接返回润色后的提示词文本，不要包含任何多余的解释或开头语；\n"
    "5. 字数严格控制：最多为用户输入字数的 5 倍，禁止超量扩写；\n"
    "6. 【语种一致性】输出语言必须与用户输入语言完全一致：\n"
    "   - 若用户输入为中文（简体或繁体），润色结果必须全部使用中文，严禁夹杂英文或其他语言；\n"
    "   - 若用户输入为其他语言（如英文），润色结果同步使用该语言，无需翻译为中文；\n"
    "7. 【IP名称保护】\"小猿\"是固定的 IP 角色名称，禁止将其改写、替换或翻译为任何其他描述（如\"幼年的猿\"、\"小猴子\"、\"ape\"等），出现时必须原样保留\"小猿\"。"
)


def parse_text_with_ai(text: str, mode: str = "default") -> dict:
    """调用 Gemini 文本模型，将用户简单需求扩写为高质量绘画提示词

    mode: "default" 使用教材插画 Prompt；"xy_polish" 使用百变小猿润色 Prompt
    """
    system_prompt = XY_AI_POLISH_SYSTEM_PROMPT if mode == "xy_polish" else AI_PARSE_SYSTEM_PROMPT
    api_key = os.getenv("GEMINI_TEXT_KEY", YOUR_GEMINI_TEXT_KEY)
    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {api_key}",
    }
    payload = {
        "model": GEMINI_TEXT_MODEL,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user",   "content": text}
        ]
    }
    print(f"🤖 AI 解析文本中：{text[:40]}...")
    start_time = time.time()
    try:
        resp = requests.post(API_URL, headers=headers, json=payload,
                             timeout=30, proxies={"http": None, "https": None})
        cost = round(time.time() - start_time, 2)
        data = resp.json()
        if resp.status_code == 200:
            content = data["choices"][0]["message"]["content"].strip()
            print(f"✅ AI 解析完成，耗时 {cost}s")
            return {"success": True, "result": content, "cost_time": cost}
        else:
            print(f"❌ AI 解析失败：{data}")
            return {"success": False, "error": str(data)}
    except Exception as e:
        print(f"❌ AI 解析异常：{e}")
        return {"success": False, "error": str(e)}


def analyze_image_with_ai(image_data: str) -> dict:
    """调用 Gemini 多模态能力分析参考图内容，返回适合提示词填写的中文描述。"""
    if not image_data:
        return {"success": False, "error": "图片不能为空"}

    api_key = os.getenv("GEMINI_TEXT_KEY", YOUR_GEMINI_TEXT_KEY)
    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {api_key}",
    }

    if not image_data.startswith("data:image"):
        image_data = f"data:image/png;base64,{image_data}"

    system_prompt = (
        "你是图片元素提取助手。只允许识别并描述可迁移元素：服装、配饰、宠物、道具、颜色、材质、纹样。"
        "如果参考图里有人物形象，并且发型/发色对角色塑造有明显价值，可以额外补充发型、发色、刘海、发饰等稳定发型信息。"
        "严禁识别或描述人物身份、人物五官长相、人物动作/姿态、表情、年龄性别、场景背景、环境构图、镜头角度。"
        "不要分点，不要解释，不要废话，只返回一段简洁中文短句，长度控制在50字以内。"
    )
    payload = {
        "model": GEMINI_TEXT_MODEL,
        "messages": [
            {"role": "system", "content": system_prompt},
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": "优先提取服装、配饰、宠物、道具、颜色、材质、纹样；若图中有人物且发型信息稳定清晰，可补充发型发色和发饰；禁止描述五官身份、姿态动作和场景。"},
                    {"type": "image_url", "image_url": {"url": image_data}}
                ]
            }
        ]
    }

    print("🧠 AI 正在分析参考图...")
    start_time = time.time()
    try:
        resp = requests.post(
            API_URL,
            headers=headers,
            json=payload,
            timeout=60,
            proxies={"http": None, "https": None}
        )
        cost = round(time.time() - start_time, 2)
        data = resp.json()
        if resp.status_code == 200:
            content = data["choices"][0]["message"].get("content", "").strip()
            if not content:
                return {"success": False, "error": "模型未返回分析结果"}
            print(f"✅ 参考图分析完成，耗时 {cost}s")
            return {"success": True, "result": content, "cost_time": cost}
        print(f"❌ 参考图分析失败：{data}")
        return {"success": False, "error": str(data)}
    except Exception as e:
        print(f"❌ 参考图分析异常：{e}")
        return {"success": False, "error": str(e)}


def analyze_identity_with_ai(image_data: str) -> dict:
    """调用 Gemini 多模态能力提取真人外貌关键词，用于形象生成自定义提示词。"""
    if not image_data:
        return {"success": False, "error": "图片不能为空"}

    api_key = os.getenv("GEMINI_TEXT_KEY", YOUR_GEMINI_TEXT_KEY)
    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {api_key}",
    }

    if not image_data.startswith("data:image"):
        image_data = f"data:image/png;base64,{image_data}"

    system_prompt = (
        "你是人物外貌关键词提取助手。请仅提取人物可稳定复现的外貌关键词："
        "脸型、五官特征、发型发色、肤色、年龄感、眼镜/胡须等显著特征、上衣样式颜色。"
        "禁止输出场景、背景、姿势、动作、情绪、镜头信息。"
        "输出格式：仅返回一行中文关键词，使用中文逗号分隔，不要解释，不要分点，长度控制在50字以内。"
    )

    payload = {
        "model": GEMINI_TEXT_MODEL,
        "messages": [
            {"role": "system", "content": system_prompt},
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": "请提取这张真人照片的外貌关键词，用于形象生成提示词填写。"},
                    {"type": "image_url", "image_url": {"url": image_data}}
                ]
            }
        ]
    }

    print("🧠 AI 正在识别真人外貌关键词...")
    start_time = time.time()
    try:
        resp = requests.post(
            API_URL,
            headers=headers,
            json=payload,
            timeout=60,
            proxies={"http": None, "https": None}
        )
        cost = round(time.time() - start_time, 2)
        data = resp.json()
        if resp.status_code == 200:
            content = data["choices"][0]["message"].get("content", "").strip()
            if not content:
                return {"success": False, "error": "模型未返回分析结果"}
            print(f"✅ 外貌关键词识别完成，耗时 {cost}s")
            return {"success": True, "result": content, "cost_time": cost}
        print(f"❌ 外貌关键词识别失败：{data}")
        return {"success": False, "error": str(data)}
    except Exception as e:
        print(f"❌ 外貌关键词识别异常：{e}")
        return {"success": False, "error": str(e)}


if __name__ == "__main__":
    print("=" * 60)
    print("🎨 AI 创想工厂 - 公司内部 Gemini 代理测试")
    print("=" * 60)

    mock_prompt = "一只中国水墨画风格的猴子，戴着赛博朋克风格的眼镜，高精度"
    mock_images = [
        "https://images.unsplash.com/photo-1543852786-1cf6624b9987?w=100",
        "https://images.unsplash.com/photo-1517331156700-3c241d2b4d83?w=100"
    ]

    print(f"\n📋 模拟测试: 1 个文字需求 + {len(mock_images)} 张参考图组合")
    print("-" * 40)

    res = generate_illustration(
        prompt=mock_prompt,
        ref_image_urls=mock_images,
        model_type="flash"
    )

    if not res.get('success'):
        print(f"❌ 报错原因: {res.get('error')}")
    else:
        print(f"🎯 生成成功！耗时: {res.get('cost_time')}s")
        img = res.get('image_url', '')
        print(f"📸 结果链接摘要: {img[:80]}...")
