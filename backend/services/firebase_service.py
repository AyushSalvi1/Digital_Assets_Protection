"""
Firebase Service

Initialises the Firebase Admin SDK once and exposes a helper to
obtain the Firestore client. The credentials JSON path or raw JSON
is read from the FIREBASE_CREDENTIALS environment variable.
"""

import os
import json
import firebase_admin
from firebase_admin import credentials, firestore
from dotenv import load_dotenv

load_dotenv()


def _validate_and_normalize_cred_dict(cred_dict: dict) -> dict:
    """Validate required service-account fields and normalize PEM newlines."""
    project_id = str(cred_dict.get("project_id") or "").strip()
    private_key = str(cred_dict.get("private_key") or "").strip()

    if not project_id or not private_key:
        raise ValueError(
            "Firebase credentials are empty/unconfigured. Download your Service Account JSON "
            "from Firebase Console (Project Settings -> Service Accounts -> Generate new private key) "
            "and place it in backend/firebase-credentials.json."
        )

    # Normalize literal '\n' sequences often introduced when storing JSON in .env
    if "\\n" in private_key and "\n" not in private_key:
        cred_dict = {**cred_dict, "private_key": private_key.replace("\\n", "\n")}

    return cred_dict


def _init_firebase() -> None:
    """Initialise the Firebase Admin SDK singleton if not yet initialised."""
    try:
        firebase_admin.get_app()
        return
    except ValueError:
        pass

    cred_value = os.getenv("FIREBASE_CREDENTIALS")
    if not cred_value:
        raise ValueError(
            "FIREBASE_CREDENTIALS environment variable is not set. "
            "Set it to the path of your Firebase service-account JSON file, "
            "or the raw JSON string of the credentials."
        )

    if os.path.isfile(cred_value):
        with open(cred_value, "r", encoding="utf-8") as f:
            cred_dict = json.load(f)
    else:
        try:
            cred_dict = json.loads(cred_value)
        except json.JSONDecodeError as exc:
            raise ValueError(
                "FIREBASE_CREDENTIALS is not a valid file path or JSON string."
            ) from exc

    normalized_dict = _validate_and_normalize_cred_dict(cred_dict)
    cred = credentials.Certificate(normalized_dict)
    firebase_admin.initialize_app(cred)


def get_db() -> firestore.client:
    """Return a Firestore client, ensuring Firebase is initialised first."""
    _init_firebase()
    return firestore.client()
