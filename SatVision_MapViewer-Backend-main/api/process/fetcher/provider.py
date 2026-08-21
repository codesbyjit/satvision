"""Unified satellite-image fetcher for the SatVision backend.

Strategy (best-effort, never blocks the MVP):
  1. Try Planet Labs (credentials below / env overrides).
  2. Try Sentinel-Hub (legacy fetcher).
  3. Fall back to a deterministic synthetic image so the demo always renders.

The patchify + classify pipeline (provider-agnostic) lives here too.
"""

import os
import io
import time
import base64
import numpy as np
import requests
from PIL import Image

from .. import classifier

# ---------------------------------------------------------------------------
# Credentials (override via env vars in production)
# ---------------------------------------------------------------------------
PLANET_CLIENT_ID = os.environ.get(
    "PLANET_CLIENT_ID", "2c97ef07-258f-4e46-b984-41e1c9d0f4c9"
)
PLANET_API_KEY = os.environ.get(
    "PLANET_API_KEY", "PLAKd9c5f96180bc4e82b43b1628ccc6e86d"
)

# parent class grouping used by the segmentation mask
parent_class_map = {0: 1, 1: 1, 2: 1, 3: 0, 4: 0, 5: 1, 6: 1, 7: 0, 8: 1, 9: 1}


# ---------------------------------------------------------------------------
# Patchify + classify pipeline (provider-agnostic)
# ---------------------------------------------------------------------------
def make_patches(img, patch_shape, save_patches_as=None):
    """Tile an (H, W, 3) image into non-overlapping patches (numpy only)."""
    ph, pw = patch_shape
    h, w = img.shape[0], img.shape[1]
    nh, nw = h // ph, w // pw
    patches = np.zeros((nh, nw, ph, pw, 3), dtype=img.dtype)
    for i in range(nh):
        for j in range(nw):
            patches[i, j] = img[i * ph : (i + 1) * ph, j * pw : (j + 1) * pw]
    if save_patches_as is not None:
        for i in range(nh):
            for j in range(nw):
                Image.fromarray(patches[i][j]).save(f"{save_patches_as}_{i}{j}.png")
    return patches


def classify_stitch_patches(patches, clf_name):
    start_t = time.time()
    main_acc = []
    for i in range(patches.shape[0]):
        seg_patches_temp = []
        for j in range(patches.shape[1]):
            patch = patches[i][j]
            class_label = parent_class_map[classifier.classify_image(patch, clf_name)]
            seg_patch = np.full(patch.shape, class_label * 255, dtype=np.uint8)
            seg_patches_temp.append(seg_patch)
        seg_patches = np.hstack(seg_patches_temp)
        main_acc.append(seg_patches)
    print(f"[pipeline] inferred patches in {time.time() - start_t:.2f}s")
    return np.vstack(main_acc)


# ---------------------------------------------------------------------------
# Live fetchers
# ---------------------------------------------------------------------------
def _fetch_planet(bbox, dimensions=(512, 512)):
    """Best-effort Planet Labs fetch for a bbox. Raises on any failure."""
    token_resp = requests.post(
        "https://auth.planet.com/oauth/token",
        json={
            "client_id": PLANET_CLIENT_ID,
            "client_secret": PLANET_API_KEY,
            "grant_type": "client_credentials",
        },
        timeout=30,
    )
    token_resp.raise_for_status()
    token = token_resp.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    geom = {
        "type": "Polygon",
        "coordinates": [
            [
                [bbox[0], bbox[1]],
                [bbox[2], bbox[1]],
                [bbox[2], bbox[3]],
                [bbox[0], bbox[3]],
                [bbox[0], bbox[1]],
            ]
        ],
    }
    body = {
        "item_types": ["PSScene"],
        "filter": {
            "type": "AndFilter",
            "config": [
                {"type": "GeometryFilter", "field_name": "geometry", "config": geom},
                {
                    "type": "DateRangeFilter",
                    "field_name": "acquired",
                    "config": {"gte": "2023-01-01T00:00:00Z"},
                },
            ],
        },
    }
    search = requests.post(
        "https://api.planet.com/data/v1/quick-search",
        json=body,
        headers=headers,
        timeout=30,
    )
    search.raise_for_status()
    features = search.json().get("features", [])
    if not features:
        raise RuntimeError("Planet: no scenes found for bbox")
    item_id = features[0]["id"]

    assets = requests.get(
        f"https://api.planet.com/data/v1/item-types/PSScene/items/{item_id}/assets",
        headers=headers,
        timeout=30,
    ).json()
    key = "visual" if "visual" in assets else next(iter(assets))
    requests.get(assets[key]["_links"]["activate"], headers=headers, timeout=30)

    # poll for activation
    location = None
    for _ in range(10):
        location = (
            requests.get(
                f"https://api.planet.com/data/v1/item-types/PSScene/items/{item_id}/assets",
                headers=headers,
                timeout=30,
            )
            .json()[key]
            .get("location")
        )
        if location:
            break
        time.sleep(2)

    if not location:
        raise RuntimeError("Planet: asset not activated in time")

    img_resp = requests.get(location, headers=headers, timeout=60)
    img_resp.raise_for_status()
    return Image.open(io.BytesIO(img_resp.content)).convert("RGB")


def _fetch_sentinel(bbox, dimensions=(512, 512)):
    """Legacy Sentinel-Hub process API fetch (uses its own creds)."""
    from . import sentinel  # local import; may raise if creds missing

    return sentinel.fetch_bounds(bbox, dimensions=dimensions)


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------
def fetch_satellite_image(bbox, dimensions=(512, 512)):
    """Return a PIL RGB image for the bbox, trying providers then synthetic."""
    for name, fn in (("Planet", _fetch_planet), ("Sentinel", _fetch_sentinel)):
        try:
            img = fn(bbox, dimensions=dimensions)
            print(f"[provider] live image from {name}")
            return img
        except Exception as exc:  # noqa: BLE001
            print(f"[provider] {name} fetch failed: {exc}")

    print("[provider] using synthetic fallback image")
    return _synthetic_image(bbox, dimensions)


def _synthetic_image(bbox, dimensions=(512, 512)):
    """Deterministic placeholder so the overlay demo always renders."""
    w, h = dimensions
    seed = int(abs(bbox[0] * 1000) + abs(bbox[1] * 1000)) % (2**31)
    rng = np.random.default_rng(seed)
    base = rng.integers(40, 120, size=(h, w, 3), dtype=np.uint8)
    # a couple of brighter "urban" blobs for visual interest
    for _ in range(4):
        cy, cx = rng.integers(0, h), rng.integers(0, w)
        yy, xx = np.ogrid[:h, :w]
        mask = (xx - cx) ** 2 + (yy - cy) ** 2 < 40**2
        base[mask] = np.array([180, 170, 160], dtype=np.uint8)
    return Image.fromarray(base)
