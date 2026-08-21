from flask import jsonify, request
from flask_restful import Resource

import base64
import io
import numpy as np
from PIL import Image

from ..process.fetcher import provider as sentinel


# Blend a satellite image with its segmentation mask for visualization.
def imageOverlay(image1, image2):
    img2 = np.array(Image.fromarray(image2).resize((image1.shape[1], image1.shape[0])))
    if img2.ndim == 2:
        img2 = np.stack([img2] * 3, axis=-1)
    return (0.6 * image1 + 0.4 * img2).astype(np.uint8)


class SatImage(Resource):
    def post(self):
        # bbox = [min_lng, min_lat, max_lng, max_lat]
        bbox = request.json.get("bbox") if request.is_json else None
        if not bbox or len(bbox) != 4:
            return jsonify(
                {"error": "bbox [min_lng, min_lat, max_lng, max_lat] required"}
            ), 400

        # 1. Fetch satellite imagery (live provider with synthetic fallback).
        try:
            sat_img = sentinel.fetch_satellite_image(bbox)
        except Exception as exc:  # noqa: BLE001
            return jsonify({"error": "image fetch failed", "detail": str(exc)}), 502

        sat_np = np.asarray(sat_img.convert("RGB"))

        # 2. Build a land-cover mask via patchify + classify pipeline.
        try:
            patches = sentinel.make_patches(sat_np, (64, 64))
            mask = sentinel.classify_stitch_patches(patches, "vgg16-eurosat")
            # mask is (H, W, 3) with values 0 / 255
            mask_gray = mask[:, :, 0].astype(np.uint8)
        except Exception as exc:  # noqa: BLE001
            print(f"[sat_image] mask generation failed: {exc}")
            mask_gray = np.zeros((sat_np.shape[0], sat_np.shape[1]), dtype=np.uint8)

        # 3. Produce the blended overlay.
        overlay = imageOverlay(sat_np, mask_gray)

        overlay_buf = io.BytesIO()
        Image.fromarray(overlay).save(overlay_buf, format="PNG")
        mask_buf = io.BytesIO()
        Image.fromarray(mask_gray).save(mask_buf, format="PNG")

        return jsonify(
            {
                "image": base64.b64encode(overlay_buf.getvalue()).decode("utf-8"),
                "mask": base64.b64encode(mask_buf.getvalue()).decode("utf-8"),
                "width": int(sat_np.shape[1]),
                "height": int(sat_np.shape[0]),
            }
        )
