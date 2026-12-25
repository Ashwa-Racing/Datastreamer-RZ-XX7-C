"""Source checkout entry point for the Ashwa Racing DAQ server."""
from pathlib import Path
import sys


SOURCE_DIR = Path(__file__).resolve().parent / "src"
if str(SOURCE_DIR) not in sys.path:
    sys.path.insert(0, str(SOURCE_DIR))

from ashwa_daq.listen_dash import main


if __name__ == "__main__":
    main()
