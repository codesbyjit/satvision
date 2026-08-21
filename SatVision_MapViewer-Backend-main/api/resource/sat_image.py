from flask import jsonify, request
from flask_restful import Resource

import base64
import io
import numpy as np
from PIL import Image

from ..process import local_data
from ..process.fetcher import provider as sentinel


# Blend a satellite image with its segmentation mask for visualization.
def imageOverlay(image1, image2):
    img2 = np.array(Image.fromarray(image2).resize((image1.shape[1], image1.shape[0])))
    if img2.ndim == 2:
        img2 = np.stack([img2] * 3, axis=-1)
    return (0.6 * image1 + 0.4 * img2).astype(np.uint8)


class SatImage(Resource):
    def post(self):
        # bbox = [min_lng, min_lat, max_lng, max_lat]  (kept for the API shape)
        # location = preset/city name chosen on the frontend (used to pick the
        # correct offline imagery + segmentation artifact).
        data = request.get_json(silent=True) or {}
        bbox = data.get("bbox")
        location = data.get("location")
        if not bbox or len(bbox) != 4:
            return jsonify(
                {"error": "bbox [min_lng, min_lat, max_lng, max_lat] required"}
            ), 400

        overlay = None
        source = "synthetic"
        if local_data.has_location(location):
            overlay = local_data.get_overlay_for_location(location)
            if overlay is not None:
                source = f"local:{location}"

        if overlay is None:
            # No offline artifact for this location: fall back to the
            # deterministic synthetic image + patchify/classify pipeline so the
            # demo still renders end-to-end without any live satellite API.
            sat_img = sentinel._synthetic_image(bbox)
            sat_np = np.asarray(sat_img.convert("RGB"))
            try:
                patches = sentinel.make_patches(sat_np, (64, 64))
                mask = sentinel.classify_stitch_patches(patches, "vgg16-eurosat")
                mask_gray = mask[:, :, 0].astype(np.uint8)
            except Exception as exc:  # noqa: BLE001
                print(f"[sat_image] mask generation failed: {exc}")
                mask_gray = np.zeros((sat_np.shape[0], sat_np.shape[1]), dtype=np.uint8)
            overlay = Image.fromarray(imageOverlay(sat_np, mask_gray))

        overlay_np = np.asarray(overlay.convert("RGB"))

        # Resize the overlay so its aspect ratio matches the requested AOI bbox.
        # This lets Leaflet place it exactly over the analysis area with no
        # stretching (bbox = [west, south, east, north]).
        try:
            lng_span = max(abs(float(bbox[2]) - float(bbox[0])), 1e-6)
            lat_span = max(abs(float(bbox[3]) - float(bbox[1])), 1e-6)
            aspect = lng_span / lat_span  # width / height
            W = 1024
            H = max(1, int(round(W / aspect)))
            overlay_np = np.asarray(Image.fromarray(overlay_np).resize((W, H)))
        except Exception as exc:  # noqa: BLE001
            print(f"[sat_image] aspect resize skipped: {exc}")
        overlay_buf = io.BytesIO()
        Image.fromarray(overlay_np).save(overlay_buf, format="PNG")

        # Also expose a grayscale-ish mask (here the overlay itself) for any
        # downstream consumer; the frontend only needs ``image``.
        mask_buf = io.BytesIO()
        Image.fromarray(overlay_np).save(mask_buf, format="PNG")

        return jsonify(
            {
                "image": base64.b64encode(overlay_buf.getvalue()).decode("utf-8"),
                "mask": base64.b64encode(mask_buf.getvalue()).decode("utf-8"),
                "source": source,
                "width": int(overlay_np.shape[1]),
                "height": int(overlay_np.shape[0]),
            }
        )
