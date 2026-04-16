#!/usr/bin/env python3
"""
Test Flask API endpoints for image generation
"""

import requests
import json
import time

BASE_URL = "http://127.0.0.1:5000"

def test_home():
    """Test homepage loads"""
    print("🧪 Test 1: Loading homepage...")
    try:
        response = requests.get(f"{BASE_URL}/")
        if response.status_code == 200:
            print("✅ Homepage loads successfully")
            return True
        else:
            print(f"❌ Homepage returned status {response.status_code}")
            return False
    except Exception as e:
        print(f"❌ Error loading homepage: {e}")
        return False

def test_generate_request():
    """Test generating images via API"""
    print("\n🧪 Test 2: Testing image generation API...")
    try:
        payload = {
            "tasks": [
                {
                    "task_id": 1,
                    "prompt": "A cute cartoon monkey playing in the forest",
                    "ref_image_urls": [],
                    "character_image_urls": [],
                    "style_image_urls": [],
                    "style_text": "",
                    "model_type": "flash"
                }
            ],
            "batch_id": 1
        }
        
        response = requests.post(
            f"{BASE_URL}/api/generate",
            json=payload,
            headers={"Content-Type": "application/json"}
        )
        
        if response.status_code == 200:
            result = response.json()
            print(f"✅ API request accepted: {result}")
            return True
        else:
            print(f"❌ API returned status {response.status_code}: {response.text}")
            return False
            
    except Exception as e:
        print(f"❌ Error calling API: {e}")
        return False

def test_status_check():
    """Test checking task status"""
    print("\n🧪 Test 3: Checking task status...")
    try:
        response = requests.get(
            f"{BASE_URL}/api/status",
            params={"batch_id": 1}
        )
        
        if response.status_code == 200:
            result = response.json()
            print(f"✅ Status check successful:")
            print(f"   Total tasks: {result.get('total')}")
            print(f"   Completed: {result.get('completed')}")
            print(f"   Results: {len(result.get('results', []))} items")
            return True
        else:
            print(f"❌ Status check failed with status {response.status_code}")
            return False
            
    except Exception as e:
        print(f"❌ Error checking status: {e}")
        return False

def test_ai_parse():
    """Test AI text parsing endpoint"""
    print("\n🧪 Test 4: Testing AI text parsing...")
    try:
        payload = {
            "text": "Draw a cute cat sitting on a table",
            "mode": "default"
        }
        
        response = requests.post(
            f"{BASE_URL}/api/ai-parse",
            json=payload,
            headers={"Content-Type": "application/json"}
        )
        
        if response.status_code == 200:
            result = response.json()
            print(f"✅ AI parsing accepted")
            print(f"   Response: {json.dumps(result, indent=2, ensure_ascii=False)}")
            return True
        else:
            print(f"❌ AI parsing returned status {response.status_code}: {response.text}")
            return False
            
    except Exception as e:
        print(f"❌ Error in AI parsing: {e}")
        return False

def main():
    print("=" * 50)
    print("Testing AI Image Generation Site")
    print("=" * 50)
    
    results = []
    results.append(("Homepage", test_home()))
    time.sleep(1)
    
    results.append(("Image Generation API", test_generate_request()))
    time.sleep(2)
    
    results.append(("Status Check", test_status_check()))
    time.sleep(1)
    
    results.append(("AI Text Parsing", test_ai_parse()))
    
    print("\n" + "=" * 50)
    print("Test Summary")
    print("=" * 50)
    passed = sum(1 for _, success in results if success)
    total = len(results)
    
    for name, success in results:
        status = "✅ PASS" if success else "❌ FAIL"
        print(f"{status}: {name}")
    
    print(f"\nTotal: {passed}/{total} tests passed")
    
    if passed == total:
        print("\n🎉 All tests passed! Site is working correctly.")
    else:
        print(f"\n⚠️ {total - passed} test(s) failed. Please check the errors above.")

if __name__ == "__main__":
    main()
