import requests
import json

def test():
    payload = {
        "original_title": "cricket highlights",
        "matches": [
            {
                "id": "abc1234",
                "title": "IPL 2025 Highlights",
                "source": "YouTube",
                "similarity": 0.95
            }
        ]
    }
    
    print("Calling /results/analyze...")
    try:
        res = requests.post("http://localhost:8000/results/analyze", json=payload)
        print("Status:", res.status_code)
        print("Response:", json.dumps(res.json(), indent=2))
    except Exception as e:
        print("Error:", e)

if __name__ == "__main__":
    test()
