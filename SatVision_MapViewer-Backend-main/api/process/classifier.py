import os
import numpy as np
from PIL import Image

# Path to pickled/keras model artifacts produced by ML-Pipelining-Utils.
PICKLES_PATH = os.path.join(
    os.path.abspath(os.path.split(__file__)[0]), os.path.pardir, "assets", "pickles"
)

CLASS_NAMES = [
    "AnnualCrop",
    "HerbaceousVegetation",
    "PermanentCrop",
    "Industrial",
    "Pasture",
    "Highway",
    "Residential",
    "River",
    "SeaLake",
    "Forest",
]

# Map a classifier name to its artifact filename under PICKLES_PATH.
classifier_mapping = {"vgg16-eurosat": "vgg16_classifier_eurosat.pkl"}

# Simple module-level cache so models are loaded once per process.
_model_cache = {}


def _load_model(clf_name):
    """Load a real model artifact if present, else return None (stub mode).

    Heavy DL libraries (tensorflow/keras/torch/timm) are imported lazily so
    the stub path never requires them to be installed.
    """
    if clf_name in _model_cache:
        return _model_cache[clf_name]

    rel = classifier_mapping.get(clf_name)
    path = os.path.join(PICKLES_PATH, rel) if rel else None
    model = None

    if path and os.path.exists(path):
        try:
            import tensorflow as tf  # noqa: WPS433 (lazy)

            model = tf.keras.models.load_model(path)
        except Exception as exc:  # noqa: BLE001
            import pickle

            with open(path, "rb") as fh:
                model = pickle.load(fh)
        print(f"[classifier] loaded real model for {clf_name} from {path}")
    else:
        print(
            f"[classifier] no weights found for {clf_name} at {path}; "
            "using deterministic stub classifier"
        )

    _model_cache[clf_name] = model
    return model


def classify_image(img, clf_name="vgg16-eurosat"):
    """Return an integer class index for the given image.

    When real weights are unavailable this falls back to a deterministic
    stub so the full pipeline still runs end-to-end.
    """
    model = _load_model(clf_name)

    if model is None:
        arr = np.asarray(img, dtype=np.int64)
        token = int(arr.sum()) if arr.size else 0
        idx = token % len(CLASS_NAMES)
        print(f"[stub] {clf_name} -> class {idx} ({CLASS_NAMES[idx]})")
        return idx

    arr = np.asarray(img)
    if arr.ndim == 2:
        arr = np.stack([arr] * 3, axis=-1)
    pil = Image.fromarray(arr).resize((64, 64))
    pred = model.predict(np.expand_dims(pil, axis=0))[0]
    return int(np.argmax(pred))


def decode_class(idx):
    """Map a class index back to its human-readable name."""
    try:
        return CLASS_NAMES[int(idx)]
    except (TypeError, IndexError):
        return str(idx)
