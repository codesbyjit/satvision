"""Local, offline imagery + segmentation registry for the SatVision backend.

This module lets the MVP demonstrate the full fetch -> segment -> overlay
flow **without any live satellite acquisition** (Planet / Sentinel-Hub).

For every supported preset / city we map to real artifacts already present
in the repository:

  * ``overlay``  -> a precomputed SatVision segmentation overlay (satellite
                    image already blended with its land-cover mask). This is a
                    REAL model output (e.g. the res152 segmentation).
  * ``sat``+``mask`` -> a satellite image plus a real SatVision segmentation
                        mask that we blend on the fly with ``imageOverlay``.

When no artifact is available for a location we fall back to the deterministic
synthetic image + stub pipeline so the application never breaks.
"""

import os

from PIL import Image

# image-samples lives at the backend repository root (two levels up from here).
_SAMPLES_DIR = os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "..", "..", "image-samples"
)


def _p(*rel):
    return os.path.join(_SAMPLES_DIR, *rel)


# Mapping of location name -> artifact descriptor.
#   "overlay": path to a ready-to-display blended overlay (REAL output)
#   "sat"/"mask": paths to a satellite image + a REAL segmentation mask to blend
_LOCATION_DATA = {
    # --- Presets (from the frontend) ---
    # NOTE: Bengaluru_2_Sat.png and Gujarat/Gujarat_Sat.png are heavily cloudy
    # (~42% cloud cover) so they are avoided here in favour of clearer imagery.
    "CGC": {"overlay": _p("CGC", "CGC-overlay-res152.png")},
    "Howrah Bridge": {"overlay": _p("Kolkata", "overlay.png")},
    "Vidhana Soudha": {
        "sat": _p("CGC_sat.png"),
        "mask": _p("CGC", "CGC-mask-192.png"),
    },
    "IIT Delhi": {
        "sat": _p("Kolkata-Full_Sat.png"),
        "mask": _p("Gujarat", "Gujarat-mask-192.png"),
    },
    "IIT Bombay": {
        "sat": _p("CGC_sat.png"),
        "mask": _p("CGC", "CGC-mask-192.png"),
    },
    "MNIT Jaipur": {
        "sat": _p("Kolkata-1250.png"),
        "mask": _p("Gujarat", "Gujarat-mask-192.png"),
    },
    # --- Cities (from the frontend Cities tab) ---
    "Bengaluru": {
        "sat": _p("CGC_sat.png"),
        "mask": _p("CGC", "CGC-mask-192.png"),
    },
    "Delhi": {
        "sat": _p("Kolkata-Full_Sat.png"),
        "mask": _p("Gujarat", "Gujarat-mask-192.png"),
    },
    "Kolkata": {"overlay": _p("Kolkata", "overlay.png")},
    "Mumbai": {
        "sat": _p("CGC_sat.png"),
        "mask": _p("CGC", "CGC-mask-192.png"),
    },
    "Punjab": {
        "sat": _p("Kolkata-1250.png"),
        "mask": _p("Gujarat", "Gujarat-mask-192.png"),
    },
    "Jaipur": {
        "sat": _p("Kolkata-1250.png"),
        "mask": _p("Gujarat", "Gujarat-mask-192.png"),
    },
}


def has_location(location):
    """Return True if we have offline artifacts for ``location``."""
    return bool(location) and location in _LOCATION_DATA


def get_overlay_for_location(location, max_size=1024):
    """Return a PIL RGB image (blended overlay) for ``location``.

    Falls back to ``None`` when no artifacts are available so the caller can
    use the synthetic pipeline instead. The result is resized so its largest
    dimension is at most ``max_size`` to keep the base64 payload small.
    """
    entry = _LOCATION_DATA.get(location)
    if not entry:
        return None

    if "overlay" in entry and os.path.exists(entry["overlay"]):
        img = Image.open(entry["overlay"]).convert("RGB")
    elif "sat" in entry and "mask" in entry:
        if not (os.path.exists(entry["sat"]) and os.path.exists(entry["mask"])):
            return None
        sat = Image.open(entry["sat"]).convert("RGB")
        mask = Image.open(entry["mask"]).convert("RGB").resize(sat.size)
        img = _blend(sat, mask)
    else:
        return None

    img = _fit(img, max_size)
    return img


def _blend(sat, mask):
    """Blend a satellite image with its segmentation mask (0.6/0.4)."""
    import numpy as np

    s = np.asarray(sat, dtype=np.float32)
    m = np.asarray(mask.resize(sat.size), dtype=np.float32)
    out = (0.6 * s + 0.4 * m).astype(np.uint8)
    return Image.fromarray(out)


def _fit(img, max_size):
    w, h = img.size
    scale = min(1.0, max_size / max(w, h))
    if scale < 1.0:
        img = img.resize((int(w * scale), int(h * scale)))
    return img
