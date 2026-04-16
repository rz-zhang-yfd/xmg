"""
AI 小美工来喽 - 表格批量粘贴解析器 (v4 极致人性化版)
负责将用户从 Excel/线上文档 复制过来的内容，智能切割成结构化的任务列表。
吸收了 Claude 的建议：增加了被忽略图片数量的统计，方便前端给用户更精准的提示。
"""

import json
from typing import List, Dict, Any

def parse_excel_paste(raw_text: str) -> Dict[str, Any]:
    # 如果用户什么都没传或者传了空格
    if not raw_text or not raw_text.strip():
        return {"success": False, "message": "粘贴内容为空", "parsed_tasks": []}

    parsed_tasks = []
    lines = raw_text.strip().split('\n')
    
    for line in lines:
        line = line.strip()
        if not line:
            continue
            
        columns = line.split('\t')
        
        # 智能提取文字需求
        prompt = columns[0].strip() if len(columns) > 0 else ""
        if not prompt:
            continue
            
        # 智能提取图片链接，严格校验 http
        raw_images = columns[1].strip() if len(columns) > 1 else ""
        image_list = [
            img.strip() for img in raw_images.replace('，', ',').split(',') 
            if img.strip() and img.strip().startswith("http")
        ]
        
        # 强制策略：只吃第一张图作为底层参考图
        primary_ref_image = image_list[0] if len(image_list) > 0 else ""
        
        # 建议点：告诉前端具体忽略了几张图，方便做 UI 提示
        extra_images_count = max(0, len(image_list) - 1)
        
        task = {
            "task_id": len(parsed_tasks) + 1, # 保持编号绝对连续
            "prompt": prompt,
            "ref_image_url": primary_ref_image, 
            "extra_images_count": extra_images_count, # 优化点：直接返回数量
            "character_tags": "",
            "style_tags": ""
        }
        parsed_tasks.append(task)
        
    return {
        "success": True,
        "message": f"成功解析出 {len(parsed_tasks)} 条需求",
        "parsed_tasks": parsed_tasks
    }


if __name__ == "__main__":
    print("=" * 60)
    print("🧩 AI 小美工来喽 - 批量粘贴解析器测试 (v4)")
    print("=" * 60)
    
    mock_excel_paste = """
需求1：赛博朋克猫	https://img.com/1.jpg, https://img.com/2.jpg
需求2：空行占位	
需求3：多图测试	https://img.com/3.jpg, 废话, https://img.com/4.jpg
    """
    
    result = parse_excel_paste(mock_excel_paste)
    print("\n📤 解析结果 (注意 extra_images_count 的数值):")
    print(json.dumps(result, ensure_ascii=False, indent=2))