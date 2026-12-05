import json
import requests

# Configuration
TEST_DATA_PATH = 'test_embedding.json'
YOUTUBE_COMPARE_URL = 'http://localhost:8000/compare/unified'

def main():
    # 1. Load test data
    try:
        with open(TEST_DATA_PATH, 'r') as f:
            data = json.load(f)
            phash = data.get('phash')
            embedding = data.get('embedding')
    except FileNotFoundError:
        print(f"[!] Error: {TEST_DATA_PATH} not found. Run seed_dataset.py first.")
        return
    except Exception as e:
        print(f"[!] Error reading {TEST_DATA_PATH}: {e}")
        return

    if not phash or not embedding:
        print("[!] Error: Missing phash or embedding in test data.")
        return

    # 2. Construct payload
    payload = {
        "query": "cricket highlights",
        "query_frames": [
            {
                "phash": phash,
                "embedding": embedding
            }
        ]
    }

    # 3. Call YouTube comparison endpoint
    print(f"[*] Calling {YOUTUBE_COMPARE_URL} with query: 'cricket highlights'...")
    try:
        response = requests.post(YOUTUBE_COMPARE_URL, json=payload)
        
        if response.ok:
            print("[+] Success! Response:")
            print(json.dumps(response.json(), indent=2))
        else:
            print(f"[!] Request failed with status {response.status_code}: {response.text}")
            
    except Exception as e:
        print(f"[!] Error calling endpoint: {e}")

if __name__ == '__main__':
    main()
