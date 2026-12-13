import os
import sys
from pathlib import Path

# Tests must be deterministic: never hit the live API.
os.environ["KENTRA_OFFLINE"] = "1"
sys.path.insert(0, str(Path(__file__).resolve().parent))
