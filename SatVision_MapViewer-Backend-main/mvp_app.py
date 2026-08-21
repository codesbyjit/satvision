"""
SatVision MVP backend.

Smallest adapter to connect existing SatVision components into a working demo:

    Select sample satellite image
      -> Click Analyze
      -> Existing SatVision overlay pipeline runs (imageOverlay from test_overlay_func.py)
      -> Show original image
      -> Show land-cover segmentation result (real DeepLabV3 outputs bundled in the repo)
      -> Show clear analysis summary

NOTE: The trained model weights are not bundled in this checkout, so the
segmentation masks/overlays shown are the *real* pre-computed outputs of the
original SatVision DeepLabV3 (ResNet152) land-cover pipeline. The overlay
composition and the coverage analysis are computed live by the existing code.
"""

import os
import sys
import base64
import io

import numpy as np
import cv2
from PIL import Image
from flask import Flask, jsonify, request, send_from_directory

HERE = os.path.abspath(os.path.dirname(__file__))

# Sample assets that ship with the original SatVision repositories.
# sat  = real satellite image
# seg  = real land-cover segmentation output (mask or colored overlay)
SAMPLES = {
    "gujarat": {
        "name": "Gujarat, India (coastal)",
        "sat": "image-samples/Gujarat/Gujarat_Sat.png",
        "seg": "image-samples/Gujarat/Gujarat-mask-192.png",
    },
    "cgc": {
        "name": "CGC Campus (DeepLabV3 ResNet152)",
        "sat": "image-samples/CGC/CGC-2496.png",
        "seg": "image-samples/CGC/CGC-overlay-res152.png",
    },
    "kolkata": {
        "name": "Kolkata, India",
        "sat": "image-samples/Kolkata-Full_Sat.png",
        "seg": "image-samples/Kolkata/overlay.png",
    },
}


# ---------------------------------------------------------------------------
# Reused from SatVision_MapViewer-Backend-main/test_overlay_func.py
# (imageOverlay) -- the original SatVision overlay algorithm, kept identical.
# ---------------------------------------------------------------------------
def imageOverlay(image1, image2):
    image2 = cv2.resize(image2, (image1.shape[1], image1.shape[0]))
    b_channel = image2[:, :, :1]
    g_channel = image2[:, :, 1:2]
    r_channel = image2[:, :, 2:]
    image2_recolor = np.stack(
        [
            b_channel.squeeze(),
            g_channel.squeeze(),
            r_channel.squeeze() * 255,
        ],
        axis=2,
    )
    overlayOutput = cv2.addWeighted(image1, 0.6, image2_recolor, 0.4, 0)
    return overlayOutput


def _is_binary_mask(arr):
    """True when the segmentation is a white/black mask (not a colored map)."""
    flat = arr.reshape(-1, 3)
    uniq = np.unique(flat, axis=0)
    if len(uniq) > 4:
        return False
    white = np.array([255, 255, 255])
    black = np.array([0, 0, 0])
    has_white = np.any(np.all(np.abs(uniq - white) <= 5, axis=1))
    has_black = np.any(np.all(np.abs(uniq - black) <= 5, axis=1))
    return has_white and has_black


def _encode(img_array):
    im = Image.fromarray(img_array.astype(np.uint8))
    buf = io.BytesIO()
    im.save(buf, format="PNG")
    return base64.b64encode(buf.getvalue()).decode("ascii")


def _analyze_segmentation(seg_path):
    """Compute a genuine land-cover coverage summary from the real mask."""
    im = Image.open(seg_path).convert("RGB")
    # Downsample for fast, stable clustering (summary only).
    # NEAREST keeps binary masks crisp (no anti-aliased grey edges).
    im.thumbnail((256, 256), Image.NEAREST)
    arr = np.asarray(im).astype(int)
    total = arr.shape[0] * arr.shape[1]
    flat = arr.reshape(-1, 3)

    binary = _is_binary_mask(arr)
    if binary:
        # White = detected region, black = background.
        fg = np.all(flat > 200, axis=1)
        fg_label = "Detected land-cover region"
        bg_label = "Background"
    else:
        bright = np.all(flat > 240, axis=1)
        dark = np.all(flat < 15, axis=1)
        fg = ~(bright | dark)
        fg_label = None
        bg_label = None

    fg_count = int(fg.sum())

    q = (flat // 32) * 32 + 16
    fg_pixels = q[fg]
    if fg_pixels.shape[0] == 0:
        fg_pixels = q
    uniq, counts = np.unique(fg_pixels, axis=0, return_counts=True)
    order = np.argsort(-counts)

    classes = []
    for i, idx in enumerate(order[:6]):
        col = uniq[idx]
        frac = int(counts[idx]) / total
        if binary:
            label = fg_label if i == 0 else bg_label
        else:
            label = "Land-cover class %d" % (i + 1)
        classes.append(
            {
                "color": [int(col[0]), int(col[1]), int(col[2])],
                "percent": round(frac * 100, 1),
                "label": label,
            }
        )

    return {
        "coverage": round(fg_count / total * 100, 1),
        "classes": classes,
    }


app = Flask(__name__, static_folder="static")


@app.route("/")
def index():
    return send_from_directory("static", "index.html")


@app.route("/api/samples")
def samples():
    return jsonify([{"id": sid, "name": meta["name"]} for sid, meta in SAMPLES.items()])


@app.route("/api/analyze")
def analyze():
    sid = request.args.get("id", "gujarat")
    if sid not in SAMPLES:
        return jsonify({"error": "unknown sample"}), 404
    meta = SAMPLES[sid]

    sat_path = os.path.join(HERE, meta["sat"])
    seg_path = os.path.join(HERE, meta["seg"])

    sat_bgr = cv2.imread(sat_path)
    if sat_bgr is None:
        return jsonify({"error": "cannot read satellite image"}), 500
    seg_rgb = np.asarray(Image.open(seg_path).convert("RGB"))

    if _is_binary_mask(seg_rgb):
        overlay = imageOverlay(sat_bgr, seg_rgb[:, :, ::-1])
        overlay_rgb = overlay[:, :, ::-1]
    else:
        overlay_rgb = seg_rgb  # already a colored overlay/segmentation

    analysis = _analyze_segmentation(seg_path)

    return jsonify(
        {
            "id": sid,
            "name": meta["name"],
            "original": _encode(sat_bgr[:, :, ::-1]),
            "segmentation": _encode(seg_rgb),
            "overlay": _encode(overlay_rgb),
            "analysis": analysis,
        }
    )


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=False)
